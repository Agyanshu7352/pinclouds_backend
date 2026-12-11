import { z } from 'zod';

export const signupSchema = z
  .object({
    accountType: z.enum(['INDIVIDUAL', 'ORGANIZATION']),
    email: z.string().email().trim().toLowerCase(),
    password: z.string().min(1).max(128),
    displayName: z.string().min(1).max(100).optional(),
    organizationName: z.string().min(1).max(200).optional(),
  })
  .refine(
    (data) => {
      if (data.accountType === 'ORGANIZATION') {
        return !!data.organizationName;
      }
      return true;
    },
    {
      message: 'Organization name is required for organization accounts',
      path: ['organizationName'],
    }
  );

export const loginSchema = z.object({
  secondFactor: z.string().trim().min(6).max(32).optional(),
  email: z.string().email().trim().toLowerCase(),
  password: z.string().min(1).max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string(),
  newPassword: z.string(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string(),
  newPassword: z.string(),
});

export const verifyEmailSchema = z.object({
  token: z.string(),
});

export const resendVerificationSchema = z.object({
  email: z.string().email().trim().toLowerCase(),
});

export const switchOrgSchema = z.object({
  organizationId: z.string().uuid(),
});
