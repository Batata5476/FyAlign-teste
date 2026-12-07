import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { comparePassword } from '@/lib/auth/password';
import { signAccessToken, signRefreshToken, TokenPayload } from '@/lib/auth/jwt';
import { getEffectivePermissions } from '@/lib/auth/rbac';
import {
  checkDistributedLoginRateLimit,
  resetRateLimit,
} from '@/lib/security/rateLimiter';

const loginSchema = z.object({
  email: z.string().email('E-mail inválido'),
  password: z.string().min(1, 'Senha obrigatória'),
  totpCode: z.string().optional(),
});

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias — coerente com refreshToken

export async function POST(req: NextRequest) {
  try {
    const ipAddress =
      req.ip || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '127.0.0.1';
    const userAgent = req.headers.get('user-agent') || 'Unknown';

    const body = await req.json();
    const { email, password } = loginSchema.parse(body);
    const normalizedEmail = email.trim().toLowerCase();

    // 1. Rate Limiting Distribuído (memória + AuditLog compartilhado no banco)
    const rateCheck = await checkDistributedLoginRateLimit(ipAddress, normalizedEmail, 10, 300);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Muitas tentativas de login. Aguarde ${rateCheck.resetSeconds} segundos antes de tentar novamente.`,
          code: 'RATE_LIMITED',
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateCheck.resetSeconds),
            'Cache-Control': 'private, no-store',
          },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user || !user.isActive) {
      if (user?.id) {
        await prisma.auditLog
          .create({
            data: {
              userId: user.id,
              action: 'LOGIN_FAILED',
              entityAffected: 'User',
              ipAddress,
              userAgent,
              payloadDiff: JSON.stringify({
                email: normalizedEmail,
                reason: 'USER_INACTIVE',
              }),
            },
          })
          .catch(() => {});
      }

      return NextResponse.json(
        { error: 'Credenciais inválidas ou conta inativa.' },
        { status: 401 }
      );
    }

    const isValidPassword = await comparePassword(password, user.passwordHash);
    if (!isValidPassword) {
      await prisma.auditLog
        .create({
          data: {
            userId: user.id,
            action: 'LOGIN_FAILED',
            entityAffected: 'User',
            ipAddress,
            userAgent,
            payloadDiff: JSON.stringify({
              email: normalizedEmail,
              reason: 'INVALID_PASSWORD',
            }),
          },
        })
        .catch(() => {});

      return NextResponse.json(
        { error: 'Credenciais inválidas.' },
        { status: 401 }
      );
    }

    // 1.1 Guarda explícita de 2FA: não permite contornar conta com twoFactorEnabled = true
    if (user.twoFactorEnabled) {
      return NextResponse.json(
        {
          error:
            'Autenticação em dois fatores (2FA) está habilitada para esta conta e exige verificação do segundo fator.',
          code: 'TWO_FACTOR_REQUIRED',
        },
        { status: 403 }
      );
    }

    // 2. Busca Vínculos Ativos a Organizações Ativas
    const activeMemberships = await prisma.membership.findMany({
      where: {
        userId: user.id,
        status: 'ACTIVE',
        organization: {
          status: 'ACTIVE',
        },
      },
      include: {
        organization: true,
        permissions: true,
      },
    });

    if (activeMemberships.length === 0) {
      return NextResponse.json(
        {
          error:
            'Acesso recusado: Seu usuário não possui vínculos ativos a nenhuma clínica ou organização credenciada no FyAlign.',
        },
        { status: 403 }
      );
    }

    const activeMembership = activeMemberships[0];

    // Limpa janela de rate limit em memória após autenticação válida
    resetRateLimit(`login:email:${normalizedEmail}`);

    // 3. Registra Sessão Gerenciável no Banco (7 dias — coerente com refresh token)
    const session = await prisma.session.create({
      data: {
        userId: user.id,
        membershipId: activeMembership.id,
        ipAddress,
        userAgent,
        isValid: true,
        expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      },
    });

    // 4. Atualiza último login do usuário
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // 5. Auditoria imutável do login
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        organizationId: activeMembership.organizationId,
        membershipId: activeMembership.id,
        action: 'USER_LOGIN',
        entityAffected: 'Session',
        ipAddress,
        userAgent,
        payloadDiff: JSON.stringify({
          sessionId: session.id,
          organizationType: activeMembership.organization.type,
          role: activeMembership.role,
        }),
      },
    });

    // 6. Emite Contexto do JWT exclusivamente via cookies HTTP-Only (sem vazar accessToken no JSON)
    const isClinic = activeMembership.organization.type === 'CLINIC';
    const tokenPayload: TokenPayload = {
      userId: user.id,
      sessionId: session.id,
      activeMembershipId: activeMembership.id,
      organizationId: activeMembership.organizationId,
      role: activeMembership.role,
      croStatus: activeMembership.croStatus,
      email: user.email,
      fullName: user.fullName,
      clinicId: isClinic ? activeMembership.organizationId : null,
      professionalIdCro: activeMembership.croNumber
        ? `CRO-${activeMembership.croUf || 'BR'} ${activeMembership.croNumber}`
        : user.professionalIdCro || null,
    };

    const accessToken = await signAccessToken(tokenPayload);
    const refreshToken = await signRefreshToken({
      userId: user.id,
      sessionId: session.id,
    });

    const response = NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          name: user.fullName,
          fullName: user.fullName,
          email: user.email,
          phone: user.phone || null,
          mustChangePassword: Boolean((user as any).mustChangePassword),
          role: activeMembership.role,
          permissions: getEffectivePermissions(activeMembership as any),
          croStatus: activeMembership.croStatus,
          activeMembershipId: activeMembership.id,
          organization: {
            id: activeMembership.organization.id,
            tradeName: activeMembership.organization.tradeName,
            type: activeMembership.organization.type,
          },
          memberships: activeMemberships.map((m) => ({
            id: m.id,
            organizationId: m.organizationId,
            organizationName: m.organization.tradeName,
            organizationType: m.organization.type,
            role: m.role,
            status: m.status,
            croStatus: m.croStatus,
            permissions: getEffectivePermissions(m as any),
          })),
          professionalIdCro: tokenPayload.professionalIdCro,
          clinic: isClinic
            ? {
                id: activeMembership.organization.id,
                tradeName: activeMembership.organization.tradeName,
              }
            : null,
        },
      },
      {
        headers: {
          'Cache-Control': 'private, no-store, max-age=0',
        },
      }
    );

    response.cookies.set('fyalign_access_token', accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 24 * 60 * 60,
    });

    response.cookies.set('fyalign_refresh_token', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.errors[0]?.message || 'Dados inválidos' },
        { status: 400 }
      );
    }
    console.error('Erro no login:', error);
    return NextResponse.json(
      { error: 'Erro interno ao processar autenticação.' },
      { status: 500 }
    );
  }
}
