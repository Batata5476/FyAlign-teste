import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { authorize } from '@/lib/auth/guard';
import fs from 'fs';
import { generateDownloadUrl, resolveLocalStorageFilePath } from '@/lib/storage/s3';

/**
 * Endpoint para streaming de STL do estágio (Sprint 1 - Setup Real)
 * GET /api/cases/:id/stages/:stageId/mesh?arch=upper|lower
 */
export async function GET(
  req: NextRequest,
  { params }: { params: { id: string; stageId: string } }
) {
  const { id: caseId, stageId } = params;

  const auth = await authorize(req, {
    permission: 'SETUP_READ',
    resource: { type: 'CASE', id: caseId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const arch = req.nextUrl.searchParams.get('arch')?.toLowerCase() || 'upper';

  const stage = await prisma.setupStage.findUnique({
    where: { id: stageId },
    include: {
      setup: {
        include: {
          case: true,
        },
      },
    },
  });

  if (!stage || stage.setup.caseId !== caseId) {
    return NextResponse.json({ error: 'Estágio não encontrado' }, { status: 404 });
  }

  const storageKey = arch === 'lower' ? stage.lowerMeshStorageKey : stage.upperMeshStorageKey;

  if (!storageKey) {
    return NextResponse.json({ error: `Malha ${arch} não cadastrada para este estágio` }, { status: 404 });
  }

  // 1. Storage Cloud (AWS S3 / R2 ou Supabase Storage)
  try {
    const cloudUrl = await generateDownloadUrl(storageKey, 300);
    if (cloudUrl) {
      const redirectRes = NextResponse.redirect(cloudUrl);
      redirectRes.headers.set('Cache-Control', 'private, no-store, max-age=0');
      redirectRes.headers.set('Pragma', 'no-cache');
      return redirectRes;
    }
  } catch (cloudErr) {
    console.error('Erro ao gerar URL assinada da malha 3D:', cloudErr);
  }

  // 2. Ambiente Local: busca em storage-vault
  const localFilePath = resolveLocalStorageFilePath(storageKey);
  if (!fs.existsSync(localFilePath)) {
    return NextResponse.json(
      { error: `Arquivo físico do estágio não encontrado no storage (${storageKey})` },
      { status: 404 }
    );
  }

  const fileBuffer = fs.readFileSync(localFilePath);
  return new NextResponse(fileBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/sla',
      'Content-Disposition': `inline; filename="stage_${stage.stageIndex}_${arch}.stl"`,
      'Content-Length': fileBuffer.byteLength.toString(),
      'Cache-Control': 'private, no-store, max-age=0',
      'Pragma': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
