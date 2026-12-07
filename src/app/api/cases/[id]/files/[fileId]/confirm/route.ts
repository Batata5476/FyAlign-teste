import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import fs from 'fs';
import { prisma } from '@/lib/prisma';
import { authorize } from '@/lib/auth/guard';
import { SLOTS_METADATA } from '@/lib/storage/validator';
import {
  verifyStoredObjectIntegrity,
  resolveLocalStorageFilePath,
  s3Client,
} from '@/lib/storage/s3';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { env } from '@/lib/env';

const confirmSchema = z.object({
  etag: z.string().optional(),
  sha256: z.string().optional(),
});

const LOCKED_CASE_STATUSES = [
  'APPROVED',
  'APPROVED_BY_DOCTOR',
  'IN_PRODUCTION',
  'QUALITY_CONTROL',
  'DISPATCHED',
  'DELIVERED',
  'COMPLETED',
];

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string; fileId: string } }
) {
  const { id: caseId, fileId } = params;

  // 1. Guard Central: exige FILE_UPLOAD, valida mustChangePassword e escopo Cross-Tenant (IDOR)
  const auth = await authorize(req, {
    permission: 'FILE_UPLOAD',
    resource: { type: 'FILE', id: fileId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const { user: sessionUser, resourceData: file } = auth;

  if (file.caseId !== caseId) {
    return NextResponse.json(
      { error: 'Arquivo não encontrado neste caso.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const fullCase = await prisma.case.findUnique({
    where: { id: caseId },
    select: { id: true, status: true },
  });

  if (!fullCase) {
    return NextResponse.json({ error: 'Caso clínico não encontrado.' }, { status: 404 });
  }

  if (LOCKED_CASE_STATUSES.includes(fullCase.status)) {
    return NextResponse.json(
      { error: 'Não é permitido alterar arquivos de caso já aprovado ou em produção.' },
      { status: 400 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const { etag, sha256 } = confirmSchema.parse(body);

    // 2. Validação autoritativa no armazenamento real (existência + tamanho real + SHA-256)
    const slotMeta = SLOTS_METADATA[file.slotNumber];
    const maxAllowedBytes = slotMeta?.maxSizeBytes || 100 * 1024 * 1024;

    const integrity = await verifyStoredObjectIntegrity(file.storageKey, maxAllowedBytes);

    if (!integrity.exists) {
      return NextResponse.json(
        {
          error:
            'Arquivo não localizado ou vazio no servidor de armazenamento. Reenvie o arquivo antes de confirmar.',
          code: 'FILE_NOT_FOUND_IN_STORAGE',
        },
        { status: 400 }
      );
    }

    if (integrity.exceedsLimit) {
      return NextResponse.json(
        {
          error: `Arquivo armazenado (${(integrity.actualSizeBytes / (1024 * 1024)).toFixed(
            1
          )} MB) excede o limite permitido para o slot #${file.slotNumber}.`,
          code: 'FILE_TOO_LARGE',
        },
        { status: 413 }
      );
    }

    const authoritativeHash = integrity.sha256 || sha256 || etag?.replace(/"/g, '') || null;

    const updatedFile = await prisma.caseFile.update({
      where: { id: fileId },
      data: {
        status: 'UPLOADED',
        fileSizeBytes: integrity.actualSizeBytes,
        fileHashSha256: authoritativeHash,
      },
    });

    // 3. Trilha de Auditoria completa
    await prisma.auditLog.create({
      data: {
        caseId,
        userId: sessionUser.userId,
        organizationId: sessionUser.organizationId,
        membershipId: sessionUser.activeMembershipId,
        action: 'CONFIRM_FILE_UPLOAD',
        entityAffected: 'CaseFile',
        payloadDiff: JSON.stringify({
          slotNumber: file.slotNumber,
          fileName: file.originalFileName,
          verifiedSizeBytes: integrity.actualSizeBytes,
          sha256: authoritativeHash,
        }),
        ipAddress: req.ip || req.headers.get('x-forwarded-for') || '127.0.0.1',
        userAgent: req.headers.get('user-agent') || 'Unknown',
      },
    });

    return NextResponse.json({ success: true, file: updatedFile });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0]?.message }, { status: 400 });
    }
    console.error('Erro ao confirmar upload:', error);
    return NextResponse.json({ error: 'Erro ao confirmar arquivo.' }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: { id: string; fileId: string } }
) {
  const { id: caseId, fileId } = params;

  // 1. Guard Central: exige FILE_DELETE, valida mustChangePassword e escopo Cross-Tenant (IDOR)
  const auth = await authorize(req, {
    permission: 'FILE_DELETE',
    resource: { type: 'FILE', id: fileId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const { user: sessionUser, resourceData: file } = auth;

  if (file.caseId !== caseId) {
    return NextResponse.json(
      { error: 'Arquivo não encontrado neste caso.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  const fullCase = await prisma.case.findUnique({
    where: { id: caseId },
    select: { id: true, status: true },
  });

  if (!fullCase) {
    return NextResponse.json({ error: 'Caso clínico não encontrado.' }, { status: 404 });
  }

  if (LOCKED_CASE_STATUSES.includes(fullCase.status)) {
    return NextResponse.json(
      { error: 'Não é permitido excluir arquivos de caso aprovado ou em produção.' },
      { status: 400 }
    );
  }

  await prisma.caseFile.delete({
    where: { id: fileId },
  });

  // 2. Limpeza física best-effort do objeto armazenado
  try {
    if (s3Client) {
      await s3Client.send(
        new DeleteObjectCommand({
          Bucket: env.AWS_S3_BUCKET_NAME,
          Key: file.storageKey,
        })
      );
    } else {
      const localPath = resolveLocalStorageFilePath(file.storageKey);
      if (fs.existsSync(localPath)) {
        fs.unlinkSync(localPath);
      }
    }
  } catch (cleanupErr) {
    console.warn('[confirm/DELETE] Falha ao remover arquivo físico do storage:', cleanupErr);
  }

  // 3. Auditoria completa
  await prisma.auditLog.create({
    data: {
      caseId,
      userId: sessionUser.userId,
      organizationId: sessionUser.organizationId,
      membershipId: sessionUser.activeMembershipId,
      action: 'DELETE_CASE_FILE',
      entityAffected: 'CaseFile',
      payloadDiff: JSON.stringify({
        slotNumber: file.slotNumber,
        fileName: file.originalFileName,
      }),
      ipAddress: req.ip || req.headers.get('x-forwarded-for') || '127.0.0.1',
      userAgent: req.headers.get('user-agent') || 'Unknown',
    },
  });

  return NextResponse.json({ success: true, message: 'Arquivo removido com sucesso' });
}
