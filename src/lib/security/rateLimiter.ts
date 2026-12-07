import { prisma } from '@/lib/prisma';

/**
 * FyAlign B2B - Módulo de Rate Limiting Híbrido (Memória + Banco Compartilhado via AuditLog)
 * Prevenção de ataques de força bruta em login, convites e operações sensíveis mesmo em ambiente serverless.
 */

interface RateLimitRecord {
  timestamps: number[];
}

const memoryStore = new Map<string, RateLimitRecord>();

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  totalLimit: number;
  resetSeconds: number;
}

/**
 * Valida se uma chave (geralmente IP ou IP + Rota) excedeu a taxa limite em memória.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number = 60,
  windowSeconds: number = 60
): RateLimitResult {
  const now = Date.now();
  const windowMs = windowSeconds * 1000;
  const threshold = now - windowMs;

  let record = memoryStore.get(key);
  if (!record) {
    record = { timestamps: [] };
    memoryStore.set(key, record);
  }

  record.timestamps = record.timestamps.filter((ts) => ts > threshold);

  if (record.timestamps.length >= maxRequests) {
    const oldest = record.timestamps[0];
    const resetSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      totalLimit: maxRequests,
      resetSeconds,
    };
  }

  record.timestamps.push(now);
  const remaining = maxRequests - record.timestamps.length;

  return {
    allowed: true,
    remaining,
    totalLimit: maxRequests,
    resetSeconds: windowSeconds,
  };
}

/**
 * Rate limiting distribuído para tentativas de login malsucedidas (compatível com Serverless/Vercel).
 * Combina contagem rápida em memória + contagem compartilhada no banco (AuditLog.action = 'LOGIN_FAILED').
 */
export async function checkDistributedLoginRateLimit(
  ipAddress: string,
  normalizedEmail: string,
  maxAttempts: number = 10,
  windowSeconds: number = 300
): Promise<RateLimitResult> {
  const ipKey = `login:ip:${ipAddress}`;
  const emailKey = `login:email:${normalizedEmail}`;

  const memIp = checkRateLimit(ipKey, maxAttempts * 2, windowSeconds);
  if (!memIp.allowed) return memIp;

  const memEmail = checkRateLimit(emailKey, maxAttempts, windowSeconds);
  if (!memEmail.allowed) return memEmail;

  // Camada compartilhada no banco (resiste a múltiplas instâncias serverless)
  try {
    const since = new Date(Date.now() - windowSeconds * 1000);
    const dbFailures = await prisma.auditLog.count({
      where: {
        action: 'LOGIN_FAILED',
        createdAt: { gte: since },
        OR: [
          { ipAddress },
          { payloadDiff: { contains: normalizedEmail } },
        ],
      },
    });

    if (dbFailures >= maxAttempts) {
      return {
        allowed: false,
        remaining: 0,
        totalLimit: maxAttempts,
        resetSeconds: windowSeconds,
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - dbFailures),
      totalLimit: maxAttempts,
      resetSeconds: windowSeconds,
    };
  } catch {
    return memEmail;
  }
}

export function resetRateLimit(key: string): void {
  memoryStore.delete(key);
}

export function clearAllRateLimits(): void {
  memoryStore.clear();
}
