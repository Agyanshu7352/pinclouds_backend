import crypto from 'crypto';

/** Generate a cryptographically random hex token. */
export function generateToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/** SHA-256 hash a token for storage (invitations, reset tokens, etc.). */
export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
