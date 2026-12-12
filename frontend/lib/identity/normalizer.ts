// ============================================================================
// Pinclouds — Shared Candidate Identity Normalization & Fingerprinting
// ============================================================================

export type StrictFingerprintType = 'EMAIL' | 'PHONE_E164' | 'LINKEDIN_SLUG';

export interface IdentityFingerprint {
  type: StrictFingerprintType;
  value: string;
}

const PLACEHOLDER_VALUES = new Set([
  'hidden',
  'n/a',
  'na',
  'none',
  'null',
  'undefined',
  'not specified',
  'not provided',
  '-',
]);

const GENERIC_NAMES = new Set([
  'candidate',
  'unnamed candidate',
  'resume',
  'curriculum vitae',
  'cv',
  'profile',
]);

/**
 * Normalizes emails for deduplication:
 * - Lowercases and trims whitespace
 * - Strips +subaddress tags (e.g. rahul+jobs@gmail.com -> rahul@gmail.com)
 * - Strips dots in Gmail/Googlemail local parts (r.ahul@gmail.com -> rahul@gmail.com)
 */
export function normalizeEmail(rawEmail?: string | null): string | null {
  if (!rawEmail) return null;
  const trimmed = String(rawEmail).trim().toLowerCase();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed)) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) return null;

  const atIndex = trimmed.indexOf('@');
  let local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  const plusIndex = local.indexOf('+');
  if (plusIndex !== -1) {
    local = local.slice(0, plusIndex);
  }

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    local = local.replace(/\./g, '');
    return local ? `${local}@gmail.com` : null;
  }

  return local ? `${local}@${domain}` : null;
}

/**
 * Normalizes phone numbers to canonical E.164 format (+[country][number]).
 * Handles:
 *  - Excel numeric cells with trailing ".0"  (9876543210.0 → 9876543210)
 *  - Scientific-notation cells (9.8765432e9 → 9876543200)
 *  - Multi-phone cells — extracts the first valid number
 *    (e.g. "9876543210, 9123456789" or "9876543210 / ...")
 * Defaults 10-digit numbers to India (+91).
 */
export function normalizePhone(
  rawPhone?: string | null,
  defaultCountryCode: string = '91'
): string | null {
  if (rawPhone === null || rawPhone === undefined) return null;

  // Handle numeric values from spreadsheet parsers (e.g. 9876543210 or 9.876543e9)
  if (typeof rawPhone === 'number') {
    const n = rawPhone as number;
    if (!Number.isFinite(n) || n <= 0) return null;
    rawPhone = Math.round(n).toString();
  }

  let str = String(rawPhone).trim();
  if (!str || PLACEHOLDER_VALUES.has(str.toLowerCase())) return null;

  // Strip Excel decimal suffix (.0, .00)
  str = str.replace(/^(\d+)\.0+$/, '$1');

  // Handle scientific notation string "9.876543e9"
  if (/^[\d.]+e[\+\-]?\d+$/i.test(str)) {
    const parsed = parseFloat(str);
    if (Number.isFinite(parsed) && parsed > 0) str = Math.round(parsed).toString();
  }

  // When cell contains multiple phones (comma, slash, semicolon, pipe separated),
  // try each segment and return the first that normalizes successfully.
  const segments = str.split(/[\s,;\/|]+/);
  if (segments.length > 1) {
    for (const seg of segments) {
      const result = normalizePhone(seg.trim(), defaultCountryCode);
      if (result) return result;
    }
    return null;
  }

  let cleaned = str.replace(/[\s\-\(\)\.]/g, '');
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('00')) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1);
  }

  // Must remain digits only and be a plausible phone length
  if (!/^\d{7,15}$/.test(cleaned)) return null;

  if (cleaned.length === 10) {
    cleaned = `${defaultCountryCode}${cleaned}`;
  }

  return `+${cleaned}`;
}

/**
 * Extracts normalized LinkedIn handle/slug from a full URL or handle string.
 */
export function normalizeLinkedInSlug(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = String(rawUrl).trim();
  if (!trimmed || PLACEHOLDER_VALUES.has(trimmed.toLowerCase())) return null;

  const match = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (match && match[1]) {
    const slug = decodeURIComponent(match[1]).replace(/\/+$/, '').toLowerCase();
    return slug.length >= 3 ? slug : null;
  }

  return null;
}

/**
 * Builds a deterministic soft match key (`fullName|city` or `fullName|company`)
 * used only to flag potential duplicates when strict identifiers are unavailable.
 */
export function buildSoftIdentityKey(input: {
  fullName?: string | null;
  city?: string | null;
  company?: string | null;
}): { normalizedName: string; normalizedCity: string | null; softKey: string } | null {
  const rawName = (input.fullName || '').trim().toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!rawName || rawName.length < 4 || GENERIC_NAMES.has(rawName)) {
    return null;
  }

  const rawPrimaryCity = (input.city || '').split(',')[0] || '';
  const city =
    rawPrimaryCity
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || null;
  const company =
    (input.company || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, '')
      .replace(/\s+/g, ' ')
      .trim() || null;
  const anchor = city || company;
  if (!anchor) return null;

  return {
    normalizedName: rawName,
    normalizedCity: city,
    softKey: `${rawName}|${anchor}`,
  };
}

/**
 * Collects all strict unique fingerprints for a candidate payload.
 */
export function extractIdentityFingerprints(input: {
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
}): IdentityFingerprint[] {
  const fingerprints: IdentityFingerprint[] = [];

  const normEmail = normalizeEmail(input.email);
  if (normEmail) {
    fingerprints.push({ type: 'EMAIL', value: normEmail });
  }

  const normPhone = normalizePhone(input.phone);
  if (normPhone) {
    fingerprints.push({ type: 'PHONE_E164', value: normPhone });
  }

  const slug = normalizeLinkedInSlug(input.linkedinUrl);
  if (slug) {
    fingerprints.push({ type: 'LINKEDIN_SLUG', value: slug });
  }

  return fingerprints;
}

/**
 * Picks a deterministic primary key for intra-batch deduplication within one spreadsheet.
 */
export function computeBatchIdentityKeys(input: {
  fullName?: string | null;
  email?: string | null;
  phone?: string | null;
  linkedinUrl?: string | null;
  city?: string | null;
  company?: string | null;
}): string[] {
  const keys: string[] = [];
  const fps = extractIdentityFingerprints(input);
  for (const fp of fps) {
    keys.push(`${fp.type}:${fp.value}`);
  }
  if (keys.length === 0) {
    const soft = buildSoftIdentityKey({
      fullName: input.fullName,
      city: input.city,
      company: input.company,
    });
    if (soft) {
      keys.push(`SOFT:${soft.softKey}`);
    }
  }
  return keys;
}
