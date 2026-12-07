import { NextRequest, NextResponse } from 'next/server';
import { verifyLocalUploadSignature, getLocalStorageVaultRoot } from '@/lib/storage/s3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_CHUNKS_ALLOWED = 100;
const DEFAULT_MAX_UPLOAD_BYTES = 105 * 1024 * 1024; // 105 MB teto absoluto
const STALE_PART_TTL_MS = 30 * 60 * 1000; // 30 minutos para limpeza de fragmentos abandonados

function resolveSafeVaultPath(vaultRoot: string, storageKey: string): string | null {
  if (!storageKey || storageKey.includes('..') || storageKey.includes('\0')) {
    return null;
  }
  const normalizedRoot = path.resolve(vaultRoot);
  const resolvedTarget = path.resolve(normalizedRoot, storageKey);
  if (
    resolvedTarget !== normalizedRoot &&
    !resolvedTarget.startsWith(normalizedRoot + path.sep)
  ) {
    return null;
  }
  return resolvedTarget;
}

function cleanupParts(targetPath: string, totalChunks: number) {
  for (let i = 0; i < totalChunks; i++) {
    const part = `${targetPath}.part.${i}`;
    try {
      if (fs.existsSync(part)) fs.unlinkSync(part);
    } catch {
      // noop
    }
  }
}

function purgeStalePartFiles(dirPath: string) {
  try {
    const now = Date.now();
    for (const entry of fs.readdirSync(dirPath)) {
      if (!entry.includes('.part.')) continue;
      const fullPath = path.join(dirPath, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (stat.isFile() && now - stat.mtimeMs > STALE_PART_TTL_MS) {
          fs.unlinkSync(fullPath);
        }
      } catch {
        // noop
      }
    }
  } catch {
    // noop
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get('key');
    const expires = searchParams.get('expires');
    const sig = searchParams.get('sig');
    const maxBytesParam = searchParams.get('maxBytes');
    const chunkIndexParam = searchParams.get('chunkIndex');
    const totalChunksParam = searchParams.get('totalChunks');

    if (!key || !expires || !sig) {
      return NextResponse.json({ error: 'Parâmetros de upload ausentes' }, { status: 400 });
    }

    const isValid = verifyLocalUploadSignature(key, expires, sig, maxBytesParam);
    if (!isValid) {
      return NextResponse.json({ error: 'Assinatura inválida ou URL expirada' }, { status: 403 });
    }

    const parsedMaxBytes =
      maxBytesParam && /^\d+$/.test(maxBytesParam)
        ? Math.min(Number(maxBytesParam), DEFAULT_MAX_UPLOAD_BYTES)
        : DEFAULT_MAX_UPLOAD_BYTES;

    const vaultRoot = getLocalStorageVaultRoot();
    const targetPath = resolveSafeVaultPath(vaultRoot, key);
    if (!targetPath) {
      return NextResponse.json({ error: 'Chave de armazenamento inválida' }, { status: 400 });
    }

    const targetDir = path.dirname(targetPath);
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    } else {
      // Limpeza oportunista de fragmentos abandonados no diretório do caso
      purgeStalePartFiles(targetDir);
    }

    // Lê os bytes recebidos do stream do navegador
    const buffer = Buffer.from(await req.arrayBuffer());

    if (buffer.byteLength === 0) {
      return NextResponse.json(
        { error: 'Corpo do upload vazio não é permitido.' },
        { status: 400 }
      );
    }

    if (buffer.byteLength > parsedMaxBytes) {
      return NextResponse.json(
        {
          error: `Arquivo excede o tamanho máximo autorizado (${(
            parsedMaxBytes /
            (1024 * 1024)
          ).toFixed(1)} MB).`,
          code: 'PAYLOAD_TOO_LARGE',
        },
        { status: 413 }
      );
    }

    const isChunked = totalChunksParam !== null && Number(totalChunksParam) > 1;

    if (!isChunked) {
      fs.writeFileSync(targetPath, buffer);
      const etag = crypto.createHash('md5').update(buffer).digest('hex');

      const response = new NextResponse(null, { status: 200 });
      response.headers.set('ETag', `"${etag}"`);
      response.headers.set('Cache-Control', 'private, no-store');
      return response;
    }

    const chunkIndex = Number(chunkIndexParam);
    const totalChunks = Number(totalChunksParam);

    if (
      !Number.isInteger(chunkIndex) ||
      !Number.isInteger(totalChunks) ||
      chunkIndex < 0 ||
      totalChunks < 2 ||
      totalChunks > MAX_CHUNKS_ALLOWED ||
      chunkIndex >= totalChunks
    ) {
      return NextResponse.json(
        { error: 'Parâmetros de fragmentação (chunkIndex/totalChunks) inválidos.' },
        { status: 400 }
      );
    }

    // Grava o bloco individualmente (idempotente em caso de retry)
    const partPath = `${targetPath}.part.${chunkIndex}`;
    fs.writeFileSync(partPath, buffer);

    // Se ainda não é o último bloco, confirma recepção parcial
    if (chunkIndex < totalChunks - 1) {
      return NextResponse.json(
        {
          success: true,
          completed: false,
          receivedChunk: chunkIndex,
          totalChunks,
        },
        { status: 200 }
      );
    }

    // Último bloco recebido: verifica todos os fragmentos e tamanho acumulado antes de montar
    let accumulatedBytes = 0;
    for (let i = 0; i < totalChunks; i++) {
      const expectedPart = `${targetPath}.part.${i}`;
      if (!fs.existsSync(expectedPart)) {
        return NextResponse.json(
          {
            error: `Bloco ${i + 1}/${totalChunks} ausente no servidor temporário.`,
            code: 'MISSING_CHUNK',
            missingChunk: i,
          },
          { status: 409 }
        );
      }
      accumulatedBytes += fs.statSync(expectedPart).size;
      if (accumulatedBytes > parsedMaxBytes) {
        cleanupParts(targetPath, totalChunks);
        return NextResponse.json(
          {
            error: `Tamanho total dos fragmentos excede o limite autorizado (${(
              parsedMaxBytes /
              (1024 * 1024)
            ).toFixed(1)} MB).`,
            code: 'PAYLOAD_TOO_LARGE',
          },
          { status: 413 }
        );
      }
    }

    const hash = crypto.createHash('md5');
    const fd = fs.openSync(targetPath, 'w');
    try {
      for (let i = 0; i < totalChunks; i++) {
        const expectedPart = `${targetPath}.part.${i}`;
        const chunkData = fs.readFileSync(expectedPart);
        fs.writeSync(fd, chunkData);
        hash.update(chunkData);
      }
    } finally {
      fs.closeSync(fd);
    }

    cleanupParts(targetPath, totalChunks);

    const etag = hash.digest('hex');
    const response = new NextResponse(null, { status: 200 });
    response.headers.set('ETag', `"${etag}"`);
    response.headers.set('Cache-Control', 'private, no-store');
    return response;
  } catch (error) {
    console.error('Erro no upload de storage:', error);
    return NextResponse.json(
      { error: 'Falha ao gravar arquivo no servidor de armazenamento.' },
      { status: 500 }
    );
  }
}
