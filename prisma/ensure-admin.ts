import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { ROLE_DEFAULT_PERMISSIONS } from '../src/lib/auth/rbac';

const prisma = new PrismaClient();

/**
 * Bootstrap ESTRITAMENTE IDEMPOTENTE para o Administrador Matriz FyAlign.
 * - NUNCA apaga registros (zero deleteMany).
 * - Seguro para rodar em builds/deploys de produção ou homologação.
 * - Só cria Organização Matriz + Admin se ainda não existirem no banco.
 */
async function main() {
  const adminEmail = (process.env.INITIAL_ADMIN_EMAIL || 'admin@fyalign.com')
    .trim()
    .toLowerCase();
  const initialPassword = process.env.INITIAL_ADMIN_PASSWORD || 'Password@123';

  // 1. Garante Organização Matriz sem sobrescrever dados existentes
  let fyAlignOrg = await prisma.organization.findFirst({
    where: {
      OR: [{ taxId: '00.123.456/0001-00' }, { type: 'FYALIGN' as any }],
    },
  });

  if (!fyAlignOrg) {
    fyAlignOrg = await prisma.organization.create({
      data: {
        type: 'FYALIGN' as any,
        tradeName: 'FyAlign Laboratório Matriz',
        legalName: 'FyAlign Tecnologia e Dispositivos Médicos S/A',
        taxId: '00.123.456/0001-00',
        address: 'Av. Brigadeiro Faria Lima, 3477, 14º Andar',
        city: 'São Paulo',
        state: 'SP',
        postalCode: '04538-133',
        phone: '(11) 3003-9900',
        status: 'ACTIVE' as any,
      },
    });
    console.log('[ensure-admin] Organização Matriz FyAlign criada.');
  }

  // 2. Garante usuário SUPER_ADMIN sem alterar senha/perfil se já existir
  let superAdmin = await prisma.user.findUnique({
    where: { email: adminEmail },
  });

  if (!superAdmin) {
    const passwordHash = await bcrypt.hash(initialPassword, 10);
    superAdmin = await prisma.user.create({
      data: {
        email: adminEmail,
        passwordHash,
        fullName: 'Administrador FyAlign',
        phone: '(11) 3003-9900',
        isActive: true,
        mustChangePassword: false,
        twoFactorEnabled: false,
        role: 'SUPER_ADMIN' as any,
        clinicId: fyAlignOrg.id,
      },
    });
    console.log(`[ensure-admin] Usuário SUPER_ADMIN criado (${adminEmail}).`);
  }

  // 3. Garante vínculo ativo SUPER_ADMIN
  let adminMembership = await prisma.membership.findFirst({
    where: {
      userId: superAdmin.id,
      organizationId: fyAlignOrg.id,
      role: 'SUPER_ADMIN' as any,
    },
    include: { permissions: true },
  });

  if (!adminMembership) {
    adminMembership = await prisma.membership.create({
      data: {
        userId: superAdmin.id,
        organizationId: fyAlignOrg.id,
        role: 'SUPER_ADMIN' as any,
        status: 'ACTIVE' as any,
        croStatus: 'NOT_REQUIRED' as any,
      },
      include: { permissions: true },
    });
    console.log('[ensure-admin] Vínculo SUPER_ADMIN criado.');
  }

  // 4. Garante permissões padrão faltantes no vínculo SUPER_ADMIN
  const existingSet = new Set(adminMembership.permissions.map((p) => p.permission));
  const missingPermissions = (ROLE_DEFAULT_PERMISSIONS.SUPER_ADMIN || []).filter(
    (perm) => !existingSet.has(perm)
  );

  if (missingPermissions.length > 0) {
    await prisma.membershipPermission.createMany({
      data: missingPermissions.map((permission) => ({
        membershipId: adminMembership!.id,
        permission,
      })),
    });
    console.log(
      `[ensure-admin] ${missingPermissions.length} permissão(ões) padrão sincronizada(s) para SUPER_ADMIN.`
    );
  } else {
    console.log('[ensure-admin] Administrador Matriz já presente e íntegro. Nenhuma alteração destrutiva executada.');
  }
}

main()
  .catch((error) => {
    console.error('[ensure-admin] Erro ao verificar conta administrativa:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
