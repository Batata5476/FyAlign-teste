/**
 * Suíte de Homologação 10/10 — FyAlign External Planning
 *
 * Valida todos os 10 critérios de aceite da arquitetura de Planejamento Externo
 * (Nemo3D e plataformas personalizadas) sem dependência de seeds fixos:
 *   1. Novos Setups publicados com exatamente um link HTTPS externo válido
 *   2. Suporte a Nemo3D e plataformas personalizadas (OTHER + externalPlatformName)
 *   3. Versões anteriores preservadas e consultáveis (histórico integral)
 *   4. Links não podem ser alterados silenciosamente após publicação (PUT/PATCH -> 405)
 *   5. Aprovação exige CRO verificado (bloqueia sem CRO -> 403 CRO_NOT_VERIFIED)
 *   6. Rejeição gera solicitação de ajustes, mensagem no chat, evento operacional e histórico
 *   7. Geração automática de Ordem de Produção (OP) continua operando na aprovação
 *   8. Zero dependência do viewer Three.js / componentes 3D nas telas e em package.json
 *   9. Nenhuma rota antiga permite publicar arquivos STL no novo fluxo (415 / 400 / 410 Gone)
 *  10. RBAC, LGPD (minimização de PII) e Auditoria sem vazamento de tokens/query params
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '../src/lib/prisma';
import { signAccessToken } from '../src/lib/auth/jwt';
import { ROLE_DEFAULT_PERMISSIONS, UserRole } from '../src/lib/auth/rbac';
import {
  validateAndNormalizeExternalViewerUrl,
  sanitizeUrlForAudit,
  SETUP_APPROVAL_DECLARATION_TEXT,
  SETUP_APPROVAL_DECLARATION_VERSION,
} from '../src/lib/setup/externalPlanning';

import {
  GET as setupsGET,
  POST as setupsPOST,
  PUT as setupsPUT,
  PATCH as setupsPATCH,
} from '../src/app/api/cases/[id]/setups/route';
import { POST as approveSetupPOST } from '../src/app/api/cases/[id]/setups/[setupId]/approve/route';
import { POST as rejectSetupPOST } from '../src/app/api/cases/[id]/setups/[setupId]/reject/route';
import { GET as legacyMeshGET } from '../src/app/api/cases/[id]/stages/[stageId]/mesh/route';

const RUN_TAG = `extplan-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];

function makeReq(
  url: string,
  options: {
    method?: string;
    token?: string;
    body?: any;
    rawBody?: Buffer;
    headers?: Record<string, string>;
  } = {}
): NextRequest {
  const headers = new Headers(options.headers || {});
  if (options.token) {
    headers.set('cookie', `fyalign_access_token=${options.token}`);
  }
  if (options.body !== undefined && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }
  const init: RequestInit = {
    method: options.method || 'GET',
    headers,
  };
  if (options.rawBody !== undefined) {
    init.body = new Uint8Array(options.rawBody);
  } else if (options.body !== undefined) {
    init.body = JSON.stringify(options.body);
  }
  return new NextRequest(url, init as any);
}

async function createPersona(params: {
  orgId: string;
  role: UserRole;
  email: string;
  fullName: string;
  croStatus?: string;
  cro?: string | null;
}) {
  const passwordHash = await bcrypt.hash('ExtPlan@2026', 10);
  const user = await prisma.user.create({
    data: {
      email: params.email,
      passwordHash,
      fullName: params.fullName,
      isActive: true,
      mustChangePassword: false,
      role: params.role,
      clinicId: params.orgId,
      professionalIdCro: params.cro || null,
    },
  });
  createdUserIds.push(user.id);

  const membership = await prisma.membership.create({
    data: {
      userId: user.id,
      organizationId: params.orgId,
      role: params.role,
      status: 'ACTIVE',
      croStatus: params.croStatus || 'NOT_REQUIRED',
    },
  });

  const perms = ROLE_DEFAULT_PERMISSIONS[params.role] || [];
  if (perms.length > 0) {
    await prisma.membershipPermission.createMany({
      data: perms.map((permission) => ({
        membershipId: membership.id,
        permission,
      })),
    });
  }

  const session = await prisma.session.create({
    data: {
      userId: user.id,
      membershipId: membership.id,
      ipAddress: '127.0.0.1',
      userAgent: 'ExternalPlanningHomologation',
      isValid: true,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    },
  });

  const token = await signAccessToken({
    userId: user.id,
    sessionId: session.id,
    activeMembershipId: membership.id,
    organizationId: params.orgId,
    role: params.role,
    croStatus: params.croStatus || 'NOT_REQUIRED',
    email: user.email,
    fullName: user.fullName,
    clinicId: params.orgId,
    professionalIdCro: params.cro || null,
  });

  return { user, membership, session, token };
}

async function cleanup() {
  if (createdOrgIds.length > 0) {
    const cases = await prisma.case.findMany({
      where: { clinicId: { in: createdOrgIds } },
      select: { id: true },
    });
    const caseIds = cases.map((c) => c.id);
    if (caseIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.operationalEvent.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.caseMessage.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.order.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.serviceOrder.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.setupStage.deleteMany({ where: { setup: { caseId: { in: caseIds } } } });
      await prisma.setup.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.case.deleteMany({ where: { id: { in: caseIds } } });
    }
    await prisma.patient.deleteMany({ where: { clinicId: { in: createdOrgIds } } });
    await prisma.membership.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (createdOrgIds.length > 0) {
    await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
  }
}

function collectFilesRecursively(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursively(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

async function runTests() {
  console.log('========================================================================');
  console.log('🧭 HOMOLOGAÇÃO 10/10 — FYALIGN EXTERNAL PLANNING (NEMO3D + PERSONALIZADAS)');
  console.log('========================================================================\n');

  try {
    // Setup de organizações e personas isoladas
    const labOrg = await prisma.organization.create({
      data: {
        tradeName: `Lab ExtPlan ${RUN_TAG}`,
        legalName: `Lab ExtPlan LTDA ${RUN_TAG}`,
        taxId: `99.${Date.now().toString().slice(-6)}/0001-01`,
        type: 'FYALIGN',
        status: 'ACTIVE',
      },
    });
    const clinicA = await prisma.organization.create({
      data: {
        tradeName: `Clinica A ${RUN_TAG}`,
        legalName: `Clinica A LTDA ${RUN_TAG}`,
        taxId: `98.${Date.now().toString().slice(-6)}/0001-02`,
        type: 'CLINIC',
        status: 'ACTIVE',
      },
    });
    const clinicB = await prisma.organization.create({
      data: {
        tradeName: `Clinica B ${RUN_TAG}`,
        legalName: `Clinica B LTDA ${RUN_TAG}`,
        taxId: `97.${Date.now().toString().slice(-6)}/0001-03`,
        type: 'CLINIC',
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(labOrg.id, clinicA.id, clinicB.id);

    const planner = await createPersona({
      orgId: labOrg.id,
      role: 'PLANNER_3D',
      email: `planner-${RUN_TAG}@fyalign.test`,
      fullName: 'Planejador CAD ExtPlan',
    });
    const support = await createPersona({
      orgId: labOrg.id,
      role: 'SUPPORT',
      email: `support-${RUN_TAG}@fyalign.test`,
      fullName: 'Suporte ExtPlan',
    });
    const doctorVerified = await createPersona({
      orgId: clinicA.id,
      role: 'DOCTOR',
      email: `doctor-ok-${RUN_TAG}@clinica.test`,
      fullName: 'Dra. Helena Ortodontia',
      croStatus: 'VERIFIED',
      cro: 'CRO-SP 99881',
    });
    const doctorPendingCro = await createPersona({
      orgId: clinicA.id,
      role: 'DOCTOR',
      email: `doctor-pending-${RUN_TAG}@clinica.test`,
      fullName: 'Dr. Sem CRO Verificado',
      croStatus: 'PENDING',
      cro: null,
    });
    const clinicBDoctor = await createPersona({
      orgId: clinicB.id,
      role: 'DOCTOR',
      email: `doctor-b-${RUN_TAG}@clinicab.test`,
      fullName: 'Dr. Outra Clinica',
      croStatus: 'VERIFIED',
      cro: 'CRO-RJ 77112',
    });

    const patient = await prisma.patient.create({
      data: {
        clinicId: clinicA.id,
        fullName: 'Mariana Campos Paciente Secreto',
        birthDate: new Date('1994-05-12'),
        gender: 'Feminino',
        phone: '11999990000',
        tcleSigned: true,
      },
    });

    const clinicalCase = await prisma.case.create({
      data: {
        caseCode: `FA-EXT-${Date.now().toString().slice(-5)}`,
        clinicId: clinicA.id,
        patientId: patient.id,
        doctorId: doctorVerified.user.id,
        status: 'CAD_DESIGN',
        treatedArches: 'BOTH',
      },
    });

    const initialServiceOrder = await prisma.serviceOrder.create({
      data: {
        caseId: clinicalCase.id,
        orderNumber: `OS-EXT-${Date.now().toString().slice(-6)}`,
        sequenceNumber: 1,
        type: 'INITIAL',
        title: 'Pedido Inicial — Homologação External Planning',
        status: 'IN_PLANNING',
        requestedById: doctorVerified.user.id,
      },
    });

    // ------------------------------------------------------------------------
    // CRITÉRIO 1 & 10: Publicação de Setup v1 (Nemo3D) + Sanitização de URL na Auditoria
    // ------------------------------------------------------------------------
    console.log('▶ [1/10] Validando publicação de Setup v1 (Nemo3D) com link HTTPS + auditoria sem tokens...');
    const sensitiveSecretToken = 'tok_super_secret_987654';
    const rawNemoUrl = `https://Nemo3D.com/plan/${clinicalCase.caseCode}?access_token=${sensitiveSecretToken}#view=front`;

    const pubV1Res = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        body: {
          externalPlatform: 'NEMO3D',
          externalViewerUrl: rawNemoUrl,
          upperAlignersCount: 28,
          lowerAlignersCount: 24,
          iprSchedule: [{ stage: 4, teeth: '11-21', amountMm: 0.3 }],
          attachmentSchedule: [{ stage: 1, toothFdi: '13', type: 'Vertical Retentivo' }],
          plannerComments: 'Expansão suave com IPR anterior no estágio 4.',
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(pubV1Res.status, 201, 'Publicação de Setup v1 Nemo3D deve retornar 201');
    const pubV1Data = await pubV1Res.json();
    assert.equal(pubV1Data.setup.versionNumber, 1);
    assert.equal(pubV1Data.setup.status, 'PUBLISHED');
    assert.equal(pubV1Data.setup.externalPlatform, 'NEMO3D');
    assert.equal(pubV1Data.setup.externalPlatformLabel, 'Nemo3D');
    assert.equal(pubV1Data.setup.upperAlignersCount, 28);
    assert.equal(pubV1Data.setup.lowerAlignersCount, 24);
    assert.ok(pubV1Data.setup.externalViewerUrl.startsWith('https://nemo3d.com/plan/'));
    assert.equal(pubV1Data.setup.iprSchedule.length, 1);
    assert.equal(pubV1Data.setup.attachmentSchedule.length, 1);

    // Validação do bloqueio de URLs inseguras (SSRF / não-HTTPS / IPv4 / IPv6 / IPv4-mapped / decimal / octal / hex / porta / DNS interno)
    const forbiddenUrls = [
      'http://nemo3d.com/plan/1',
      'javascript:alert(1)',
      'https://localhost/internal',
      'https://127.0.0.1/secret',
      'https://10.0.0.5/internal',
      'https://172.16.0.10/internal',
      'https://192.168.1.10/admin',
      'https://100.64.0.1/cgnat',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/loopback',
      'https://[::ffff:127.0.0.1]/mapped',
      'https://2130706433/decimal-ip',
      'https://0x7f000001/hex-ip',
      'https://0177.0.0.1/octal-ip',
      'https://127.0.0.1.nip.io/rebind',
      'https://intranet.internal/plan/1',
      'https://nemo3d.com:8443/plan/1',
      'https://user:pass@nemo3d.com/plan/1',
    ];
    for (const badUrl of forbiddenUrls) {
      assert.equal(
        validateAndNormalizeExternalViewerUrl(badUrl).valid,
        false,
        `URL insegura deveria ser bloqueada: ${badUrl}`
      );
    }
    assert.equal(
      sanitizeUrlForAudit(rawNemoUrl),
      `https://nemo3d.com/plan/${clinicalCase.caseCode}`
    );

    const badHttpRes = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        body: {
          externalPlatform: 'NEMO3D',
          externalViewerUrl: 'http://nemo3d.com/plan/inseguro',
          upperAlignersCount: 10,
          lowerAlignersCount: 10,
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(badHttpRes.status, 400, 'URL HTTP (sem TLS) deve ser rejeitada com 400');

    const badOtherRes = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        body: {
          externalPlatform: 'OTHER',
          externalPlatformName: '',
          externalViewerUrl: 'https://viewer.customalign.com/case/1',
          upperAlignersCount: 10,
          lowerAlignersCount: 10,
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(badOtherRes.status, 400, 'OTHER sem externalPlatformName deve ser rejeitado com 400');

    // Conferir trilha de auditoria: NUNCA grava query string / token sensível!
    const publishAudit = await prisma.auditLog.findFirst({
      where: { caseId: clinicalCase.id, action: 'SETUP_PUBLISHED_EXTERNAL' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(publishAudit, 'AuditLog SETUP_PUBLISHED_EXTERNAL deve existir');
    assert.ok(
      !String(publishAudit.payloadDiff).includes(sensitiveSecretToken),
      'AuditLog NUNCA pode gravar query tokens sensíveis do link externo!'
    );
    assert.ok(
      String(publishAudit.payloadDiff).includes(`https://nemo3d.com/plan/${clinicalCase.caseCode}`),
      'AuditLog deve gravar apenas origin + pathname sanitizados'
    );

    // Conferir atualização da ServiceOrder.setupSentAt
    const updatedSO = await prisma.serviceOrder.findUnique({ where: { id: initialServiceOrder.id } });
    assert.ok(updatedSO?.setupSentAt, 'ServiceOrder.setupSentAt deve ser preenchida ao publicar setup');
    console.log('  ✓ Critério 1 (link HTTPS único) e sanitização de auditoria aprovados!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 9: Nenhuma rota antiga permite publicar STL ou baixar mesh legado
    // ------------------------------------------------------------------------
    console.log('▶ [9/10] Validando bloqueio de upload STL (415/400) e descontinuação de /mesh (410)...');
    const multipartStlRes = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        headers: { 'content-type': 'multipart/form-data; boundary=----FyAlignBoundary' },
        rawBody: Buffer.from('------FyAlignBoundary--\r\n'),
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(multipartStlRes.status, 415, 'multipart/form-data STL deve retornar 415');
    assert.equal((await multipartStlRes.json()).code, 'STL_SETUP_UPLOAD_DISCONTINUED');

    const legacyStagesJsonRes = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        body: {
          externalPlatform: 'NEMO3D',
          externalViewerUrl: 'https://nemo3d.com/plan/ok',
          upperAlignersCount: 10,
          lowerAlignersCount: 10,
          stages: [{ stageIndex: 0, upperMeshStorageKey: 'fake.stl' }],
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(legacyStagesJsonRes.status, 400, 'Payload com stages[] STL legado deve retornar 400');
    assert.equal((await legacyStagesJsonRes.json()).code, 'STL_SETUP_UPLOAD_DISCONTINUED');

    const legacyMeshRes = await legacyMeshGET(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/stages/legacy-stage-id/mesh?arch=upper`, {
        token: doctorVerified.token,
      }),
      { params: { id: clinicalCase.id, stageId: 'legacy-stage-id' } }
    );
    assert.equal(legacyMeshRes.status, 410, 'Rota antiga /mesh deve retornar 410 Gone');
    assert.equal((await legacyMeshRes.json()).code, 'LEGACY_VIEWER_DISCONTINUED');
    const meshCache = legacyMeshRes.headers.get('Cache-Control') || '';
    assert.ok(meshCache.includes('private') && meshCache.includes('no-store'));
    console.log('  ✓ Critério 9 aprovado (nenhuma rota aceita STL no fluxo de Setup)!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 4: Imutabilidade — Links publicados NÃO podem ser alterados silenciosamente
    // ------------------------------------------------------------------------
    console.log('▶ [4/10] Validando imutabilidade de versões publicadas (PUT/PATCH -> 405)...');
    const putRes = await setupsPUT();
    assert.equal(putRes.status, 405);
    assert.equal((await putRes.json()).code, 'SETUP_IMMUTABLE_VERSIONING');

    const patchRes = await setupsPATCH();
    assert.equal(patchRes.status, 405);
    assert.equal((await patchRes.json()).code, 'SETUP_IMMUTABLE_VERSIONING');
    console.log('  ✓ Critério 4 aprovado (PUT/PATCH bloqueados; alteração exige nova versão)!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 6: Rejeição de Setup v1 gera solicitação de ajustes + histórico + bloqueio de aprovação
    // ------------------------------------------------------------------------
    console.log('▶ [6/10] Validando rejeição de Setup v1, mensagem no chat e evento operacional...');
    const rejectRes = await rejectSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV1Data.setup.id}/reject`, {
        method: 'POST',
        token: doctorVerified.token,
        body: {
          rejectionReason: 'Necessário reduzir torque vestibular no elemento 11 e ajustar IPR entre 11 e 21.',
          requestedAdjustments: 'Diminuir expansão de 0.3mm para 0.2mm no estágio 4.',
        },
      }),
      { params: { id: clinicalCase.id, setupId: pubV1Data.setup.id } }
    );
    assert.equal(rejectRes.status, 200, 'Rejeição pelo dentista deve retornar 200');
    const rejectData = await rejectRes.json();
    assert.equal(rejectData.setup.status, 'REJECTED');

    const caseAfterReject = await prisma.case.findUnique({ where: { id: clinicalCase.id } });
    assert.equal(caseAfterReject?.status, 'CAD_DESIGN', 'Caso deve retornar para CAD_DESIGN após rejeição');

    const chatMessages = await prisma.caseMessage.findMany({ where: { caseId: clinicalCase.id } });
    assert.ok(chatMessages.length >= 1 && chatMessages[0].content.includes('SOLICITAÇÃO DE AJUSTE NO SETUP V1'));

    const rejectOpEvent = await prisma.operationalEvent.findFirst({
      where: { caseId: clinicalCase.id, eventType: 'SETUP_REJECTED' },
    });
    assert.ok(rejectOpEvent, 'Evento operacional SETUP_REJECTED deve ser registrado');

    // Tentar aprovar Setup v1 já rejeitado deve falhar (400 SETUP_NOT_APPROVABLE)
    const approveRejectedRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV1Data.setup.id}/approve`, {
        method: 'POST',
        token: doctorVerified.token,
        body: { professionalAcceptance: true },
      }),
      { params: { id: clinicalCase.id, setupId: pubV1Data.setup.id } }
    );
    assert.equal(approveRejectedRes.status, 400, 'Setup REJECTED não pode ser aprovado');
    assert.equal((await approveRejectedRes.json()).code, 'SETUP_NOT_APPROVABLE');
    console.log('  ✓ Critério 6 aprovado (rejeição, chat, timeline e trava de status)!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 2 & 3: Publicação de Setup v2 com Plataforma Personalizada (OTHER) + Histórico
    // ------------------------------------------------------------------------
    console.log('▶ [2/10 & 3/10] Validando plataforma personalizada (OTHER) e consulta de histórico completo...');
    const pubV2Res = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: planner.token,
        body: {
          externalPlatform: 'OTHER',
          externalPlatformName: 'ArchForm Cloud 3D',
          externalViewerUrl: 'https://cloud.archform.example/cases/v2-review?share=secret_v2',
          upperAlignersCount: 22,
          lowerAlignersCount: 20,
          iprSchedule: [{ stage: 4, teeth: '11-21', amountMm: 0.2 }],
          attachmentSchedule: [{ stage: 1, toothFdi: '13', type: 'Otimizado de Rotação' }],
          plannerComments: 'Ajuste biomecânico aplicado conforme solicitação do ortodontista.',
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(pubV2Res.status, 201, 'Publicação de Setup v2 (OTHER) deve retornar 201');
    const pubV2Data = await pubV2Res.json();
    assert.equal(pubV2Data.setup.versionNumber, 2);
    assert.equal(pubV2Data.setup.externalPlatform, 'OTHER');
    assert.equal(pubV2Data.setup.externalPlatformName, 'ArchForm Cloud 3D');
    assert.equal(pubV2Data.setup.externalPlatformLabel, 'ArchForm Cloud 3D');

    // Consulta GET retorna v2 e v1 preservadas + Cache-Control privado
    const doctorListRes = await setupsGET(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, { token: doctorVerified.token }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(doctorListRes.status, 200);
    const listCache = doctorListRes.headers.get('Cache-Control') || '';
    assert.ok(listCache.includes('private') && listCache.includes('no-store'));
    const doctorListData = await doctorListRes.json();
    assert.equal(doctorListData.setups.length, 2, 'Ambas as versões (v2 e v1) devem permanecer consultáveis');
    assert.equal(doctorListData.setups[0].versionNumber, 2);
    assert.equal(doctorListData.setups[0].externalPlatformLabel, 'ArchForm Cloud 3D');
    assert.equal(doctorListData.setups[1].versionNumber, 1);
    assert.equal(doctorListData.setups[1].status, 'REJECTED');
    assert.equal(doctorListData.setups[1].externalPlatformLabel, 'Nemo3D');
    assert.equal(doctorListData.patient.fullName, 'Mariana Campos Paciente Secreto');
    console.log('  ✓ Critérios 2 e 3 aprovados (Nemo3D + OTHER + histórico integral preservado)!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 10 (RBAC + LGPD + Cross-Tenant IDOR)
    // ------------------------------------------------------------------------
    console.log('▶ [10/10] Validando RBAC, isolamento entre clínicas (IDOR) e minimização LGPD...');
    // PLANNER_3D não tem PATIENT_READ -> deve receber piiMinimized: true e fullName: null
    const plannerListRes = await setupsGET(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, { token: planner.token }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(plannerListRes.status, 200);
    const plannerListData = await plannerListRes.json();
    assert.equal(plannerListData.patient.piiMinimized, true);
    assert.equal(plannerListData.patient.fullName, null, 'LGPD: PLANNER_3D não deve receber fullName do paciente');

    // SUPPORT não possui SETUP_PUBLISH nem SETUP_CREATE -> 403
    const supportPubRes = await setupsPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, {
        method: 'POST',
        token: support.token,
        body: {
          externalPlatform: 'NEMO3D',
          externalViewerUrl: 'https://nemo3d.com/plan/unauthorized',
          upperAlignersCount: 10,
          lowerAlignersCount: 10,
        },
      }),
      { params: { id: clinicalCase.id } }
    );
    assert.equal(supportPubRes.status, 403, 'SUPPORT sem permissão não pode publicar setup');

    // Dentista da Clínica B não pode consultar nem aprovar caso da Clínica A (IDOR -> 404/403)
    const idorGetRes = await setupsGET(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups`, { token: clinicBDoctor.token }),
      { params: { id: clinicalCase.id } }
    );
    assert.ok(idorGetRes.status === 404 || idorGetRes.status === 403, 'Cross-tenant GET deve ser bloqueado');

    const idorApproveRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV2Data.setup.id}/approve`, {
        method: 'POST',
        token: clinicBDoctor.token,
        body: { professionalAcceptance: true },
      }),
      { params: { id: clinicalCase.id, setupId: pubV2Data.setup.id } }
    );
    assert.ok(
      idorApproveRes.status === 404 || idorApproveRes.status === 403,
      'Cross-tenant APPROVE deve ser bloqueado'
    );
    console.log('  ✓ Critério 10 aprovado (RBAC, LGPD e bloqueio cross-tenant)!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 5 & 7: Aprovação exige CRO verificado e gera Ordem de Produção (OP)
    // ------------------------------------------------------------------------
    console.log('▶ [5/10 & 7/10] Validando bloqueio sem CRO verificado e geração de OP na aprovação...');
    const noCroApproveRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV2Data.setup.id}/approve`, {
        method: 'POST',
        token: doctorPendingCro.token,
        body: { professionalAcceptance: true },
      }),
      { params: { id: clinicalCase.id, setupId: pubV2Data.setup.id } }
    );
    assert.equal(noCroApproveRes.status, 403, 'Dentista sem CRO VERIFIED deve ser bloqueado com 403');
    assert.equal((await noCroApproveRes.json()).code, 'CRO_NOT_VERIFIED');

    // Aprovação com versão/ID divergente DEVE ser bloqueada (409 SETUP_VERSION_MISMATCH) — impede reaproveitamento
    const wrongSetupIdApproveRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV2Data.setup.id}/approve`, {
        method: 'POST',
        token: doctorVerified.token,
        body: {
          professionalAcceptance: true,
          acceptedSetupId: pubV1Data.setup.id,
          acceptedVersionNumber: 1,
          declarationVersion: SETUP_APPROVAL_DECLARATION_VERSION,
          declarationText: SETUP_APPROVAL_DECLARATION_TEXT,
        },
      }),
      { params: { id: clinicalCase.id, setupId: pubV2Data.setup.id } }
    );
    assert.equal(wrongSetupIdApproveRes.status, 409, 'Confirmação de outra versão deve retornar 409');
    assert.equal((await wrongSetupIdApproveRes.json()).code, 'SETUP_VERSION_MISMATCH');

    const adulteratedDeclRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV2Data.setup.id}/approve`, {
        method: 'POST',
        token: doctorVerified.token,
        body: {
          professionalAcceptance: true,
          acceptedSetupId: pubV2Data.setup.id,
          acceptedVersionNumber: 2,
          declarationText: 'Declaração adulterada fora do texto oficial RN-02.',
        },
      }),
      { params: { id: clinicalCase.id, setupId: pubV2Data.setup.id } }
    );
    assert.equal(adulteratedDeclRes.status, 400, 'Declaração adulterada deve retornar 400');
    assert.equal((await adulteratedDeclRes.json()).code, 'DECLARATION_MISMATCH');

    // Aprovação pelo ortodontista com CRO verificado + declaração vinculada à versão exata
    const approveOkRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${clinicalCase.id}/setups/${pubV2Data.setup.id}/approve`, {
        method: 'POST',
        token: doctorVerified.token,
        body: {
          professionalAcceptance: true,
          acceptedSetupId: pubV2Data.setup.id,
          acceptedVersionNumber: 2,
          declarationVersion: SETUP_APPROVAL_DECLARATION_VERSION,
          declarationText: SETUP_APPROVAL_DECLARATION_TEXT,
          clinicalNotes: 'Planejamento revisado externamente no ArchForm Cloud 3D e aprovado.',
        },
      }),
      { params: { id: clinicalCase.id, setupId: pubV2Data.setup.id } }
    );
    assert.equal(approveOkRes.status, 200, 'Dentista com CRO VERIFIED deve aprovar Setup v2 com sucesso');
    const approveOkData = await approveOkRes.json();
    assert.equal(approveOkData.setup.status, 'APPROVED');
    assert.equal(approveOkData.cro, 'CRO-SP 99881');
    assert.equal(approveOkData.declarationVersion, SETUP_APPROVAL_DECLARATION_VERSION);
    assert.ok(approveOkData.declarationHashSha256?.length === 64);
    assert.ok(approveOkData.order?.orderCode?.startsWith('OP-'), 'Ordem de Produção (OP) deve ser gerada');
    assert.equal(approveOkData.order.planType, 'MODERATE', '22 alinhadores deve mapear para MODERATE');

    const approveAudit = await prisma.auditLog.findFirst({
      where: { caseId: clinicalCase.id, action: 'SETUP_APPROVED' },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(approveAudit, 'AuditLog SETUP_APPROVED deve existir');
    assert.ok(
      !String(approveAudit.payloadDiff).includes('secret_v2'),
      'AuditLog de aprovação também nunca deve conter query string/tokens da URL'
    );
    const approveAuditPayload = JSON.parse(approveAudit.payloadDiff || '{}');
    assert.equal(approveAuditPayload.setupId, pubV2Data.setup.id);
    assert.equal(approveAuditPayload.versionNumber, 2);
    assert.equal(approveAuditPayload.approvedByUserId, doctorVerified.user.id);
    assert.equal(approveAuditPayload.approvedByCro, 'CRO-SP 99881');
    assert.equal(approveAuditPayload.declarationVersion, SETUP_APPROVAL_DECLARATION_VERSION);
    assert.equal(approveAuditPayload.declarationText, SETUP_APPROVAL_DECLARATION_TEXT);
    assert.ok(approveAuditPayload.declarationHashSha256?.length === 64);
    assert.equal(approveAuditPayload.orderCode, approveOkData.order.orderCode);
    assert.ok(approveAuditPayload.acceptedAt, 'Timestamp de aceitação deve constar no AuditLog');
    console.log('  ✓ Critérios 5 e 7 aprovados (CRO verificado, vínculo de versão auditável e OP)!');

    // ------------------------------------------------------------------------
    // EXTRA PRÉ-DEPLOY: Concorrência (@@unique + transação), Imutabilidade estática e Compatibilidade Legada
    // ------------------------------------------------------------------------
    console.log('▶ [PRÉ-DEPLOY] Validando concorrência de versões, unicidade no banco e Setups legados...');
    const concurrentCase = await prisma.case.create({
      data: {
        caseCode: `FA-CONC-${Date.now().toString().slice(-5)}`,
        clinicId: clinicA.id,
        patientId: patient.id,
        doctorId: doctorVerified.user.id,
        status: 'CAD_DESIGN',
        treatedArches: 'BOTH',
      },
    });

    // 1. Duas publicações simultâneas NÃO podem gerar versionNumber duplicado
    const [concResA, concResB] = await Promise.all([
      setupsPOST(
        makeReq(`http://localhost/api/cases/${concurrentCase.id}/setups`, {
          method: 'POST',
          token: planner.token,
          body: {
            externalPlatform: 'NEMO3D',
            externalViewerUrl: 'https://nemo3d.com/plan/conc-a',
            upperAlignersCount: 15,
            lowerAlignersCount: 15,
          },
        }),
        { params: { id: concurrentCase.id } }
      ),
      setupsPOST(
        makeReq(`http://localhost/api/cases/${concurrentCase.id}/setups`, {
          method: 'POST',
          token: planner.token,
          body: {
            externalPlatform: 'NEMO3D',
            externalViewerUrl: 'https://nemo3d.com/plan/conc-b',
            upperAlignersCount: 16,
            lowerAlignersCount: 16,
          },
        }),
        { params: { id: concurrentCase.id } }
      ),
    ]);
    assert.equal(concResA.status, 201);
    assert.equal(concResB.status, 201);
    const concA = await concResA.json();
    const concB = await concResB.json();
    const versions = [concA.setup.versionNumber, concB.setup.versionNumber].sort((a, b) => a - b);
    assert.deepEqual(versions, [1, 2], 'Publicações concorrentes devem gerar versões sequenciais [1, 2]');

    // 2. Restrição @@unique([caseId, versionNumber]) no banco rejeita duplicata direta
    let uniqueViolationCaught = false;
    try {
      await prisma.setup.create({
        data: {
          caseId: concurrentCase.id,
          versionNumber: 1,
          status: 'PUBLISHED',
          upperAlignersCount: 10,
          lowerAlignersCount: 10,
        },
      });
    } catch (e: any) {
      uniqueViolationCaught = e?.code === 'P2002' || String(e?.message || '').includes('UNIQUE');
    }
    assert.equal(uniqueViolationCaught, true, 'Banco deve impor @@unique([caseId, versionNumber])');

    // 3. Compatibilidade com Setup legado (sem externalPlatform / externalViewerUrl)
    await prisma.setup.create({
      data: {
        caseId: concurrentCase.id,
        versionNumber: 3,
        status: 'APPROVED',
        upperAlignersCount: 12,
        lowerAlignersCount: 12,
        externalPlatform: null,
        externalViewerUrl: null,
      },
    });
    const legacyReadRes = await setupsGET(
      makeReq(`http://localhost/api/cases/${concurrentCase.id}/setups`, { token: doctorVerified.token }),
      { params: { id: concurrentCase.id } }
    );
    assert.equal(legacyReadRes.status, 200);
    const legacyReadData = await legacyReadRes.json();
    assert.equal(legacyReadData.setups.length, 3, 'Setups antigos sem link externo devem continuar consultáveis');
    console.log('  ✓ Concorrência, restrição única no banco e compatibilidade com Setups legados aprovados!');

    // ------------------------------------------------------------------------
    // CRITÉRIO 8: Zero dependência de Three.js / viewer interno nas telas e package.json
    // ------------------------------------------------------------------------
    console.log('▶ [8/10] Validando ausência total do viewer 3D e de Three.js no projeto...');
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    assert.equal(pkg.dependencies?.three, undefined, 'package.json não deve depender de three');
    assert.equal(pkg.devDependencies?.['@types/three'], undefined, 'package.json não deve depender de @types/three');

    assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/viewer3d')), false);
    assert.equal(fs.existsSync(path.join(process.cwd(), 'src/lib/three')), false);
    assert.equal(fs.existsSync(path.join(process.cwd(), 'src/components/setup/StageUploadModal.tsx')), false);

    const srcFiles = collectFilesRecursively(path.join(process.cwd(), 'src'), ['.ts', '.tsx']);
    const forbiddenImports = ['DentalViewer3D', 'STLModalViewer', 'StageUploadModal', "from 'three'", 'from "three"'];
    const allowedSetupMutators = new Set([
      path.normalize('src/app/api/cases/[id]/setups/[setupId]/approve/route.ts'),
      path.normalize('src/app/api/cases/[id]/setups/[setupId]/reject/route.ts'),
    ]);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const rel = path.normalize(path.relative(process.cwd(), file));
      for (const token of forbiddenImports) {
        assert.ok(
          !content.includes(token),
          `Referência proibida "${token}" encontrada em ${rel}`
        );
      }
      // Imutabilidade no banco: nenhum outro arquivo pode chamar setup.update/updateMany/upsert
      if (!allowedSetupMutators.has(rel)) {
        assert.ok(
          !/\b(prisma|tx)\.setup\.(update|updateMany|upsert)\b/.test(content),
          `Mutação inesperada de Setup encontrada fora de approve/reject em ${rel}`
        );
      }
    }
    console.log('  ✓ Critério 8 aprovado (zero Three.js e imutabilidade de Setup verificada em todo src/)!');

    console.log('\n========================================================================');
    console.log('✅ HOMOLOGAÇÃO CONCLUÍDA: 10/10 CRITÉRIOS DE FYALIGN EXTERNAL PLANNING APROVADOS!');
    console.log('========================================================================');
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n❌ FALHA NA HOMOLOGAÇÃO EXTERNAL PLANNING:', err);
  process.exit(1);
});
