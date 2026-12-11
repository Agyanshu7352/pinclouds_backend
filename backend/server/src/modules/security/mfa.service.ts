import crypto from 'crypto';
import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';

export class MfaService {
  private encryptionKey: Buffer;

  constructor() {
    const rawSecret = process.env.MFA_ENCRYPTION_KEY!;
    this.encryptionKey = crypto.createHash('sha256').update(rawSecret).digest();
  }

  /**
   * Helper: Encrypt TOTP Secret using AES-256-GCM
   */
  private encryptSecret(plainSecret: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    let encrypted = cipher.update(plainSecret, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag().toString('hex');
    return `${iv.toString('hex')}:${authTag}:${encrypted}`;
  }

  /**
   * Helper: Decrypt TOTP Secret using AES-256-GCM
   */
  private decryptSecret(cipherText: string): string {
    const [ivHex, authTagHex, encrypted] = cipherText.split(':');
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', this.encryptionKey, iv);
    decipher.setAuthTag(authTag);
    let decrypted = decipher.update(encrypted, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  }

  /**
   * Helper: Compute RFC 6238 TOTP Code
   */
  computeTotp(secret: string, timeStep = 30, offsetSteps = 0): string {
    const epoch = Math.floor(Date.now() / 1000);
    const counter = Math.floor(epoch / timeStep) + offsetSteps;
    const counterBuffer = Buffer.alloc(8);
    counterBuffer.writeBigInt64BE(BigInt(counter));

    const hmac = crypto.createHmac('sha1', secret.startsWith('base32:')
      ? Buffer.from((Array.from(secret.slice(7), char => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5, '0'))
          .join('').match(/.{8}/g) || []).map(byte => parseInt(byte, 2)))
      : Buffer.from(secret, 'utf8'));
    hmac.update(counterBuffer);
    const digest = hmac.digest();

    const offset = digest[digest.length - 1] & 0x0f;
    const code =
      ((digest[offset] & 0x7f) << 24) |
      ((digest[offset + 1] & 0xff) << 16) |
      ((digest[offset + 2] & 0xff) << 8) |
      (digest[offset + 3] & 0xff);

    return String(code % 1000000).padStart(6, '0');
  }

  /**
   * 1. Initiate MFA Setup for User
   */
  async generateMfaSecret(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    if (user.mfaEnabled) throw new AppError(409, 'Disable existing MFA before enrolling a new device');
    // Generate random 20-byte base32-like secret
    const rawSecret = Array.from(crypto.randomBytes(32), byte => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'[byte & 31]).join('');
    const encryptedSecret = this.encryptSecret('base32:' + rawSecret);

    // Generate 8 raw backup codes and their SHA-256 hashes
    const rawBackupCodes: string[] = [];
    const hashedBackupCodes: string[] = [];
    for (let i = 0; i < 8; i++) {
      const code = crypto.randomBytes(4).toString('hex').toUpperCase(); // 8 chars
      rawBackupCodes.push(code);
      hashedBackupCodes.push(crypto.createHash('sha256').update(code).digest('hex'));
    }

    // Store encrypted secret & backup hashes (MFA not enabled until verified)
    await prisma.user.update({
      where: { id: userId },
      data: {
        mfaSecret: encryptedSecret,
        mfaBackupCodes: hashedBackupCodes,
      },
    });

    const otpauthUrl = `otpauth://totp/Pinclouds:${encodeURIComponent(user.email)}?secret=${rawSecret}&issuer=Pinclouds`;

    return {
      secret: rawSecret,
      otpauthUrl,
      backupCodes: rawBackupCodes,
    };
  }

  /**
   * 2. Verify and Activate MFA (or verify during login)
   */
  async verifyMfa(userId: string, token?: string, backupCode?: string): Promise<{ success: boolean; usedBackupCode?: boolean }> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.mfaSecret) {
      throw new AppError(400, 'MFA is not configured for this account', 'MFA_NOT_CONFIGURED');
    }

    // A. Check Backup Code
    if (backupCode) {
      const codeHash = crypto.createHash('sha256').update(backupCode.trim().toUpperCase()).digest('hex');
      const foundIndex = user.mfaBackupCodes.indexOf(codeHash);

      if (foundIndex !== -1) {
        // Consume backup code (single-use)
        const updatedCodes = [...user.mfaBackupCodes];
        updatedCodes.splice(foundIndex, 1);

        const used = await prisma.user.updateMany({
          where: { id: userId, mfaBackupCodes: { equals: user.mfaBackupCodes } },
          data: { mfaEnabled: true, mfaBackupCodes: updatedCodes },
        });
        if (!used.count) throw new AppError(401, 'Backup code already used');

        return { success: true, usedBackupCode: true };
      }
    }

    // B. Check TOTP Token (with +/- 1 step window tolerance for clock drift)
    if (token) {
      const plainSecret = this.decryptSecret(user.mfaSecret);
      const isMatch = [-1, 0, 1].some((offset) => {
        return this.computeTotp(plainSecret, 30, offset) === token.trim();
      });

      if (isMatch) {
        if (!user.mfaEnabled) {
          await prisma.user.update({
            where: { id: userId },
            data: { mfaEnabled: true },
          });
        }
        return { success: true };
      }
    }

    throw new AppError(401, 'Invalid MFA verification token or backup code', 'INVALID_MFA_TOKEN');
  }

  /**
   * 3. Disable MFA for Account
   */
  async disableMfa(userId: string): Promise<{ success: boolean }> {
    await prisma.user.update({
      where: { id: userId },
      data: {
        mfaEnabled: false,
        mfaSecret: null,
        mfaBackupCodes: [],
      },
    });

    return { success: true };
  }
}

export const mfaService = new MfaService();
