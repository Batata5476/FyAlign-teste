import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  AWS_REGION: z.string().default('us-east-1'),
  AWS_ACCESS_KEY_ID: z.string().default('mock-key'),
  AWS_SECRET_ACCESS_KEY: z.string().default('mock-secret'),
  AWS_S3_BUCKET_NAME: z.string().default('fyalign-cases-vault'),
  AWS_S3_ENDPOINT: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default('fyalign-cases-vault'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  EMAIL_PROVIDER: z.enum(['auto', 'smtp', 'resend', 'ethereal', 'memory']).default('auto'),
  EMAIL_FROM: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  RESEND_API_KEY: z.string().optional(),
});

export const env = envSchema.parse({
  DATABASE_URL:
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    'file:./dev.db',
  JWT_SECRET: process.env.JWT_SECRET || 'fyalign-super-secure-production-jwt-secret-key-32chars-min',
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET || 'fyalign-super-secure-refresh-jwt-secret-key-32chars-min',
  AWS_REGION: process.env.AWS_REGION || 'us-east-1',
  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || 'mock-key',
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || 'mock-secret',
  AWS_S3_BUCKET_NAME: process.env.AWS_S3_BUCKET_NAME || 'fyalign-cases-vault',
  AWS_S3_ENDPOINT: process.env.AWS_S3_ENDPOINT || undefined,
  SUPABASE_URL: (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim() || undefined,
  SUPABASE_SERVICE_ROLE_KEY:
    (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '').trim() ||
    undefined,
  SUPABASE_STORAGE_BUCKET: (process.env.SUPABASE_STORAGE_BUCKET || 'fyalign-cases-vault').trim(),
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
  NODE_ENV: process.env.NODE_ENV || 'development',
  EMAIL_PROVIDER: (process.env.EMAIL_PROVIDER as any) || 'auto',
  EMAIL_FROM: process.env.EMAIL_FROM || undefined,
  SMTP_HOST: process.env.SMTP_HOST || undefined,
  SMTP_PORT: process.env.SMTP_PORT || 587,
  SMTP_SECURE: process.env.SMTP_SECURE || undefined,
  SMTP_USER: process.env.SMTP_USER || undefined,
  SMTP_PASS: process.env.SMTP_PASS || undefined,
  RESEND_API_KEY: process.env.RESEND_API_KEY || undefined,
});
