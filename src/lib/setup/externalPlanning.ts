import { z } from 'zod';

/**
 * FyAlign External Planning — Contratos, Validação de Segurança de URLs HTTPS e Sanitização de Auditoria.
 *
 * Princípios de segurança obrigatórios:
 * 1. Aceitar SOMENTE URLs HTTPS válidas.
 * 2. Nunca fazer fetch server-side da URL informada (zero superfície SSRF).
 * 3. Bloquear endereços locais/privados (localhost, loopback, RFC1918, link-local, credenciais embutidas).
 * 4. Nunca registrar query strings ou fragmentos (#) em AuditLog (evita vazar tokens em URLs).
 */

export const EXTERNAL_PLATFORMS = ['NEMO3D', 'OTHER'] as const;
export type ExternalPlatform = (typeof EXTERNAL_PLATFORMS)[number];

/**
 * Texto e versão canônicos da Declaração de Responsabilidade Profissional (RN-02)
 * vinculada de forma auditável à aprovação de uma versão específica do Setup Virtual.
 */
export const SETUP_APPROVAL_DECLARATION_VERSION = 'RN-02-EXTERNAL-PLANNING-V1';
export const SETUP_APPROVAL_DECLARATION_TEXT =
  'Declaro que acessei e revisei o planejamento ortodôntico na plataforma externa, incluindo as etapas, os movimentos dentários, os contatos e os cronogramas de IPR e attachments, e aprovo este plano como profissional responsável habilitado perante o CRO (RN-02).';

const MAX_URL_LENGTH = 2048;

const FORBIDDEN_INTERNAL_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.lan',
  '.home',
  '.corp',
  '.arpa',
  '.nip.io',
  '.sslip.io',
  '.xip.io',
];

function isIpLiteralOrNumericHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  // Qualquer endereço IPv6 literal (contém ':' — cobre ::1, fe80::, fc00::, ::ffff:127.0.0.1, ::ffff:7f00:1, etc.)
  if (lower.includes(':')) {
    return true;
  }

  // Qualquer IPv4 padrão (a.b.c.d) — plataformas clínicas HTTPS usam domínio público com TLS, nunca IP literal
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(lower)) {
    return true;
  }

  // Variantes numéricas/octais/hexadecimais de IPv4 (ex: 2130706433, 0x7f000001, 0177.0.0.1, 127.1)
  if (
    /^(0x[0-9a-f]+|\d+)(\.(0x[0-9a-f]+|\d+)){0,3}$/i.test(lower)
  ) {
    return true;
  }

  return false;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');

  if (
    !lower ||
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower === '::' ||
    FORBIDDEN_INTERNAL_SUFFIXES.some((suffix) => lower.endsWith(suffix))
  ) {
    return true;
  }

  // Rejeita qualquer literal IP (IPv4, IPv6, IPv4-mapped IPv6, decimal, octal ou hexadecimal)
  if (isIpLiteralOrNumericHost(lower)) {
    return true;
  }

  return false;
}

export interface ExternalUrlValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
}

/**
 * Valida e normaliza uma URL externa de planejamento 3D.
 * Aceita exclusivamente HTTPS (porta padrão 443) com domínio público DNS válido,
 * sem credenciais embutidas, sem literais IP (IPv4/IPv6/IPv4-mapped/octal/hex) e sem domínios internos.
 *
 * Nota de segurança SSRF / DNS Rebinding / Redirecionamentos:
 * O servidor FyAlign NUNCA executa fetch(), HEAD ou resolução HTTP sobre esta URL;
 * ela é apenas persistida e aberta pelo navegador do profissional em nova aba com rel="noopener noreferrer".
 */
export function validateAndNormalizeExternalViewerUrl(
  rawUrl: string
): ExternalUrlValidationResult {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Informe o link HTTPS do planejamento externo.' };
  }

  if (trimmed.length > MAX_URL_LENGTH) {
    return {
      valid: false,
      error: `O link do planejamento excede o limite máximo de ${MAX_URL_LENGTH} caracteres.`,
    };
  }

  // Bloqueia caracteres de controle / espaços brutos / barras invertidas ambíguas
  if (/[\u0000-\u001F\u007F\\\s]/.test(trimmed)) {
    return { valid: false, error: 'O link informado contém caracteres inválidos.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: 'URL inválida. Informe um endereço completo iniciando com https://',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      error: 'Apenas links seguros com protocolo HTTPS (https://) são permitidos.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      error: 'Não é permitido informar usuário ou senha embutidos na URL.',
    };
  }

  // Restringe à porta HTTPS padrão (443 ou omitida) para impedir pivoteamento de serviços internos
  if (parsed.port && parsed.port !== '443') {
    return {
      valid: false,
      error: 'Apenas links HTTPS na porta padrão (443) são permitidos.',
    };
  }

  const normalizedHost = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!normalizedHost || !normalizedHost.includes('.')) {
    return {
      valid: false,
      error: 'Informe um domínio público válido (ex: https://nemo3d.com/...).',
    };
  }

  if (isPrivateOrLocalHostname(normalizedHost)) {
    return {
      valid: false,
      error: 'Endereços locais, IPs diretos ou domínios internos não são permitidos como link de planejamento.',
    };
  }

  // Valida rótulos DNS públicos (evita TLD puramente numérico ou caracteres inválidos)
  const labels = normalizedHost.split('.');
  const tld = labels[labels.length - 1];
  if (!/^[a-z]{2,63}$/.test(tld) && !/^xn--[a-z0-9-]{2,59}$/.test(tld)) {
    return {
      valid: false,
      error: 'Informe um domínio público com extensão válida (ex: .com, .com.br).',
    };
  }

  return {
    valid: true,
    normalizedUrl: parsed.toString(),
  };
}

