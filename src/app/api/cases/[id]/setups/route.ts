import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { authorize } from '@/lib/auth/guard';
import { hasPermission } from '@/lib/auth/rbac';
import { formatPatientCode } from '@/lib/patient360/overview-aggregator';
import {
  publishExternalSetupSchema,
  validateAndNormalizeExternalViewerUrl,
  sanitizeUrlForAudit,
  getExternalPlatformLabel,
} from '@/lib/setup/externalPlanning';

function safeJsonArray(raw: string | null | undefined): any[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function serializeSetup(setup: any) {
  return {
    id: setup.id,
    caseId: setup.caseId,
    versionNumber: setup.versionNumber,
    status: setup.status,
    upperAlignersCount: setup.upperAlignersCount,
    lowerAlignersCount: setup.lowerAlignersCount,
    externalPlatform: setup.externalPlatform || null,
    externalPlatformName: setup.externalPlatformName || null,
    externalPlatformLabel: getExternalPlatformLabel(
      setup.externalPlatform,
      setup.externalPlatformName
    ),
    externalViewerUrl: setup.externalViewerUrl || null,
    externalPublishedAt: setup.externalPublishedAt || setup.createdAt,
    externalPublishedById: setup.externalPublishedById || null,
    externalPublishedBy: setup.externalPublishedBy || null,
    iprSchedule: safeJsonArray(setup.iprSchedule),
    attachmentSchedule: safeJsonArray(setup.attachmentSchedule),
    plannerComments: setup.plannerComments || null,
    approvedByDoctorId: setup.approvedByDoctorId || null,
    approvedByDoctor: setup.approvedByDoctor || null,
    approvedAt: setup.approvedAt || null,
    createdAt: setup.createdAt,
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const caseId = params.id;

  const auth = await authorize(req, {
    permission: 'SETUP_READ',
    resource: { type: 'CASE', id: caseId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const sessionUser = auth.user;
  const userCtx = { role: sessionUser.role, permissions: sessionUser.permissions };
  const canReadPatient = hasPermission(userCtx, 'PATIENT_READ');

  const clinicalCase = await prisma.case.findUnique({
    where: { id: caseId },
    include: {
      patient: true,
      doctor: {
        select: {
          id: true,
          fullName: true,
          professionalIdCro: true,
        },
      },
      setups: {
        orderBy: { versionNumber: 'desc' },
        include: {
          approvedByDoctor: {
            select: { fullName: true, professionalIdCro: true },
          },
          externalPublishedBy: {
            select: { id: true, fullName: true },
          },
        },
      },
    },
  });

  if (!clinicalCase) {
    return NextResponse.json({ error: 'Caso não encontrado.' }, { status: 404 });
  }

  const sanitizedPatient = canReadPatient
    ? {
        ...clinicalCase.patient,
        patientCode: formatPatientCode(clinicalCase.patient.id),
        piiMinimized: false,
      }
    : {
        id: clinicalCase.patient.id,
        patientCode: formatPatientCode(clinicalCase.patient.id),
        fullName: null,
        birthDate: null,
        gender: null,
        phone: null,
        email: null,
        tcleSigned: clinicalCase.patient.tcleSigned,
        clinicId: clinicalCase.patient.clinicId,
        piiMinimized: true,
      };

  return NextResponse.json(
    {
      caseId: clinicalCase.id,
      caseCode: clinicalCase.caseCode,
      status: clinicalCase.status,
      patient: sanitizedPatient,
      doctor: clinicalCase.doctor,
      setups: clinicalCase.setups.map(serializeSetup),
    },
    {
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
      },
    }
  );
}

/**
 * POST /api/cases/:id/setups
 * Publica uma NOVA versão imutável de Setup Virtual vinculada a um link externo HTTPS
 * (Nemo3D ou plataforma personalizada).
 *
 * - Não aceita upload de arquivos STL (rejeita multipart/form-data com HTTP 415).
 * - Não realiza fetch server-side da URL (proteção contra SSRF).
 * - Sempre cria nova versão (versionNumber + 1), preservando o histórico integral.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const caseId = params.id;

  // Guard Central: aceita SETUP_PUBLISH ou SETUP_CREATE com escopo do caso
  let auth = await authorize(req, {
    permission: 'SETUP_PUBLISH',
    resource: { type: 'CASE', id: caseId },
  });

  if (!auth.authorized) {
    const fallbackAuth = await authorize(req, {
      permission: 'SETUP_CREATE',
      resource: { type: 'CASE', id: caseId },
    });
    if (!fallbackAuth.authorized) {
      return auth.response;
    }
    auth = fallbackAuth;
  }

  const sessionUser = auth.user;

  // Bloqueia expressamente qualquer tentativa de upload multipart/STL no novo fluxo
  const contentType = (req.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('multipart/form-data') || contentType.includes('application/octet-stream')) {
    return NextResponse.json(
      {
        error:
          'Upload de arquivos STL para setups foi descontinuado. Publique o planejamento informando o link HTTPS externo (Nemo3D ou plataforma personalizada) em formato JSON.',
        code: 'STL_SETUP_UPLOAD_DISCONTINUED',
      },
      { status: 415 }
    );
  }

  const existingCase = await prisma.case.findUnique({
    where: { id: caseId },
    select: { id: true },
  });

  if (!existingCase) {
    return NextResponse.json({ error: 'Caso não encontrado.' }, { status: 404 });
  }

  try {
    const rawBody = await req.json();

    // Bloqueia tentativas de injetar arquivos/stages binários legados via JSON
    if (Array.isArray(rawBody?.stages) && rawBody.stages.length > 0) {
      return NextResponse.json(
        {
          error:
            'Publicação baseada em malhas/estágios STL foi descontinuada. Informe externalPlatform e externalViewerUrl (HTTPS).',
          code: 'STL_SETUP_UPLOAD_DISCONTINUED',
        },
        { status: 400 }
      );
    }

    const input = publishExternalSetupSchema.parse(rawBody);
    const urlCheck = validateAndNormalizeExternalViewerUrl(input.externalViewerUrl);
    if (!urlCheck.valid || !urlCheck.normalizedUrl) {
      return NextResponse.json(
        { error: urlCheck.error || 'Link HTTPS do planejamento inválido.' },
        { status: 400 }
      );
    }

    const normalizedUrl = urlCheck.normalizedUrl;
    const platformName =
      input.externalPlatform === 'OTHER'
        ? (input.externalPlatformName || '').trim()
        : null;
    const platformLabel = getExternalPlatformLabel(input.externalPlatform, platformName);

    const now = new Date();
    const clientIp = req.ip || req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'FyAlign/ExternalPlanning';
    const sanitizedAuditUrl = sanitizeUrlForAudit(normalizedUrl);

    // Transação com retentativa controlada em caso de colisão concorrente na restrição @@unique([caseId, versionNumber])
    const MAX_VERSION_RETRIES = 4;
    let createdSetup: any = null;
    let assignedVersion = 1;

    for (let attempt = 1; attempt <= MAX_VERSION_RETRIES; attempt++) {
      try {
        const txResult = await prisma.$transaction(async (tx) => {
          const latest = await tx.setup.findFirst({
            where: { caseId },
            orderBy: { versionNumber: 'desc' },
            select: { versionNumber: true },
          });
          const nextVersion = latest ? latest.versionNumber + 1 : 1;

          // 1. Cria nova versão imutável do Setup (nunca sobrescreve versões anteriores)
          const setup = await tx.setup.create({
            data: {
              caseId,
              versionNumber: nextVersion,
              status: 'PUBLISHED',
              upperAlignersCount: input.upperAlignersCount,
              lowerAlignersCount: input.lowerAlignersCount,
              externalPlatform: input.externalPlatform,
              externalPlatformName: platformName,
              externalViewerUrl: normalizedUrl,
              externalPublishedAt: now,
              externalPublishedById: sessionUser.userId,
              iprSchedule:
                input.iprSchedule.length > 0 ? JSON.stringify(input.iprSchedule) : null,
              attachmentSchedule:
                input.attachmentSchedule.length > 0
                  ? JSON.stringify(input.attachmentSchedule)
                  : null,
              plannerComments: input.plannerComments?.trim() || null,
            },
            include: {
              approvedByDoctor: {
                select: { fullName: true, professionalIdCro: true },
              },
              externalPublishedBy: {
                select: { id: true, fullName: true },
              },
            },
          });

          // 2. Transiciona caso para WAITING_DOCTOR_APPROVAL
          await tx.case.update({
            where: { id: caseId },
            data: {
              status: 'WAITING_DOCTOR_APPROVAL',
              assignedPlannerId: sessionUser.userId,
            },
          });

          // 3. Atualiza marco setupSentAt da OS ativa (se existir) e grava evento operacional
          const activeServiceOrder = await tx.serviceOrder.findFirst({
            where: {
              caseId,
              type: { in: ['INITIAL', 'REFINEMENT'] },
              status: { notIn: ['DELIVERED', 'CANCELLED'] },
            },
            orderBy: { sequenceNumber: 'desc' },
          });

          if (activeServiceOrder) {
            await tx.serviceOrder.update({
              where: { id: activeServiceOrder.id },
              data: {
                setupSentAt: activeServiceOrder.setupSentAt || now,
                status:
                  activeServiceOrder.status === 'RECEIVED' ||
                  activeServiceOrder.status === 'IN_PLANNING'
                    ? 'WAITING_APPROVAL'
                    : activeServiceOrder.status,
              },
            });
          }

          await tx.operationalEvent.create({
            data: {
              caseId,
              serviceOrderId: activeServiceOrder?.id || null,
              eventType: 'SETUP_PUBLISHED',
              channel: 'PORTAL',
              summary: `Setup v${nextVersion} publicado via ${platformLabel} (${input.upperAlignersCount} sup / ${input.lowerAlignersCount} inf)`,
              details: null,
              isInternalOnly: false,
              recordedById: sessionUser.userId,
              occurredAt: now,
            },
          });

          // 4. Trilha de Auditoria SEM tokens/query parameters da URL
          await tx.auditLog.create({
            data: {
              caseId,
              userId: sessionUser.userId,
              organizationId: sessionUser.organizationId,
              membershipId: sessionUser.activeMembershipId,
              action: 'SETUP_PUBLISHED_EXTERNAL',
              entityAffected: 'Setup',
              payloadDiff: JSON.stringify({
                setupId: setup.id,
                versionNumber: nextVersion,
                externalPlatform: input.externalPlatform,
                externalPlatformName: platformName,
                externalViewerOriginPath: sanitizedAuditUrl,
                upperAlignersCount: input.upperAlignersCount,
                lowerAlignersCount: input.lowerAlignersCount,
                iprItemsCount: input.iprSchedule.length,
                attachmentItemsCount: input.attachmentSchedule.length,
              }),
              ipAddress: clientIp,
              userAgent,
            },
          });

          return { setup, nextVersion };
        });

        createdSetup = txResult.setup;
        assignedVersion = txResult.nextVersion;
        break;
      } catch (txErr: any) {
        const isUniqueConflict =
          txErr?.code === 'P2002' ||
          String(txErr?.message || '').includes('UNIQUE constraint failed');
        if (isUniqueConflict && attempt < MAX_VERSION_RETRIES) {
          continue;
        }
        if (isUniqueConflict) {
          return NextResponse.json(
            {
              error:
                'Conflito de concorrência ao gerar a próxima versão do Setup. Tente novamente.',
              code: 'SETUP_VERSION_CONFLICT',
            },
            { status: 409 }
          );
        }
        throw txErr;
      }
    }

    return NextResponse.json(
      {
        message: `Setup Virtual v${assignedVersion} (${platformLabel}) publicado com sucesso.`,
        setup: serializeSetup(createdSetup),
      },
      { status: 201 }
    );
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message || 'Dados do planejamento inválidos.' },
        { status: 400 }
      );
    }
    console.error('Erro ao publicar setup externo:', error);
    return NextResponse.json(
      { error: error.message || 'Erro ao publicar setup virtual.' },
      { status: 500 }
    );
  }
}

/**
 * Imutabilidade de versões publicadas: links não podem ser alterados silenciosamente.
 */
export async function PUT() {
  return NextResponse.json(
    {
      error:
        'Setups publicados são imutáveis. Para alterar o link ou dados técnicos do planejamento, publique uma nova versão via POST.',
      code: 'SETUP_IMMUTABLE_VERSIONING',
    },
    { status: 405 }
  );
}

export async function PATCH() {
  return NextResponse.json(
    {
      error:
        'Setups publicados são imutáveis. Para alterar o link ou dados técnicos do planejamento, publique uma nova versão via POST.',
      code: 'SETUP_IMMUTABLE_VERSIONING',
    },
    { status: 405 }
  );
}
