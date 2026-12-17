/**
 * Pre-flight seguro de unicidade em Setup(caseId, versionNumber) antes de `prisma db push`.
 *
 * Motivação:
 * - Em bancos já populados (local ou Supabase), `prisma db push` sem `--accept-data-loss`
 *   aborta com aviso ao tentar criar um novo `@@unique`.
 * - Este script verifica primeiro se existem duplicatas reais; se houver, aborta sem
 *   apagar nada; se houver 0 duplicatas, cria o índice único idempotente via DDL aditivo
 *   (`CREATE UNIQUE INDEX IF NOT EXISTS`), permitindo que `prisma db push` avance com
 *   segurança e zero perda de dados.
 */

import { PrismaClient } from '@prisma/client';

async function main() {
  const isPostgres = process.env.PRISMA_BUILD_PROVIDER === 'postgresql';
  const datasourceUrl = isPostgres
    ? process.env.DIRECT_URL || process.env.DATABASE_URL
    : undefined;

  const prisma = new PrismaClient(
    datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : undefined
  );

  try {
    // 1. Verifica se a tabela "Setup" já existe (em bancos novos/vazios, prisma db push cria tudo)
    let tableExists = false;
    if (isPostgres) {
      const rows = await prisma.$queryRawUnsafe<Array<{ exists: boolean }>>(
        `SELECT to_regclass('public."Setup"') IS NOT NULL AS "exists"`
      );
      tableExists = Boolean(rows?.[0]?.exists);
    } else {
      const rows = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='Setup'`
      );
      tableExists = Boolean(rows && rows.length > 0);
    }

    if (!tableExists) {
      console.log('[prisma-build] Tabela "Setup" ainda não existe; criação inicial delegada ao Prisma.');
      return;
    }

    // 2. Verifica se existem duplicatas reais em (caseId, versionNumber)
    const duplicates = await prisma.$queryRawUnsafe<
      Array<{ caseId: string; versionNumber: number; cnt: number | bigint }>
    >(
      `SELECT "caseId", "versionNumber", COUNT(*) AS "cnt"
       FROM "Setup"
       GROUP BY "caseId", "versionNumber"
       HAVING COUNT(*) > 1`
    );

    if (duplicates.length > 0) {
      console.error(
        '❌ [prisma-build] Abortado: existem versões duplicadas em Setup(caseId, versionNumber):',
        duplicates
      );
      process.exit(1);
    }

    // 3. Cria índice único de forma idempotente e estritamente não-destrutiva
    await prisma.$executeRawUnsafe(
      `CREATE UNIQUE INDEX IF NOT EXISTS "Setup_caseId_versionNumber_key" ON "Setup"("caseId", "versionNumber")`
    );
    console.log('[prisma-build] Índice único Setup(caseId, versionNumber) verificado com segurança.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('❌ [prisma-build] Erro no pre-flight do índice único de Setup:', err);
  process.exit(1);
});
