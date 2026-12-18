/**
 * Normalize student name for duplicate detection.
 * Trims leading/trailing whitespace, collapses internal whitespace, and lowercases.
 * Preserves all meaningful characters (letters, accents, hyphens, apostrophes, etc.).
 */
export function normalizeStudentName(name: string | undefined | null): string {
  if (!name) return '';
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Normalize an Indian mobile number to its 10-digit form for duplicate detection.
 * Returns null if the input is not a recognisable 10-digit mobile number.
 *
 * Rules:
 *  - Strip everything that is not a digit.
 *  - If 11 digits starting with '0', drop the leading '0'.
 *  - If 12 digits starting with '91', drop the '91' country code.
 *  - Validate the resulting 10-digit number starts with 6, 7, 8, or 9.
 *
 * ponytail: 10-digit Indian mobile only. Add ISD prefix table when multi-country needed.
 */
export function normalizePhone(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 11 && digits.startsWith('0')) ten = digits.slice(1);
  else if (digits.length === 12 && digits.startsWith('91')) ten = digits.slice(2);
  else if (digits.length === 13 && digits.startsWith('091')) ten = digits.slice(3);
  if (ten.length !== 10) return null;
  if (!/^[6-9]/.test(ten)) return null;
  return ten;
}
