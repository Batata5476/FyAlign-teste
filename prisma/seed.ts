import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ROLE_DEFAULT_PERMISSIONS, UserRole } from '../src/lib/auth/rbac';

const prisma = new PrismaClient();

async function grantDefaultPermissions(membershipId: string, role: UserRole) {
  const defaults = ROLE_DEFAULT_PERMISSIONS[role] || [];
  if (defaults.length === 0) return;
  await prisma.membershipPermission.createMany({
    data: defaults.map((permission) => ({
      membershipId,
      permission,
    })),
  });
}

async function main() {
  // Trava de segurança P0: impede execução destrutiva acidental em produção/Vercel
  const isProdRuntime =
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL === '1' ||
    process.env.VERCEL_ENV === 'production';

  if (isProdRuntime && process.env.ALLOW_DESTRUCTIVE_SEED !== 'true') {
    console.error(
      '❌ BLOQUEIO DE SEGURANÇA (P0): prisma/seed.ts é destrutivo e NÃO pode ser executado em produção/Vercel. Use `prisma/ensure-admin.ts` para bootstrap idempotente.'
    );
    process.exit(1);
  }

  console.log('========================================================================');
  console.log('🧹 SEED LIMPO FYALIGN — RESET TOTAL (APENAS CONTA ADMINISTRADOR)');
  console.log('========================================================================\n');

  console.log('1. Zerando todas as tabelas respeitando a integridade referencial...');

  // Eventos, Links Externos e Ordens de Serviço
  await prisma.operationalEvent.deleteMany();
  await prisma.externalSystemLink.deleteMany();
  await prisma.serviceOrder.deleteMany();

  // Clínicos estruturados e sessões
  await prisma.caseConsent.deleteMany();
  await prisma.treatmentPlan.deleteMany();
  await prisma.clinicalCondition.deleteMany();
  await prisma.session.deleteMany();

  // Produção, contratos e remessas
  await prisma.shipmentItem.deleteMany();
  await prisma.shipment.deleteMany();
  await prisma.productionUnit.deleteMany();
  await prisma.refinementRequest.deleteMany();
  await prisma.contractVersion.deleteMany();
  await prisma.caseCommercialContract.deleteMany();

  // Agregados, convites e relacionamentos dependentes
  await prisma.caseAssignment.deleteMany();
  await prisma.invitationPermission.deleteMany();
  await prisma.invitation.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.caseMessage.deleteMany();
  await prisma.order.deleteMany();
  await prisma.setupStage.deleteMany();
  await prisma.setup.deleteMany();
  await prisma.caseFile.deleteMany();

  // Nós centrais e RBAC
  await prisma.case.deleteMany();
  await prisma.patient.deleteMany();
  await prisma.membershipPermission.deleteMany();
  await prisma.membership.deleteMany();
  await prisma.user.deleteMany();
  await prisma.organization.deleteMany();

  console.log('✓ Banco de dados completamente zerado!\n');

  const adminPasswordHash = await bcrypt.hash('Password@123', 10);

  console.log('2. Criando Organização Matriz (FyAlign)...');
  const fyAlignOrg = await prisma.organization.create({
    data: {
      type: 'FYALIGN',
      tradeName: 'FyAlign Laboratório Matriz',
      legalName: 'FyAlign Tecnologia e Dispositivos Médicos S/A',
      taxId: '00.123.456/0001-00',
      address: 'Av. Brigadeiro Faria Lima, 3477, 14º Andar',
      city: 'São Paulo',
      state: 'SP',
      postalCode: '04538-133',
      phone: '(11) 3003-9900',
      status: 'ACTIVE',
    },
  });

  console.log('3. Criando Usuário Administrador Geral (SUPER_ADMIN)...');
  const superAdmin = await prisma.user.create({
    data: {
      email: 'admin@fyalign.com',
      passwordHash: adminPasswordHash,
      fullName: 'Administrador FyAlign',
      phone: '(11) 3003-9900',
      isActive: true,
      mustChangePassword: false,
      twoFactorEnabled: false,
      role: 'SUPER_ADMIN',
      clinicId: fyAlignOrg.id,
    },
  });

  const adminMembership = await prisma.membership.create({
    data: {
      userId: superAdmin.id,
      organizationId: fyAlignOrg.id,
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      croStatus: 'NOT_REQUIRED',
    },
  });

  await grantDefaultPermissions(adminMembership.id, 'SUPER_ADMIN');

  console.log('\n========================================================================');
  console.log('✅ BANCO ZERADO E CONFIGURADO COM SUCESSO (APENAS ADMIN)');
  console.log('   Organização : FyAlign Laboratório Matriz (FYALIGN)');
  console.log('   E-mail      : admin@fyalign.com');
  console.log('   Senha       : Password@123');
  console.log('   Papel       : SUPER_ADMIN');
  console.log('========================================================================');
}

main()
  .catch((error) => {
    console.error('❌ Erro ao executar seed limpo:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