/**
 * Remove query string (?token=...) e fragmentos (#...) antes de gravar a URL em AuditLog
 * ou exibir resumos técnicos sem expor parâmetros sensíveis.
 */
export function sanitizeUrlForAudit(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return null;
  }
}

/**
 * Exibe apenas domínio + caminho legível para UI (sem exibir tokens longos na tela).
 */
export function formatDisplayExternalUrl(rawUrl?: string | null): string {
  if (!rawUrl) return 'Link externo indisponível';
  try {
    const parsed = new URL(rawUrl);
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
    const display = `${parsed.host}${cleanPath}`;
    return display.length > 72 ? `${display.slice(0, 69)}...` : display;
  } catch {
    return 'Link externo';
  }
}

export function getExternalPlatformLabel(
  platform?: string | null,
  customName?: string | null
): string {
  if (platform === 'NEMO3D') return 'Nemo3D';
  if (platform === 'OTHER') {
    const clean = (customName || '').trim();
    return clean || 'Plataforma Externa';
  }
  return 'Planejamento Externo';
}

export const iprScheduleItemSchema = z.object({
  teeth: z.string().trim().min(2, 'Informe os dentes do contato IPR (ex: 11-21)'),
  amountMm: z.coerce
    .number()
    .positive('O valor de IPR deve ser maior que zero')
    .max(1.0, 'Valor máximo de IPR por contato é 1.0 mm'),
  stage: z.coerce.number().int().min(0, 'Estágio inválido'),
});

export const attachmentScheduleItemSchema = z.object({
  toothFdi: z
    .string()
    .trim()
    .regex(/^[1-4][1-8]$/, 'Notação FDI inválida (ex: 14, 23, 36)'),
  type: z.string().trim().min(2, 'Informe o tipo do attachment'),
  stage: z.coerce.number().int().min(0, 'Estágio inválido'),
});

export const publishExternalSetupSchema = z
  .object({
    externalPlatform: z.enum(EXTERNAL_PLATFORMS, {
      errorMap: () => ({ message: 'Selecione uma plataforma válida (Nemo3D ou Outra).' }),
    }),
    externalPlatformName: z.string().trim().max(80).optional().nullable(),
    externalViewerUrl: z.string().trim().min(1, 'O link HTTPS do planejamento é obrigatório.'),
    upperAlignersCount: z.coerce
      .number()
      .int()
      .min(0, 'Quantidade de alinhadores superiores inválida')
      .max(200, 'Quantidade máxima excedida'),
    lowerAlignersCount: z.coerce
      .number()
      .int()
      .min(0, 'Quantidade de alinhadores inferiores inválida')
      .max(200, 'Quantidade máxima excedida'),
    iprSchedule: z.array(iprScheduleItemSchema).optional().default([]),
    attachmentSchedule: z.array(attachmentScheduleItemSchema).optional().default([]),
    plannerComments: z.string().trim().max(4000).optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.externalPlatform === 'OTHER') {
      const custom = (data.externalPlatformName || '').trim();
      if (custom.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['externalPlatformName'],
          message: 'Informe o nome da plataforma externa (mínimo 2 caracteres).',
        });
      }
    }

    const urlCheck = validateAndNormalizeExternalViewerUrl(data.externalViewerUrl);
    if (!urlCheck.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['externalViewerUrl'],
        message: urlCheck.error || 'Link do planejamento inválido.',
      });
    }

    if (data.upperAlignersCount === 0 && data.lowerAlignersCount === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['upperAlignersCount'],
        message: 'Informe ao menos 1 alinhador superior ou inferior no planejamento.',
      });
    }
  });

export type PublishExternalSetupInput = z.infer<typeof publishExternalSetupSchema>;
