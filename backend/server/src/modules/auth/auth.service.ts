import { mfaService } from '../security/mfa.service';
import { prisma } from '../../config/database';
import { AppError } from '../../middleware/errorHandler';
import { generateUniqueSlug } from '../../utils/slug';
import {
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
} from '../../utils/password';
import { generateToken, hashToken } from '../../utils/token';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
} from '../../utils/email';
import { destroyAllUserSessions } from '../../utils/session';

export const authService = {
  async signup(data: any) {
    const { accountType, email, password, organizationName } = data;
    const displayName =
      data.displayName?.trim() || organizationName || email.split('@')[0];

    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    if (existingUser) {
      throw new AppError(409, 'Email already in use');
    }

    const passwordCheck = validatePasswordStrength(password);
    if (!passwordCheck.valid) {
      throw new AppError(422, passwordCheck.errors.join('. '));
    }

    if (accountType === 'PLATFORM_ADMIN') {
      throw new AppError(403, 'Invalid account type');
    }

    const hashedPassword = await hashPassword(password);
    let userId;

    if (accountType === 'INDIVIDUAL') {
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash: hashedPassword,
          displayName,
          accountType,
          status: 'PENDING_VERIFICATION',
        },
      });
      userId = user.id;
    } else if (accountType === 'ORGANIZATION') {
      if (!organizationName) {
        throw new AppError(400, 'Organization name is required');
      }

      const slug = await generateUniqueSlug(organizationName);

      const result = await prisma.$transaction(
        async (tx: any) => {
          const user = await tx.user.create({
            data: {
              email,
              passwordHash: hashedPassword,
              displayName,
              accountType,
              status: 'PENDING_VERIFICATION',
            },
          });

          const org = await tx.organization.create({
            data: {
              name: organizationName,
              slug,
              status: 'ACTIVE',
              createdBy: user.id,
            },
          });

          await tx.organizationMembership.create({
            data: {
              userId: user.id,
              organizationId: org.id,
              role: 'ORG_ADMIN',
              status: 'ACTIVE',
              joinedAt: new Date(),
            },
          });

          return user;
        },
        { timeout: 15000, maxWait: 5000 }
      );
      userId = result.id;
    }

    const token = generateToken();
    const hashed = hashToken(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.emailVerificationToken.create({
      data: {
        userId: userId!,
        tokenHash: hashed,
        expiresAt,
      },
    });

    await sendVerificationEmail(email, token);

    return { userId };
  },

  async login(email: string, password: string, secondFactor?: string) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user) {
      throw new AppError(401, 'Invalid credentials');
    }

    const isValid = await verifyPassword(user.passwordHash, password);
    if (!isValid) {
      throw new AppError(401, 'Invalid credentials');
    }

    if (user.status === 'PENDING_VERIFICATION') {
      throw new AppError(
        403,
        'Please verify your email first',
        'EMAIL_NOT_VERIFIED'
      );
    }
    if (user.status === 'SUSPENDED') {
      throw new AppError(403, 'Account suspended');
    }
    if (user.status === 'DISABLED') {
      throw new AppError(403, 'Account disabled');
    }

    if (user.mfaEnabled) {
      if (!secondFactor) throw new AppError(401, 'Enter an authenticator or backup code', 'MFA_REQUIRED');
      await mfaService.verifyMfa(user.id, secondFactor, secondFactor);
    }
    let membershipInfo = null;

    if (user.accountType === 'ORGANIZATION') {
      const membership = await prisma.organizationMembership.findFirst({
        where: {
          userId: user.id,
          status: 'ACTIVE',
        },
        include: {
          organization: true,
        },
      });

      if (!membership || membership.organization.status !== 'ACTIVE') {
        throw new AppError(403, 'Organization is not active');
      }

      membershipInfo = {
        organizationId: membership.organizationId,
        role: membership.role,
        orgName: membership.organization.name,
        orgSlug: membership.organization.slug,
      };
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        accountType: user.accountType,
        role:
          user.accountType === 'PLATFORM_ADMIN'
            ? 'platform_admin'
            : membershipInfo?.role === 'ORG_ADMIN'
              ? 'company_admin'
              : membershipInfo?.role === 'ORG_RECRUITER'
                ? 'recruiter'
                : 'individual',
      },
      membership: membershipInfo,
    };
  },

  async verifyEmail(token: string) {
    const hashed = hashToken(token);
    const verificationToken = await prisma.emailVerificationToken.findFirst({
      where: { tokenHash: hashed },
    });

    if (!verificationToken) {
      throw new AppError(400, 'Invalid token');
    }

    if (verificationToken.verifiedAt) {
      const existingUser = await prisma.user.findUnique({
        where: { id: verificationToken.userId },
        select: { id: true, accountType: true },
      });
      return {
        userId: verificationToken.userId,
        accountType: existingUser?.accountType,
        alreadyVerified: true,
      };
    }

    if (verificationToken.expiresAt < new Date()) {
      throw new AppError(410, 'Token expired');
    }

    const user = await prisma.$transaction(async (tx: any) => {
      const u = await tx.user.update({
        where: { id: verificationToken.userId, status: 'PENDING_VERIFICATION' },
        data: {
          status: 'ACTIVE',
          emailVerifiedAt: new Date(),
        },
      });

      await tx.emailVerificationToken.update({
        where: { id: verificationToken.id },
        data: { verifiedAt: new Date() },
      });

      return u;
    });

    return { userId: user.id, accountType: user.accountType };
  },

  async resendVerification(email: string) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user || user.emailVerifiedAt) {
      return;
    }

    await prisma.emailVerificationToken.deleteMany({
      where: {
        userId: user.id,
        verifiedAt: null,
      },
    });

    const token = generateToken();
    const hashed = hashToken(token);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashed,
        expiresAt,
      },
    });

    await sendVerificationEmail(user.email, token);
  },

  async forgotPassword(email: string) {
    const user = await prisma.user.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
    });

    if (!user) {
      return;
    }

    await prisma.passwordResetToken.deleteMany({
      where: {
        userId: user.id,
        usedAt: null,
      },
    });

    const token = generateToken();
    const hashed = hashToken(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashed,
        expiresAt,
      },
    });

    await sendPasswordResetEmail(user.email, token);
  },

  async resetPassword(token: string, newPassword: string) {
    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      throw new AppError(422, passwordCheck.errors.join('. '));
    }

    const hashed = hashToken(token);
    const resetToken = await prisma.passwordResetToken.findFirst({
      where: { tokenHash: hashed },
    });

    if (!resetToken) {
      throw new AppError(400, 'Invalid token');
    }

    if (resetToken.usedAt) {
      throw new AppError(400, 'Token already used');
    }

    if (resetToken.expiresAt < new Date()) {
      throw new AppError(410, 'Token expired');
    }

    const hashedPassword = await hashPassword(newPassword);

    await prisma.$transaction(async (tx: any) => {
      await tx.user.update({
        where: { id: resetToken.userId },
        data: { passwordHash: hashedPassword },
      });

      const consumed = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null, expiresAt: { gt: new Date() } },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) throw new AppError(400, 'Invalid or expired reset token');
    });

    await destroyAllUserSessions(resetToken.userId);
  },

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      throw new AppError(404, 'User not found');
    }

    const isValid = await verifyPassword(user.passwordHash, currentPassword);
    if (!isValid) {
      throw new AppError(401, 'Invalid current password');
    }

    const passwordCheck = validatePasswordStrength(newPassword);
    if (!passwordCheck.valid) {
      throw new AppError(422, passwordCheck.errors.join('. '));
    }

    const hashedPassword = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: hashedPassword },
    });

    await destroyAllUserSessions(userId);
  },

  async switchOrganization(userId: string, targetOrgId: string) {
    const membership = await prisma.organizationMembership.findFirst({
      where: {
        userId,
        organizationId: targetOrgId,
        status: 'ACTIVE',
      },
      include: {
        organization: { select: { id: true, name: true, slug: true, status: true } },
      },
    });

    if (!membership) {
      throw new AppError(403, 'Active membership not found in target organization', 'MEMBERSHIP_NOT_FOUND');
    }

    if (membership.organization.status !== 'ACTIVE') {
      throw new AppError(403, 'Target organization is currently suspended', 'ORG_NOT_ACTIVE');
    }

    return {
      organizationId: membership.organizationId,
      membershipRole: membership.role,
      organizationName: membership.organization.name,
      organizationSlug: membership.organization.slug,
    };
  },
};
