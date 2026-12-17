#!/usr/bin/env node
/**
 * FyAlign — Script Seguro de Geração Prisma & Sincronização de Schema por Ambiente.
 *
 * Regras de Produção (P0) + Compatibilidade Supabase/Vercel:
 * 1. Detecta PostgreSQL automaticamente a partir das variáveis injetadas pela Vercel/Supabase:
 *    - POSTGRES_PRISMA_URL (pooled runtime)
 *    - POSTGRES_URL_NON_POOLING / DIRECT_URL (conexão direta para DDL / db push / migrate)
 *    - DATABASE_URL / POSTGRES_URL
 * 2. Seleciona automaticamente o schema correto:
 *    - postgresql:// ou postgres:// -> prisma/schema.postgresql.prisma
 *    - file: (SQLite local)         -> prisma/schema.prisma
 * 3. NUNCA executa seed destrutivo (deleteMany) durante build/deploy.
 * 4. NUNCA usa --accept-data-loss.
 * 5. Executa apenas o bootstrap idempotente `prisma/ensure-admin.ts` (sem apagar dados existentes).
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = new Set(process.argv.slice(2));
const generateOnly = args.has('--generate-only');
const skipDbSync = process.env.SKIP_DB_SYNC === 'true';

function readEnvFileVar(name) {
  const envFile = path.join(process.cwd(), '.env');
  if (!fs.existsSync(envFile)) return '';
  const content = fs.readFileSync(envFile, 'utf8');
  const regex = new RegExp(`^\\s*${name}\\s*=\\s*["']?([^"'\\r\\n]+)["']?`, 'm');
  const match = content.match(regex);
  return match?.[1]?.trim() || '';
}

function getVar(name) {
  return (process.env[name] || readEnvFileVar(name) || '').trim();
}

function isRealPgUrl(url) {
  if (!url.startsWith('postgresql://') && !url.startsWith('postgres://')) return false;
  // Localmente, ignora placeholders antigos de localhost:5432 a menos que USE_POSTGRES_SCHEMA=true ou VERCEL=1
  const isLocalPlaceholder = /@(localhost|127\.0\.0\.1)(:\d+)?\//i.test(url);
  if (isLocalPlaceholder && !process.env.VERCEL && process.env.USE_POSTGRES_SCHEMA !== 'true') {
    return false;
  }
  return true;
}

const rawPrismaUrl = getVar('POSTGRES_PRISMA_URL');
const rawDatabaseUrl = getVar('DATABASE_URL');
const rawPostgresUrl = getVar('POSTGRES_URL');
const rawDirectUrl = getVar('DIRECT_URL') || getVar('POSTGRES_URL_NON_POOLING');

const pooledUrl = [rawPrismaUrl, rawDatabaseUrl, rawPostgresUrl, rawDirectUrl].find(isRealPgUrl) || '';
const directUrl = [rawDirectUrl, rawDatabaseUrl, rawPostgresUrl, rawPrismaUrl].find(isRealPgUrl) || '';
const isPostgres = Boolean(pooledUrl);

const schemaPath = isPostgres
  ? 'prisma/schema.postgresql.prisma'
  : 'prisma/schema.prisma';

const childEnv = {
  ...process.env,
  PRISMA_BUILD_PROVIDER: isPostgres ? 'postgresql' : 'sqlite',
  ...(isPostgres
    ? {
        DATABASE_URL: pooledUrl,
        DIRECT_URL: directUrl || pooledUrl,
      }
    : {}),
};

function run(cmd) {
  console.log(`[prisma-build] > ${cmd}`);
  execSync(cmd, { stdio: 'inherit', env: childEnv });
}

console.log(
  `[prisma-build] Ambiente detectado: ${
    isPostgres ? 'PostgreSQL (Supabase/Cloud)' : 'SQLite (Local)'
  } (${schemaPath})`
);

// 1. Sempre gera o Prisma Client para o schema ativo
run(`npx prisma generate --schema=${schemaPath}`);

if (generateOnly || skipDbSync) {
  console.log('[prisma-build] Geração concluída (sincronização de banco ignorada por flag).');
  process.exit(0);
}

// 2. Sincronização de estrutura SEM --accept-data-loss
const migrationsDir = path.join(process.cwd(), 'prisma', 'migrations');
const hasMigrations =
  fs.existsSync(migrationsDir) &&
  fs.readdirSync(migrationsDir).some((entry) =>
    fs.statSync(path.join(migrationsDir, entry)).isDirectory()
  );

if (isPostgres && hasMigrations) {
  run(`npx prisma migrate deploy --schema=${schemaPath}`);
} else {
  // Pre-flight seguro: verifica duplicatas e aplica índice único aditivo antes do db push
  run('npx tsx scripts/ensure-setup-unique-index.ts');
  // Sem --accept-data-loss: qualquer alteração destrutiva falha de forma segura antes de apagar dados
  run(`npx prisma db push --schema=${schemaPath}`);
}

// 3. Bootstrap estritamente idempotente (cria Admin apenas se não existir, nunca apaga dados)
run('npx tsx prisma/ensure-admin.ts');
