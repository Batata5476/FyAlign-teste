/**
 * Formata automaticamente telefones brasileiros (fixo e celular/WhatsApp):
 * - Até 10 dígitos: (XX) XXXX-XXXX
 * - 11 dígitos:     (XX) XXXXX-XXXX
 * Remove caracteres não numéricos e aceita colagem com DDI +55.
 */
export function formatBrazilPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');

  // Se o usuário colar número com DDI 55 (12 ou 13 dígitos), remove o prefixo 55 automaticamente
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
    digits = digits.slice(2);
  }

  digits = digits.slice(0, 11);

  if (digits.length === 0) return '';
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}
