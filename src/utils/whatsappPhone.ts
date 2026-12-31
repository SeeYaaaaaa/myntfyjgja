export function normalizeWhatsAppNumber(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('620')) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return digits;
}

export function isValidWhatsAppNumber(raw: string): boolean {
  const digits = normalizeWhatsAppNumber(raw);
  return /^[1-9]\d{9,14}$/.test(digits);
}

export function formatWhatsAppDisplay(raw: string): string {
  const digits = normalizeWhatsAppNumber(raw);
  if (!digits) return '';
  if (digits.startsWith('62') && digits.length >= 10) {
    const rest = digits.slice(2);
    const p1 = rest.slice(0, 3);
    const p2 = rest.slice(3, 7);
    const p3 = rest.slice(7);
    return p3 ? `+62 ${p1}-${p2}-${p3}` : `+62 ${p1}-${p2}`;
  }
  return `+${digits}`;
}

export function toWhatsAppOtpTokenKey(raw: string): string {
  const digits = normalizeWhatsAppNumber(raw);
  return `wa_${digits}@phone.mynotify`;
}

export function buildWhatsAppOtpMessage(params: {
  name: string;
  code: string;
  expiresMinutes?: number;
}): string {
  const cleanName = params.name.trim().slice(0, 80) || 'Pengguna';
  const mins = params.expiresMinutes ?? 10;
  return [
    `*MyNotify — Lionparcel Jogjakarta*`,
    ``,
    `Halo ${cleanName},`,
    `Kode verifikasi OTP pendaftaran akun Anda adalah: *${params.code}*`,
    ``,
    `Kode berlaku selama ${mins} menit. Jangan bagikan kode ini kepada siapa pun.`,
  ].join('\n');
}
