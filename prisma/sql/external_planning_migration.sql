-- ============================================================================
-- FyAlign External Planning — Procedimento Seguro de Migração e Rollback (PostgreSQL / Supabase)
-- ============================================================================
-- Característica: 100% ADITIVA e NÃO-DESTRUTIVA.
-- - Todas as novas colunas em "Setup" são opcionais (NULL permitidos).
-- - Setups legados existentes permanecem íntegros e consultáveis.
-- - Tabela "SetupStage" e arquivos clínicos em "CaseFile" NÃO são removidos.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. PRE-FLIGHT CHECK (Executar antes do índice único em produção com dados reais)
--    Deve retornar 0 linhas. Se houver versões duplicadas legadas, resolver antes.
-- ----------------------------------------------------------------------------
-- SELECT "caseId", "versionNumber", COUNT(*) AS total
-- FROM "Setup"
-- GROUP BY "caseId", "versionNumber"
-- HAVING COUNT(*) > 1;

-- ----------------------------------------------------------------------------
-- 1. UP (Migração aditiva idempotente)
-- ----------------------------------------------------------------------------
BEGIN;

ALTER TABLE "Setup"
  ADD COLUMN IF NOT EXISTS "externalPlatform" TEXT,
  ADD COLUMN IF NOT EXISTS "externalPlatformName" TEXT,
  ADD COLUMN IF NOT EXISTS "externalViewerUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "externalPublishedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "externalPublishedById" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'Setup_externalPublishedById_fkey'
  ) THEN
    ALTER TABLE "Setup"
      ADD CONSTRAINT "Setup_externalPublishedById_fkey"
      FOREIGN KEY ("externalPublishedById")
      REFERENCES "User"("id")
      ON DELETE SET NULL
      ON UPDATE CASCADE;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "Setup_caseId_versionNumber_key"
  ON "Setup"("caseId", "versionNumber");

COMMIT;

-- ----------------------------------------------------------------------------
-- 2. ROLLBACK (Procedimento de reversão segura sem perder Setups legados)
--    Atenção: só executar rollback após restaurar backup caso já existam
--    novos setups publicados com links externos em produção.
-- ----------------------------------------------------------------------------
-- BEGIN;
-- DROP INDEX IF EXISTS "Setup_caseId_versionNumber_key";
-- ALTER TABLE "Setup" DROP CONSTRAINT IF EXISTS "Setup_externalPublishedById_fkey";
-- ALTER TABLE "Setup"
--   DROP COLUMN IF EXISTS "externalPublishedById",
--   DROP COLUMN IF EXISTS "externalPublishedAt",
--   DROP COLUMN IF EXISTS "externalViewerUrl",
--   DROP COLUMN IF EXISTS "externalPlatformName",
--   DROP COLUMN IF EXISTS "externalPlatform";
-- COMMIT;
