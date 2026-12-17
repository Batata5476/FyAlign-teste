/**
 * Suíte de Testes de Aceitação — Auditoria de Segurança, LGPD e Hardening de Produção (FyAlign 2.0)
 *
 * Totalmente independente de seeds fixos: cria fixtures descartáveis isoladas,
 * exercita os route handlers reais do Next.js App Router e limpa tudo ao final.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { NextRequest } from 'next/server';
import { prisma } from '../src/lib/prisma';
import { signAccessToken } from '../src/lib/auth/jwt';
import { getCurrentUser } from '../src/lib/auth/session';
import { ROLE_DEFAULT_PERMISSIONS, UserRole } from '../src/lib/auth/rbac';
import { clearAllRateLimits } from '../src/lib/security/rateLimiter';
import { resolveLocalStorageFilePath, generateUploadUrl } from '../src/lib/storage/s3';

import { POST as loginPOST } from '../src/app/api/auth/login/route';
import { POST as uploadUrlPOST } from '../src/app/api/cases/[id]/upload-url/route';
import { PUT as storageUploadPUT } from '../src/app/api/storage/upload/route';
import {
  POST as confirmFilePOST,
  DELETE as confirmFileDELETE,
} from '../src/app/api/cases/[id]/files/[fileId]/confirm/route';
import { GET as downloadFileGET } from '../src/app/api/cases/[id]/files/[fileId]/route';
import { GET as meshGET } from '../src/app/api/cases/[id]/stages/[stageId]/mesh/route';
import { GET as casesGET, POST as casesPOST } from '../src/app/api/cases/route';
import { GET as caseByIdGET } from '../src/app/api/cases/[id]/route';
import { GET as prescriptionGET } from '../src/app/api/cases/[id]/prescription/route';
import { GET as setupsGET } from '../src/app/api/cases/[id]/setups/route';
import { PUT as updatePermissionsPUT } from '../src/app/api/team/members/[id]/permissions/route';
import { POST as qcPOST } from '../src/app/api/cases/[id]/qc/route';
import { POST as dispatchPOST } from '../src/app/api/cases/[id]/dispatch/route';
import { POST as patientsPOST } from '../src/app/api/patients/route';
import { POST as submitCasePOST } from '../src/app/api/cases/[id]/submit/route';
import { POST as approveSetupPOST } from '../src/app/api/cases/[id]/setups/[setupId]/approve/route';

const RUN_TAG = `audit-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
const createdOrgIds: string[] = [];
const createdUserIds: string[] = [];
const createdLocalFiles: string[] = [];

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
  if (options.body !== undefined) {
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
  mustChangePassword?: boolean;
  twoFactorEnabled?: boolean;
  croStatus?: string;
}) {
  const passwordHash = await bcrypt.hash('AuditPass@2026', 10);
  const user = await prisma.user.create({
    data: {
      email: params.email,
      passwordHash,
      fullName: params.fullName,
      isActive: true,
      mustChangePassword: Boolean(params.mustChangePassword),
      twoFactorEnabled: Boolean(params.twoFactorEnabled),
      role: params.role,
      clinicId: params.orgId,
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
      userAgent: 'AuditTestSuite',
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
    professionalIdCro: null,
  });

  return { user, membership, session, token };
}

async function cleanup() {
  clearAllRateLimits();
  for (const fp of createdLocalFiles) {
    try {
      if (fs.existsSync(fp)) fs.unlinkSync(fp);
    } catch {
      // noop
    }
  }
  if (createdUserIds.length > 0) {
    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { userId: { in: createdUserIds } },
          { ipAddress: { startsWith: '198.51.100.' } },
        ],
      },
    });
    await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
  }
  if (createdOrgIds.length > 0) {
    const cases = await prisma.case.findMany({
      where: { clinicId: { in: createdOrgIds } },
      select: { id: true },
    });
    const caseIds = cases.map((c) => c.id);
    if (caseIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.setupStage.deleteMany({ where: { setup: { caseId: { in: caseIds } } } });
      await prisma.setup.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.caseFile.deleteMany({ where: { caseId: { in: caseIds } } });
      await prisma.case.deleteMany({ where: { id: { in: caseIds } } });
    }
    await prisma.patient.deleteMany({ where: { clinicId: { in: createdOrgIds } } });
    await prisma.membership.deleteMany({ where: { organizationId: { in: createdOrgIds } } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  if (createdOrgIds.length > 0) {
    await prisma.organization.deleteMany({ where: { id: { in: createdOrgIds } } });
  }
}

async function runTests() {
  console.log('========================================================================');
  console.log('🔒 SUÍTE DE ACEITAÇÃO — AUDITORIA DE SEGURANÇA & HARDENING FYALIGN 2.0');
  console.log('========================================================================\n');

  try {
    // ------------------------------------------------------------------------
    // TESTE 1 (P0): Build não destrutivo, sem --accept-data-loss e schema dinâmico
    // ------------------------------------------------------------------------
    console.log('▶ 1. Validando P0 (build seguro, schema PostgreSQL/SQLite, ensure-admin idempotente)...');
    const pkg = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'package.json'), 'utf8'));
    assert.ok(!pkg.scripts.build.includes('prisma/seed.ts'), 'Build não pode executar prisma/seed.ts destrutivo');
    assert.ok(!pkg.scripts.build.includes('--accept-data-loss'), 'Build não pode usar --accept-data-loss');
    assert.ok(pkg.scripts.build.includes('scripts/prisma-build.mjs'), 'Build deve usar scripts/prisma-build.mjs');

    const ensureAdminSource = fs.readFileSync(path.join(process.cwd(), 'prisma/ensure-admin.ts'), 'utf8');
    assert.ok(!/\.deleteMany\s*\(/.test(ensureAdminSource), 'ensure-admin.ts não pode invocar .deleteMany()');

    const seedSource = fs.readFileSync(path.join(process.cwd(), 'prisma/seed.ts'), 'utf8');
    assert.ok(seedSource.includes('ALLOW_DESTRUCTIVE_SEED'), 'seed.ts deve ter trava de produção');
    console.log('  ✓ P0 aprovado!');

    // Setup de organizações e personas descartáveis
    const labOrg = await prisma.organization.create({
      data: {
        type: 'FYALIGN',
        tradeName: `Lab Teste ${RUN_TAG}`,
        legalName: `Lab Teste ${RUN_TAG} S/A`,
        taxId: `99.${RUN_TAG.slice(-11)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(labOrg.id);

    const clinicOrg = await prisma.organization.create({
      data: {
        type: 'CLINIC',
        tradeName: `Clínica Teste ${RUN_TAG}`,
        legalName: `Clínica Teste ${RUN_TAG} Ltda`,
        taxId: `88.${RUN_TAG.slice(-11)}`,
        status: 'ACTIVE',
      },
    });
    createdOrgIds.push(clinicOrg.id);

    const doctor = await createPersona({
      orgId: clinicOrg.id,
      role: 'DOCTOR',
      email: `doc-${RUN_TAG}@test.local`,
      fullName: 'Dra. Helena Auditoria',
      croStatus: 'VERIFIED',
    });

    const clinicAdmin = await createPersona({
      orgId: clinicOrg.id,
      role: 'CLINIC_ADMIN',
      email: `cadmin-${RUN_TAG}@test.local`,
      fullName: 'Gestor Clínica Auditoria',
    });

    const assistant = await createPersona({
      orgId: clinicOrg.id,
      role: 'CLINIC_ASSISTANT',
      email: `assist-${RUN_TAG}@test.local`,
      fullName: 'Assistente Clínica Auditoria',
    });

    const tempPwdUser = await createPersona({
      orgId: clinicOrg.id,
      role: 'DOCTOR',
      email: `temp-${RUN_TAG}@test.local`,
      fullName: 'Usuário Senha Temporária',
      mustChangePassword: true,
      croStatus: 'VERIFIED',
    });

    const twoFaUser = await createPersona({
      orgId: clinicOrg.id,
      role: 'DOCTOR',
      email: `2fa-${RUN_TAG}@test.local`,
      fullName: 'Usuário 2FA Ativo',
      twoFactorEnabled: true,
      croStatus: 'VERIFIED',
    });

    const planner = await createPersona({
      orgId: labOrg.id,
      role: 'PLANNER_3D',
      email: `planner-${RUN_TAG}@test.local`,
      fullName: 'Planejador 3D Auditoria',
    });

    const support = await createPersona({
      orgId: labOrg.id,
      role: 'SUPPORT',
      email: `support-${RUN_TAG}@test.local`,
      fullName: 'Suporte Comercial Auditoria',
    });

    // ------------------------------------------------------------------------
    // TESTE 2 (P1): Sessão inexistente no banco DEVE ser rejeitada
    // ------------------------------------------------------------------------
    console.log('▶ 2. Validando P1 (sessão inexistente / revogada / expirada rejeitada)...');
    const validCtx = await getCurrentUser(makeReq('http://localhost/api/auth/me', { token: doctor.token }));
    assert.ok(validCtx && validCtx.userId === doctor.user.id, 'Sessão válida deveria ser aceita');

    const ghostToken = await signAccessToken({
      userId: doctor.user.id,
      sessionId: crypto.randomUUID(), // não existe na tabela Session!
      activeMembershipId: doctor.membership.id,
      organizationId: clinicOrg.id,
      role: 'DOCTOR',
      croStatus: 'VERIFIED',
      email: doctor.user.email,
      fullName: doctor.user.fullName,
      clinicId: clinicOrg.id,
      professionalIdCro: null,
    });
    const ghostCtx = await getCurrentUser(makeReq('http://localhost/api/auth/me', { token: ghostToken }));
    assert.equal(ghostCtx, null, 'Token com sessionId inexistente no banco DEVE ser rejeitado');

    // Revogar sessão existente e confirmar rejeição imediata
    await prisma.session.update({ where: { id: assistant.session.id }, data: { isValid: false } });
    const revokedCtx = await getCurrentUser(makeReq('http://localhost/api/auth/me', { token: assistant.token }));
    assert.equal(revokedCtx, null, 'Sessão revogada DEVE ser rejeitada');
    // Reabilita sessão do assistant para os próximos testes
    await prisma.session.update({ where: { id: assistant.session.id }, data: { isValid: true } });
    console.log('  ✓ Validação estrita de sessão aprovada!');

    // ------------------------------------------------------------------------
    // TESTE 3 (P1): Login sem vazar accessToken, TTL 7d, 2FA guard e Rate Limiting (429)
    // ------------------------------------------------------------------------
    console.log('▶ 3. Validando P1 (login cookie-only, TTL 7d, guarda 2FA e rate limiting)...');
    const loginOkRes = await loginPOST(
      makeReq('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.10' },
        body: { email: doctor.user.email, password: 'AuditPass@2026' },
      })
    );
    assert.equal(loginOkRes.status, 200);
    const loginOkJson = await loginOkRes.json();
    assert.equal(loginOkJson.accessToken, undefined, 'Login NÃO deve expor accessToken no JSON');
    const setCookieHeader = loginOkRes.headers.get('set-cookie') || '';
    assert.ok(setCookieHeader.includes('fyalign_access_token='), 'Deve setar cookie HTTP-only de acesso');

    const latestDoctorSession = await prisma.session.findFirst({
      where: { userId: doctor.user.id },
      orderBy: { createdAt: 'desc' },
    });
    assert.ok(latestDoctorSession, 'Sessão deve ter sido criada');
    const ttlHours = (latestDoctorSession.expiresAt.getTime() - latestDoctorSession.createdAt.getTime()) / (1000 * 3600);
    assert.ok(ttlHours >= 160, `TTL da sessão deve ser ~7 dias (168h), veio ${ttlHours.toFixed(1)}h`);

    // 2FA guard
    const twoFaRes = await loginPOST(
      makeReq('http://localhost/api/auth/login', {
        method: 'POST',
        headers: { 'x-forwarded-for': '198.51.100.11' },
        body: { email: twoFaUser.user.email, password: 'AuditPass@2026' },
      })
    );
    assert.equal(twoFaRes.status, 403);
    assert.equal((await twoFaRes.json()).code, 'TWO_FACTOR_REQUIRED');

    // Rate Limiting efetivo no endpoint /api/auth/login
    const bruteEmail = `brute-${RUN_TAG}@test.local`;
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const res = await loginPOST(
        makeReq('http://localhost/api/auth/login', {
          method: 'POST',
          headers: { 'x-forwarded-for': '198.51.100.99' },
          body: { email: bruteEmail, password: 'WrongPassword!' },
        })
      );
      if (res.status === 429) {
        assert.ok(res.headers.get('Retry-After'), '429 deve devolver cabeçalho Retry-After');
        got429 = true;
        break;
      }
    }
    assert.ok(got429, 'Endpoint /api/auth/login DEVE bloquear força bruta com HTTP 429');
    console.log('  ✓ Login seguro, TTL 7d, 2FA e Rate Limiting 429 aprovados!');

    // ------------------------------------------------------------------------
    // TESTE 4 (P1 + Etapa 2): Criação de paciente/caso + Upload Integrity + RBAC Confirm/Delete + Cache Privado
    // ------------------------------------------------------------------------
    console.log('▶ 4. Validando P1 (RBAC em confirm/delete, integridade de arquivo, limite maxBytes e Cache privado)...');
    const patient = await prisma.patient.create({
      data: {
        clinicId: clinicOrg.id,
        fullName: 'Maria Confidencial LGPD',
        birthDate: new Date('1992-05-15'),
        gender: 'Feminino',
        phone: '(11) 99999-8888',
        email: 'maria.lgpd@test.local',
        tcleSigned: true,
      },
    });

    const createCaseRes = await casesPOST(
      makeReq('http://localhost/api/cases', {
        method: 'POST',
        token: doctor.token,
        body: { patientId: patient.id, treatedArches: 'BOTH', chiefComplaint: 'Apinhamento teste' },
      })
    );
    assert.equal(createCaseRes.status, 201);
    const createdCase = (await createCaseRes.json()).case;

    // 4.1 Solicita URL assinada para slot 1 (foto JPG, max 15 MB)
    const uploadUrlRes = await uploadUrlPOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/upload-url`, {
        method: 'POST',
        token: doctor.token,
        body: {
          slotNumber: 1,
          fileName: 'frontal.jpg',
          mimeType: 'image/jpeg',
          fileSizeBytes: 1024,
        },
      }),
      { params: { id: createdCase.id } }
    );
    assert.equal(uploadUrlRes.status, 200);
    const { fileId, storageKey, uploadUrl } = await uploadUrlRes.json();
    createdLocalFiles.push(resolveLocalStorageFilePath(storageKey));

    // 4.2 Tentar confirmar SEM enviar arquivo físico -> deve retornar 400 FILE_NOT_FOUND_IN_STORAGE
    const fakeConfirmRes = await confirmFilePOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'POST',
        token: doctor.token,
        body: { sha256: 'fakehash' },
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(fakeConfirmRes.status, 400);
    assert.equal((await fakeConfirmRes.json()).code, 'FILE_NOT_FOUND_IN_STORAGE');

    // 4.3 SUPPORT sem FILE_UPLOAD -> 403
    const supportConfirmRes = await confirmFilePOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'POST',
        token: support.token,
        body: {},
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(supportConfirmRes.status, 403);

    // 4.4 Usuário com mustChangePassword -> 403 PASSWORD_CHANGE_REQUIRED
    const tempConfirmRes = await confirmFilePOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'POST',
        token: tempPwdUser.token,
        body: {},
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(tempConfirmRes.status, 403);
    assert.equal((await tempConfirmRes.json()).code, 'PASSWORD_CHANGE_REQUIRED');

    // 4.5 Upload excedendo maxBytes assinado -> 413 PAYLOAD_TOO_LARGE
    const tinyUrl = await generateUploadUrl(storageKey, 'image/jpeg', 900, 16);
    const oversizeRes = await storageUploadPUT(
      makeReq(`http://localhost${tinyUrl.uploadUrl}`, {
        method: 'PUT',
        rawBody: Buffer.alloc(64, 0x41),
      })
    );
    assert.equal(oversizeRes.status, 413, 'Upload acima do maxBytes assinado deve retornar 413');

    // 4.6 Upload real + confirmação com SHA-256 autoritativo calculado no servidor
    const realPayload = Buffer.from('FAKE-JPEG-CLINICAL-PAYLOAD-' + RUN_TAG);
    const expectedSha256 = crypto.createHash('sha256').update(realPayload).digest('hex');

    const putRes = await storageUploadPUT(
      makeReq(`http://localhost${uploadUrl}`, {
        method: 'PUT',
        rawBody: realPayload,
      })
    );
    assert.equal(putRes.status, 200);

    const realConfirmRes = await confirmFilePOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'POST',
        token: doctor.token,
        body: { sha256: 'client-supplied-ignored' },
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(realConfirmRes.status, 200);
    const confirmedFile = (await realConfirmRes.json()).file;
    assert.equal(confirmedFile.status, 'UPLOADED');
    assert.equal(confirmedFile.fileSizeBytes, realPayload.byteLength);
    assert.equal(confirmedFile.fileHashSha256, expectedSha256, 'Hash deve ser calculado pelo servidor');

    // 4.7 Download deve devolver Cache-Control privado (NUNCA public!)
    const dlRes = await downloadFileGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}`, {
        token: doctor.token,
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(dlRes.status, 200);
    const dlCache = dlRes.headers.get('Cache-Control') || '';
    assert.ok(dlCache.includes('private') && dlCache.includes('no-store'), `Cache-Control inválido: ${dlCache}`);
    assert.ok(!dlCache.includes('public'), 'Documento clínico NUNCA pode ter Cache-Control public');

    // 4.8 Rota legada de Mesh 3D de Setup foi descontinuada (410 Gone) com Cache-Control privado
    const meshKey = `clinics/${clinicOrg.id}/cases/${createdCase.id}/stage_0_upper.stl`;
    const meshFilePath = resolveLocalStorageFilePath(meshKey);
    fs.mkdirSync(path.dirname(meshFilePath), { recursive: true });
    fs.writeFileSync(meshFilePath, Buffer.from('solid test\nendsolid test\n'));
    createdLocalFiles.push(meshFilePath);

    const setup = await prisma.setup.create({
      data: {
        caseId: createdCase.id,
        versionNumber: 1,
        status: 'PUBLISHED',
        upperAlignersCount: 1,
        lowerAlignersCount: 1,
        externalPlatform: 'NEMO3D',
        externalViewerUrl: 'https://nemo3d.com/plan/audit-case-001',
      },
    });
    const stage = await prisma.setupStage.create({
      data: {
        setupId: setup.id,
        stageIndex: 0,
        upperMeshStorageKey: meshKey,
      },
    });

    const meshRes = await meshGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}/stages/${stage.id}/mesh?arch=upper`, {
        token: doctor.token,
      }),
      { params: { id: createdCase.id, stageId: stage.id } }
    );
    assert.equal(meshRes.status, 410, 'Rota legada de mesh 3D deve retornar 410 Gone');
    const meshBody = await meshRes.json();
    assert.equal(meshBody.code, 'LEGACY_VIEWER_DISCONTINUED');
    const meshCache = meshRes.headers.get('Cache-Control') || '';
    assert.ok(meshCache.includes('private') && meshCache.includes('no-store'), `Cache-Control de mesh inválido: ${meshCache}`);

    // 4.9 Exclusão: CLINIC_ASSISTANT (sem FILE_DELETE) bloqueado com 403; CLINIC_ADMIN (com FILE_DELETE) permitido!
    const assistDelRes = await confirmFileDELETE(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'DELETE',
        token: assistant.token,
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(assistDelRes.status, 403, 'Assistente sem FILE_DELETE deve receber 403');

    const adminDelRes = await confirmFileDELETE(
      makeReq(`http://localhost/api/cases/${createdCase.id}/files/${fileId}/confirm`, {
        method: 'DELETE',
        token: clinicAdmin.token,
      }),
      { params: { id: createdCase.id, fileId } }
    );
    assert.equal(adminDelRes.status, 200);
    assert.equal(fs.existsSync(resolveLocalStorageFilePath(storageKey)), false, 'Arquivo físico deve ser removido ao excluir');
    console.log('  ✓ Integridade de upload, RBAC em confirm/delete e Cache-Control privado aprovados!');

    // ------------------------------------------------------------------------
    // TESTE 5 (Etapa 2 - LGPD): Minimização de dados sem PATIENT_READ (ZERO vazamento de fullName)
    // ------------------------------------------------------------------------
    console.log('▶ 5. Validando Etapa 2 (LGPD: zero exposição de patient.fullName sem PATIENT_READ)...');
    const plannerCasesRes = await casesGET(makeReq('http://localhost/api/cases', { token: planner.token }));
    assert.equal(plannerCasesRes.status, 200);
    const plannerCaseRow = (await plannerCasesRes.json()).cases.find((c: any) => c.id === createdCase.id);
    assert.ok(plannerCaseRow, 'Planner deve enxergar caso operacional');
    assert.equal(plannerCaseRow.patient.fullName, null, 'GET /api/cases NÃO deve expor fullName sem PATIENT_READ');
    assert.equal(plannerCaseRow.patient.piiMinimized, true);
    assert.ok(plannerCaseRow.patient.patientCode.startsWith('PAC-'));

    const plannerDetailRes = await caseByIdGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}`, { token: planner.token }),
      { params: { id: createdCase.id } }
    );
    assert.equal(plannerDetailRes.status, 200);
    const plannerDetail = (await plannerDetailRes.json()).case;
    assert.equal(plannerDetail.patient.fullName, null, 'GET /api/cases/[id] NÃO deve expor fullName sem PATIENT_READ');
    assert.equal(plannerDetail.clinic.taxId, null, 'CNPJ da clínica minimizado para perfil sem permissão comercial');

    const plannerRxRes = await prescriptionGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}/prescription`, { token: planner.token }),
      { params: { id: createdCase.id } }
    );
    assert.equal(plannerRxRes.status, 200);
    assert.equal((await plannerRxRes.json()).case.patient.fullName, null, 'GET /prescription NÃO deve expor fullName');

    const plannerSetupsRes = await setupsGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}/setups`, { token: planner.token }),
      { params: { id: createdCase.id } }
    );
    assert.equal(plannerSetupsRes.status, 200);
    assert.equal((await plannerSetupsRes.json()).patient.fullName, null, 'GET /setups NÃO deve expor fullName');

    // Já o DOCTOR (com PATIENT_READ) vê o nome completo normalmente
    const docDetailRes = await caseByIdGET(
      makeReq(`http://localhost/api/cases/${createdCase.id}`, { token: doctor.token }),
      { params: { id: createdCase.id } }
    );
    assert.equal((await docDetailRes.json()).case.patient.fullName, 'Maria Confidencial LGPD');
    console.log('  ✓ Minimização LGPD aprovada em todos os endpoints clínicos!');

    // ------------------------------------------------------------------------
    // TESTE 6 (Etapa 2): Isolamento de domínio em Edição Livre & rotas operacionais com authorize()
    // ------------------------------------------------------------------------
    console.log('▶ 6. Validando Etapa 2 (governança Edição Livre e authorize() em QC/Dispatch)...');
    const crossDomainOverrideRes = await updatePermissionsPUT(
      makeReq(`http://localhost/api/team/members/${assistant.membership.id}/permissions`, {
        method: 'PUT',
        token: clinicAdmin.token,
        body: {
          permissions: ['CASE_READ', 'QC_EXECUTE', 'SETUP_PUBLISH', 'SHIPMENT_DISPATCH'],
          allowFreeOverride: true,
        },
      }),
      { params: { id: assistant.membership.id } }
    );
    assert.equal(crossDomainOverrideRes.status, 403);
    assert.equal((await crossDomainOverrideRes.json()).code, 'FORBIDDEN_CROSS_DOMAIN_PERMISSION');

    const qcBlockedRes = await qcPOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/qc`, {
        method: 'POST',
        token: doctor.token,
        body: {
          laserMarkingVerified: true,
          edgeLaserCutVerified: true,
          opticalClarityVerified: true,
          noBubblesOrDefects: true,
          alignersQuantityVerified: true,
        },
      }),
      { params: { id: createdCase.id } }
    );
    assert.equal(qcBlockedRes.status, 403, 'DOCTOR não pode homologar QC');

    const dispatchBlockedRes = await dispatchPOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/dispatch`, {
        method: 'POST',
        token: planner.token,
        body: { carrierName: 'Correios Sedex', trackingCode: 'BR123456789' },
      }),
      { params: { id: createdCase.id } }
    );
    assert.equal(dispatchBlockedRes.status, 403, 'PLANNER_3D sem SHIPMENT_DISPATCH não pode despachar');
    console.log('  ✓ Governança de Edição Livre e autorização central em QC/Dispatch aprovadas!');

    // ------------------------------------------------------------------------
    // TESTE 7: SUPER_ADMIN pode cadastrar paciente e abrir rascunho de caso,
    // mas é BLOQUEADO ao tentar assinar prescrição/aprovar setup sem CRO verificado
    // ------------------------------------------------------------------------
    console.log('▶ 7. Validando SUPER_ADMIN (cria paciente/caso, mas bloqueado em assinatura/aprovação sem CRO)...');
    const superAdmin = await createPersona({
      orgId: labOrg.id,
      role: 'SUPER_ADMIN',
      email: `sadmin-${RUN_TAG}@test.local`,
      fullName: 'Super Admin Auditoria',
      croStatus: 'NOT_REQUIRED',
    });

    const saPatientRes = await patientsPOST(
      makeReq('http://localhost/api/patients', {
        method: 'POST',
        token: superAdmin.token,
        body: {
          fullName: 'Paulo Sergio Teste SuperAdmin',
          birthDate: '2007-03-02',
          gender: 'Masculino',
          phone: '19991801122',
          email: 'teste.sa@local.test',
          tcleSigned: true,
        },
      })
    );
    assert.equal(saPatientRes.status, 201, 'SUPER_ADMIN deve conseguir cadastrar paciente (201)');
    const saPatient = (await saPatientRes.json()).patient;

    const saCaseRes = await casesPOST(
      makeReq('http://localhost/api/cases', {
        method: 'POST',
        token: superAdmin.token,
        body: { patientId: saPatient.id, treatedArches: 'BOTH' },
      })
    );
    assert.equal(saCaseRes.status, 201, 'SUPER_ADMIN deve conseguir criar rascunho de caso (201)');
    const saCase = (await saCaseRes.json()).case;

    // Assinatura / submissão de prescrição por SUPER_ADMIN sem CRO -> 403 CRO_NOT_VERIFIED
    const saSubmitRes = await submitCasePOST(
      makeReq(`http://localhost/api/cases/${saCase.id}/submit`, {
        method: 'POST',
        token: superAdmin.token,
        body: { tcleConfirmed: true, professionalDeclaration: true },
      }),
      { params: { id: saCase.id } }
    );
    assert.equal(saSubmitRes.status, 403, 'SUPER_ADMIN sem CRO NÃO pode assinar/submeter prescrição');
    assert.equal((await saSubmitRes.json()).code, 'CRO_NOT_VERIFIED');

    // Aprovação de Setup 3D por SUPER_ADMIN sem CRO -> 403 CRO_NOT_VERIFIED
    const saApproveRes = await approveSetupPOST(
      makeReq(`http://localhost/api/cases/${createdCase.id}/setups/${setup.id}/approve`, {
        method: 'POST',
        token: superAdmin.token,
        body: { professionalAcceptance: true },
      }),
      { params: { id: createdCase.id, setupId: setup.id } }
    );
    assert.equal(saApproveRes.status, 403, 'SUPER_ADMIN sem CRO NÃO pode aprovar Setup clinicamente');
    assert.equal((await saApproveRes.json()).code, 'CRO_NOT_VERIFIED');
    // Usuário interno (SUPPORT) sem PATIENT_CREATE é bloqueado (403); ao receber PATIENT_CREATE + CASE_CREATE (Edição Livre), consegue criar normalmente
    const supportBlockedPatientRes = await patientsPOST(
      makeReq('http://localhost/api/patients', {
        method: 'POST',
        token: support.token,
        body: {
          fullName: 'Bloqueado Sem Permissao',
          birthDate: '1990-01-01',
          gender: 'Outro',
          phone: '11999990000',
        },
      })
    );
    assert.equal(supportBlockedPatientRes.status, 403, 'Usuário sem PATIENT_CREATE deve receber 403');

    const grantSupportRes = await updatePermissionsPUT(
      makeReq(`http://localhost/api/team/members/${support.membership.id}/permissions`, {
        method: 'PUT',
        token: superAdmin.token,
        body: {
          permissions: ['PATIENT_READ', 'PATIENT_CREATE', 'CASE_READ', 'CASE_CREATE', 'SUBMIT_CASE'],
          allowFreeOverride: true,
        },
      }),
      { params: { id: support.membership.id } }
    );
    assert.equal(grantSupportRes.status, 200);

    const supportAllowedPatientRes = await patientsPOST(
      makeReq('http://localhost/api/patients', {
        method: 'POST',
        token: support.token,
        body: {
          fullName: 'Paciente Criado Via Permissao Granular',
          birthDate: '1995-07-10',
          gender: 'Feminino',
          phone: '11988887777',
          tcleSigned: true,
        },
      })
    );
    assert.equal(supportAllowedPatientRes.status, 201, 'Qualquer usuário com PATIENT_CREATE deve poder cadastrar paciente');
    const supportPatient = (await supportAllowedPatientRes.json()).patient;

    const supportAllowedCaseRes = await casesPOST(
      makeReq('http://localhost/api/cases', {
        method: 'POST',
        token: support.token,
        body: { patientId: supportPatient.id, treatedArches: 'UPPER' },
      })
    );
    assert.equal(supportAllowedCaseRes.status, 201, 'Qualquer usuário com CASE_CREATE deve poder abrir rascunho de caso');
    const supportCase = (await supportAllowedCaseRes.json()).case;

    // Mesmo tendo SUBMIT_CASE concedido via Edição Livre, continua BLOQUEADO sem CRO verificado!
    const supportSubmitRes = await submitCasePOST(
      makeReq(`http://localhost/api/cases/${supportCase.id}/submit`, {
        method: 'POST',
        token: support.token,
        body: { tcleConfirmed: true, professionalDeclaration: true },
      }),
      { params: { id: supportCase.id } }
    );
    assert.equal(supportSubmitRes.status, 403, 'Mesmo com SUBMIT_CASE, sem CRO verificado NÃO pode assinar prescrição');
    assert.equal((await supportSubmitRes.json()).code, 'CRO_NOT_VERIFIED');
    console.log('  ✓ Regra de permissões granulares + bloqueio universal de assinatura sem CRO aprovada!');

    console.log('\n========================================================================');
    console.log('✅ TODOS OS 7 BLOCOS DE ACEITAÇÃO DE SEGURANÇA, LGPD E REGRAS PASSARAM!');
    console.log('========================================================================');
  } finally {
    await cleanup();
    await prisma.$disconnect();
  }
}

runTests().catch((err) => {
  console.error('\n❌ FALHA NA SUÍTE DE ACEITAÇÃO:', err);
  process.exit(1);
});
