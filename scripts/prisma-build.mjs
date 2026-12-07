#!/usr/bin/env node
/**
 * FyAlign — Script Seguro de Geração Prisma & Sincronização de Schema por Ambiente.
 *
 * Regras de Produção (P0):
 * 1. Seleciona automaticamente o schema correto com base em DATABASE_URL:
 *    - postgresql:// ou postgres:// -> prisma/schema.postgresql.prisma
 *    - file: (SQLite local)         -> prisma/schema.prisma
 * 2. NUNCA executa seed destrutivo (deleteMany) durante build/deploy.
 * 3. NUNCA usa --accept-data-loss.
 * 4. Em produção PostgreSQL, prioriza `prisma migrate deploy` se houver diretório prisma/migrations;
 *    caso contrário executa `prisma db push` em modo estritamente não-destrutivo.
 * 5. Executa apenas o bootstrap idempotente `prisma/ensure-admin.ts` (sem apagar dados existentes).
 */

import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = new Set(process.argv.slice(2));
const generateOnly = args.has('--generate-only');
const skipDbSync = process.env.SKIP_DB_SYNC === 'true';

// Lê DATABASE_URL do ambiente (Vercel/OS tem prioridade) ou fallback para .env local
function resolveDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL.trim();
  const envFile = path.join(process.cwd(), '.env');
  if (fs.existsSync(envFile)) {
    const content = fs.readFileSync(envFile, 'utf8');
    const match = content.match(/^\s*DATABASE_URL\s*=\s*["']?([^"'\r\n]+)["']?/m);
    if (match?.[1]) return match[1].trim();
  }
  return '';
}

const databaseUrl = resolveDatabaseUrl();
const isPostgres =
  databaseUrl.startsWith('postgresql://') || databaseUrl.startsWith('postgres://');

const schemaPath = isPostgres
  ? 'prisma/schema.postgresql.prisma'
  : 'prisma/schema.prisma';

function run(cmd) {
  console.log(`[prisma-build] > ${cmd}`);
  execSync(cmd, { stdio: 'inherit', env: process.env });
}

console.log(
  `[prisma-build] Ambiente detectado: ${isPostgres ? 'PostgreSQL' : 'SQLite'} (${schemaPath})`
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
  // Sem --accept-data-loss: qualquer alteração destrutiva falha de forma segura antes de apagar dados
  run(`npx prisma db push --schema=${schemaPath}`);
}

// 3. Bootstrap estritamente idempotente (cria Admin apenas se não existir, nunca apaga dados)
run('npx tsx prisma/ensure-admin.ts');
