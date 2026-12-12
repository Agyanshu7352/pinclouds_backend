import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load .env from the server directory
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

  REDIS_URL: z.string().url(),

  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters'),
  MFA_ENCRYPTION_KEY: z.string().min(32),
  SIGNED_URL_SECRET: z.string().min(32),
  SESSION_MAX_AGE_SECONDS: z.coerce.number().default(86400), // 24 hours

  ARGON2_MEMORY_COST: z.coerce.number().int().min(19456).max(262144).default(65536),
  ARGON2_TIME_COST: z.coerce.number().int().min(2).max(10).default(3),
  ARGON2_PARALLELISM: z.coerce.number().int().min(1).max(8).default(1),

  EMAIL_FROM: z.string().default('noreply@pinclouds.com'),
  EMAIL_PROVIDER: z.enum(['console', 'smtp', 'resend']).default('console'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),

  GROQ_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),

  APP_URL: z.string().url().transform(value => new URL(value).origin),
  API_URL: z.string().url().transform(value => new URL(value).origin),

  LOGIN_RATE_LIMIT_MAX: z.coerce.number().default(20),
  LOGIN_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().default(900),
  SIGNUP_RATE_LIMIT_MAX: z.coerce.number().default(5),
  SIGNUP_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().default(3600),

  // Object Storage (Cloudflare R2)
  R2_ENDPOINT: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET_NAME: z.string().default('pinclouds-cvs'),
  R2_PUBLIC_DOMAIN: z.string().optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Invalid environment variables:');
  console.error(JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  process.exit(1);
}

export const env = parsed.data;
if (env.NODE_ENV === 'production' && !env.APP_URL.startsWith('https://')) {
  throw new Error('Production requires a HTTPS APP_URL');
}
if (env.NODE_ENV === 'production' && env.EMAIL_PROVIDER === 'smtp' && (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS)) {
  throw new Error('EMAIL_PROVIDER=smtp requires SMTP_HOST, SMTP_USER, and SMTP_PASS');
}

