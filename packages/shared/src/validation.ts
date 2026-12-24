/**
 * Normalizes and validates Ethiopian mobile phone numbers (Ethio Telecom +2519... and Safaricom +2517...).
 * Accepts formats like +251911223344, 251911223344, 0911223344, 0711223344.
 * Returns canonical E.164 format (+251XXXXXXXXX) or null if invalid.
 */
export function normalizeEthiopianPhone(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, '').trim();
  if (!cleaned) {
    return null;
  }

  let nationalPart: string | null = null;
  if (cleaned.startsWith('+251')) {
    nationalPart = cleaned.slice(4);
  } else if (cleaned.startsWith('251')) {
    nationalPart = cleaned.slice(3);
  } else if (cleaned.startsWith('0')) {
    nationalPart = cleaned.slice(1);
  }

  if (!nationalPart || !/^[79]\d{8}$/.test(nationalPart)) {
    return null;
  }

  return `+251${nationalPart}`;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidCoordinates(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

export const ADDIS_ABABA_SUB_CITIES = [
  'Addis Ketema',
  'Akaky Kaliti',
  'Arada',
  'Bole',
  'Gullele',
  'Kirkos',
  'Kolfe Keranio',
  'Lemi Kura',
  'Lideta',
  'Nifas Silk-Lafto',
  'Yeka',
] as const;

export type AddisAbabaSubCity = (typeof ADDIS_ABABA_SUB_CITIES)[number];
