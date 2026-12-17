import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { authorize } from '@/lib/auth/guard';
import { calculateProductionDueAt } from '@/lib/sla/treatment-sla';
import {
  sanitizeUrlForAudit,
  validateAndNormalizeExternalViewerUrl,
  SETUP_APPROVAL_DECLARATION_TEXT,
  SETUP_APPROVAL_DECLARATION_VERSION,
} from '@/lib/setup/externalPlanning';

const approveSchema = z.object({
  professionalAcceptance: z.boolean().refine((v) => v === true, {
    message: 'É obrigatório aceitar a responsabilidade técnica do plano ortodôntico (RN-02).',
  }),
  acceptedSetupId: z.string().trim().min(1).optional(),
  acceptedVersionNumber: z.coerce.number().int().positive().optional(),
  declarationVersion: z.string().trim().min(1).max(80).optional(),
  declarationText: z.string().trim().min(20).max(2000).optional(),
  clinicalNotes: z.string().max(4000).optional(),
});

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string; setupId: string } }
) {
  const { id: caseId, setupId } = params;

  // 1. Guard Central de Autorização: Valida Sessão, Permissão SETUP_APPROVE,
  // Role DOCTOR, CRO_STATUS === VERIFIED e Escopo do Setup/Clínica (Cross-tenant IDOR)
  const auth = await authorize(req, {
    permission: 'SETUP_APPROVE',
    resource: { type: 'SETUP', id: setupId },
  });

  if (!auth.authorized) {
    return auth.response;
  }

  const { user: sessionUser, resourceData: targetSetup } = auth;

  // Confirma que o setup pertence ao caseId da rota
  if (targetSetup.caseId !== caseId) {
    return NextResponse.json(
      { error: 'Setup virtual não pertence ao caso informado.', code: 'NOT_FOUND' },
      { status: 404 }
    );
  }

  if (targetSetup.status === 'APPROVED') {
    return NextResponse.json(
      { error: 'Este setup virtual já foi aprovado anteriormente.' },
      { status: 400 }
    );
  }

  if (targetSetup.status !== 'PUBLISHED') {
    return NextResponse.json(
      {
        error:
          'Apenas setups publicados e pendentes de revisão podem ser aprovados clinicamente.',
        code: 'SETUP_NOT_APPROVABLE',
      },
      { status: 400 }
    );
  }

  // Se o setup pertence ao modelo de planejamento externo, valida presença do link HTTPS
  if (targetSetup.externalPlatform) {
    const linkCheck = validateAndNormalizeExternalViewerUrl(
      targetSetup.externalViewerUrl || ''
    );
    if (!linkCheck.valid) {
      return NextResponse.json(
        {
          error:
            'Aprovação bloqueada: este setup externo não possui um link HTTPS de planejamento válido.',
          code: 'INVALID_EXTERNAL_PLANNING_URL',
        },
        { status: 400 }
      );
    }
  }

  try {
    const body = await req.json();
    const {
      acceptedSetupId,
      acceptedVersionNumber,
      declarationVersion,
      declarationText,
      clinicalNotes,
    } = approveSchema.parse(body);

    // Garante vínculo estrito da confirmação à versão/ID exatos do Setup (impede reaproveitamento)
    if (acceptedSetupId && acceptedSetupId !== setupId) {
      return NextResponse.json(
        {
          error:
            'A confirmação clínica enviada pertence a outro Setup e não pode ser reaproveitada nesta versão.',
          code: 'SETUP_VERSION_MISMATCH',
        },
        { status: 409 }
      );
    }

    if (
      acceptedVersionNumber !== undefined &&
      acceptedVersionNumber !== targetSetup.versionNumber
    ) {
      return NextResponse.json(
        {
          error: `A confirmação enviada refere-se à versão v${acceptedVersionNumber}, mas o Setup alvo é a versão v${targetSetup.versionNumber}. Recarregue e confirme a versão correta.`,
          code: 'SETUP_VERSION_MISMATCH',
        },
        { status: 409 }
      );
    }

    const effectiveDeclarationText = declarationText || SETUP_APPROVAL_DECLARATION_TEXT;
    const effectiveDeclarationVersion =
      declarationVersion || SETUP_APPROVAL_DECLARATION_VERSION;

    if (declarationText && declarationText !== SETUP_APPROVAL_DECLARATION_TEXT) {
      return NextResponse.json(
        {
          error:
            'A declaração de responsabilidade profissional enviada não corresponde ao termo vigente. Atualize a página e confirme novamente.',
          code: 'DECLARATION_MISMATCH',
        },
        { status: 400 }
      );
    }

    const declarationHashSha256 = crypto
      .createHash('sha256')
      .update(
        `${effectiveDeclarationVersion}|${setupId}|v${targetSetup.versionNumber}|${effectiveDeclarationText}`
      )
      .digest('hex');

    const clientIp = req.ip || req.headers.get('x-forwarded-for') || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Browser/Clinical';
    const now = new Date();

    const maxAligners = Math.max(
      targetSetup.upperAlignersCount || 0,
      targetSetup.lowerAlignersCount || 0
    );
    let planType = 'FULL';
    let amount = 4490.0;

    if (maxAligners <= 14) {
      planType = 'LITE';
      amount = 1890.0;
    } else if (maxAligners <= 26) {
      planType = 'MODERATE';
      amount = 2990.0;
    }

    const orderYear = now.getFullYear();
    const randomSuffix = crypto.randomInt(10000, 99999);
    const orderCode = `OP-${orderYear}-${randomSuffix}`;

    const txResult = await prisma.$transaction(async (tx) => {
      // 1. Transição atômica condicional: só aprova se ainda estiver PUBLISHED (evita dupla aprovação concorrente)
      const claimed = await tx.setup.updateMany({
        where: { id: setupId, status: 'PUBLISHED' },
        data: {
          status: 'APPROVED',
          approvedByDoctorId: sessionUser.userId,
          approvedAt: now,
          approvalIpAddress: clientIp,
        },
      });

      if (claimed.count === 0) {
        return null;
      }

      const updatedSetup = await tx.setup.findUniqueOrThrow({
        where: { id: setupId },
      });

      // 2. Gatilho Duplo: Verificar se o contrato comercial já está confirmado
      const existingContract = await tx.caseCommercialContract.findUnique({
        where: { caseId },
      });

      const isContractConfirmed =
        existingContract &&
        (existingContract.status === 'CONFIRMED' || existingContract.status === 'AMENDED');
      const finalCaseStatus = isContractConfirmed ? 'IN_PRODUCTION' : 'APPROVED';

      // Transicionar o caso (RN-03: imutabilidade clínica garantida a partir de APPROVED)
      await tx.case.update({
        where: { id: caseId },
        data: {
          status: finalCaseStatus,
          approvedAt: now,
        },
      });

      // 2.1 Atualiza a OS ativa (Pedido Inicial ou Refinamento) e calcula productionDueAt se aplicável
      const activeServiceOrder = await tx.serviceOrder.findFirst({
        where: {
          caseId,
          type: { in: ['INITIAL', 'REFINEMENT'] },
          status: { notIn: ['DELIVERED', 'CANCELLED'] },
        },
        include: {
          refinementRequest: true,
        },
        orderBy: { sequenceNumber: 'desc' },
      });

      if (activeServiceOrder) {
        const isRefinementCommercialOk =
          activeServiceOrder.type !== 'REFINEMENT' ||
          !activeServiceOrder.requiresNewBudget ||
          activeServiceOrder.refinementRequest?.commercialStatus === 'APPROVED' ||
          activeServiceOrder.refinementRequest?.commercialStatus === 'COMMERCIALLY_APPROVED';

        const canReleaseImmediately = Boolean(isContractConfirmed) && isRefinementCommercialOk;

        const productionDueAt = canReleaseImmediately
          ? calculateProductionDueAt(now, {
              days: existingContract?.productionSlaDays,
              dayType: existingContract?.productionSlaDayType,
            })
          : null;

        await tx.serviceOrder.update({
          where: { id: activeServiceOrder.id },
          data: {
            approvedAt: now,
            productionDueAt: productionDueAt ?? activeServiceOrder.productionDueAt,
            status: canReleaseImmediately ? 'RELEASED_FOR_PRODUCTION' : 'WAITING_PAYMENT',
          },
        });
      }

      // 3. Geração automática de Ordem de Produção (OP) imutável
      const createdOrder = await tx.order.create({
        data: {
          caseId,
          orderCode,
          planType,
          amount,
          paymentStatus: 'PENDING',
          contractId: existingContract?.id || null,
        },
      });

      await tx.operationalEvent.create({
        data: {
          caseId,
          serviceOrderId: activeServiceOrder?.id || null,
          eventType: 'SETUP_APPROVED',
          channel: 'PORTAL',
          summary: `Setup virtual v${targetSetup.versionNumber} aprovado clinicamente por ${sessionUser.fullName} (OP ${orderCode})`,
          details: clinicalNotes || null,
          isInternalOnly: false,
          recordedById: sessionUser.userId,
          occurredAt: now,
        },
      });

      // 4. Trilha de Auditoria completa e vinculada à versão específica do Setup e à OP
      await tx.auditLog.create({
        data: {
          caseId,
          userId: sessionUser.userId,
          organizationId: sessionUser.organizationId,
          membershipId: sessionUser.activeMembershipId,
          action: 'SETUP_APPROVED',
          entityAffected: 'Setup',
          payloadDiff: JSON.stringify({
            setupId,
            versionNumber: targetSetup.versionNumber,
            externalPlatform: targetSetup.externalPlatform || null,
            externalPlatformName: targetSetup.externalPlatformName || null,
            externalViewerOriginPath: sanitizeUrlForAudit(targetSetup.externalViewerUrl),
            approvedByUserId: sessionUser.userId,
            approvedByName: sessionUser.fullName,
            approvedByCro: sessionUser.professionalIdCro,
            acceptedAt: now.toISOString(),
            declarationVersion: effectiveDeclarationVersion,
            declarationText: effectiveDeclarationText,
            declarationHashSha256,
            orderId: createdOrder.id,
            orderCode,
            planType,
            amount,
            clientIp,
            clinicalNotes: clinicalNotes || null,
          }),
          ipAddress: clientIp,
          userAgent,
        },
      });

      return { updatedSetup, createdOrder };
    });

    if (!txResult) {
      return NextResponse.json(
        {
          error: 'Este setup virtual já foi aprovado ou processado por outra solicitação.',
          code: 'SETUP_ALREADY_PROCESSED',
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      message: 'Setup virtual aprovado com sucesso! Ordem de Produção emitida.',
      setup: txResult.updatedSetup,
      order: txResult.createdOrder,
      approvedAt: now.toISOString(),
      cro: sessionUser.professionalIdCro,
      declarationVersion: effectiveDeclarationVersion,
      declarationHashSha256,
    });
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
    }
    return NextResponse.json(
      { error: error.message || 'Erro ao aprovar setup' },
      { status: 500 }
    );
  }
}
