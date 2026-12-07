import { NextRequest, NextResponse } from 'next/server';
import { authorize } from '@/lib/auth/guard';
import fs from 'fs';
import { generateDownloadUrl, resolveLocalStorageFilePath } from '@/lib/storage/s3';

/**
 * Endpoint para download e visualização de arquivos do caso (STL, PLY, OBJ, Fotos)
 * Protegido com FILE_DOWNLOAD, isolamento anti-IDOR e Cache-Control estritamente privado.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; fileId: string } }
) {
  const { id: caseId, fileId } = params;

  const auth = await authorize(req, {
    permission: 'FILE_DOWNLOAD',
    resource: { type: 'FILE', id: fileId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const { resourceData: file } = auth;

  if (file.caseId !== caseId) {
    return NextResponse.json(
      { error: 'Arquivo não pertence ao caso informado.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  // 1. Storage Cloud (AWS S3 / R2 ou Supabase Storage): URL assinada privada de curta duração
  try {
    const cloudUrl = await generateDownloadUrl(file.storageKey, 300);
    if (cloudUrl) {
      const redirectRes = NextResponse.redirect(cloudUrl);
      redirectRes.headers.set('Cache-Control', 'private, no-store, max-age=0');
      redirectRes.headers.set('Pragma', 'no-cache');
      return redirectRes;
    }
  } catch (cloudErr) {
    console.error('Erro ao gerar URL assinada de download:', cloudErr);
  }

  // 2. Fallback para storage-vault local (Dev Mode)
  const localFilePath = resolveLocalStorageFilePath(file.storageKey);
  if (!fs.existsSync(localFilePath)) {
    return NextResponse.json(
      { error: 'Arquivo não encontrado no storage local', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const fileBuffer = fs.readFileSync(localFilePath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': file.mimeType || 'application/octet-stream',
      'Content-Disposition': `inline; filename="${encodeURIComponent(file.originalFileName)}"`,
      'Content-Length': fileBuffer.byteLength.toString(),
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
