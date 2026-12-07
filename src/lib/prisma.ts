import fs from 'fs';
import path from 'path';
import { PrismaClient } from '@prisma/client';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

function isRealPostgresUrl(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed.startsWith('postgresql://') && !trimmed.startsWith('postgres://')) {
    return false;
  }
  const isLocalPlaceholder = /@(localhost|127\.0\.0\.1)(:\d+)?\//i.test(trimmed);
  if (isLocalPlaceholder && !process.env.VERCEL && process.env.USE_POSTGRES_SCHEMA !== 'true') {
    return false;
  }
  return true;
}

function resolvePostgresRuntimeUrl(): string | undefined {
  const candidates = [
    process.env.POSTGRES_PRISMA_URL,
    process.env.DATABASE_URL,
    process.env.POSTGRES_URL,
    process.env.POSTGRES_URL_NON_POOLING,
  ];
  for (const raw of candidates) {
    if (isRealPostgresUrl(raw)) {
      return raw!.trim();
    }
  }
  return undefined;
}

function isGeneratedClientPostgres(): boolean {
  try {
    const generatedSchemaPath = path.join(
      process.cwd(),
      'node_modules',
      '.prisma',
      'client',
      'schema.prisma'
    );
    if (fs.existsSync(generatedSchemaPath)) {
      const content = fs.readFileSync(generatedSchemaPath, 'utf8');
      return /provider\s*=\s*"postgresql"/.test(content);
    }
  } catch {
    // fallback abaixo
  }
  return Boolean(resolvePostgresRuntimeUrl());
}

function resolvePrismaDatasourceUrl(): string | undefined {
  // 1. Prioridade absoluta quando o Prisma Client foi gerado para PostgreSQL (Supabase / Cloud)
  if (isGeneratedClientPostgres()) {
    const pgUrl = resolvePostgresRuntimeUrl();
    if (pgUrl) return pgUrl;
  }

  // 2. Fallback apenas se rodando na Vercel com SQLite embarcado (sem PostgreSQL)
  if (process.env.VERCEL) {
    try {
      const tmpDbPath = '/tmp/dev.db';
      if (!fs.existsSync(tmpDbPath)) {
        const bundledCandidates = [
          path.join(process.cwd(), 'prisma', 'dev.db'),
          path.resolve(__dirname, '../../prisma/dev.db'),
          path.resolve(__dirname, '../../../prisma/dev.db'),
        ];
        const sourceDb = bundledCandidates.find((candidate) => fs.existsSync(candidate));
        if (sourceDb) {
          fs.copyFileSync(sourceDb, tmpDbPath);
        }
      }
      if (fs.existsSync(tmpDbPath)) {
        return `file:${tmpDbPath}`;
      }
    } catch (err) {
      console.warn('[Prisma Vercel SQLite] Fallback para datasource padrão:', err);
    }
  }
  return undefined;
}

const runtimeDatasourceUrl = resolvePrismaDatasourceUrl();

const basePrisma =
  globalForPrisma.prisma ||
  new PrismaClient({
    ...(runtimeDatasourceUrl
      ? { datasources: { db: { url: runtimeDatasourceUrl } } }
      : {}),
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

// Proxy transparente para suportar prisma.clinic mapeando para prisma.organization
export const prisma = new Proxy(basePrisma, {
  get(target, prop, receiver) {
    if (prop === 'clinic') {
      return (target as any).organization;
    }
    return Reflect.get(target, prop, receiver);
  },
}) as PrismaClient & { clinic: any };

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = basePrisma;
