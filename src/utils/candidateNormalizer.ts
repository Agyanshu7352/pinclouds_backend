// ============================================================================
// Pinclouds — Candidate Normalization & Identity Utilities
// ============================================================================

/**
 * Normalizes email addresses:
 * - Trims whitespace
 * - Converts to lowercase
 * - Strips Gmail/Googlemail subaddressing (+tags) and dots for consistent deduplication
 */
export function normalizeEmail(rawEmail: string): string {
  const trimmed = rawEmail.trim().toLowerCase();
  const atIndex = trimmed.indexOf('@');
  if (atIndex === -1) return trimmed;

  let user = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    // Strip everything after '+'
    const plusIndex = user.indexOf('+');
    if (plusIndex !== -1) {
      user = user.slice(0, plusIndex);
    }
    // Remove dots
    user = user.replace(/\./g, '');
    return `${user}@gmail.com`;
  }

  // Generic provider subaddress stripping
  const plusIndex = user.indexOf('+');
  if (plusIndex !== -1) {
    user = user.slice(0, plusIndex);
  }

  return `${user}@${domain}`;
}

/**
 * Normalizes phone numbers to standard E.164 format (+[country][national_number])
 * Default country is India (+91) if omitted and 10 digits are provided.
 */
export function normalizePhone(rawPhone: string, defaultCountryCode = '91'): string {
  // Strip all non-digit characters except leading '+'
  let cleaned = rawPhone.trim().replace(/[\s\-\(\)\.]/g, '');

  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  } else if (cleaned.startsWith('00')) {
    cleaned = cleaned.slice(2);
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    // Leading trunk zero, e.g. 09876543210 -> 9876543210
    cleaned = cleaned.slice(1);
  }

  // If 10 digits and no country code was explicitly prefixed, apply default country code
  if (cleaned.length === 10) {
    cleaned = defaultCountryCode + cleaned;
  }

  return `+${cleaned}`;
}

/**
 * Extracts and normalizes LinkedIn username/slug from URL or handle
 */
export function normalizeLinkedInSlug(rawInput: string | null | undefined): string | null {
  if (!rawInput) return null;
  const trimmed = rawInput.trim();
  
  const match = trimmed.match(/linkedin\.com\/in\/([a-zA-Z0-9\-_%]+)/i);
  if (match && match[1]) {
    return match[1].replace(/\/$/, '').toLowerCase();
  }
  // If user provided just the raw handle/slug without URL
  if (!trimmed.includes('/') && !trimmed.includes('.')) {
    return trimmed.toLowerCase();
  }
  return trimmed.toLowerCase();
}

/**
 * Generates an SEO & URL friendly canonical slug for a candidate
 */
export function generateCandidateSlug(name: string, uuid: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-');
  const shortId = uuid.replace(/-/g, '').slice(0, 8);
  return `${base}-${shortId}`;
}

/**
 * Masks an email for recruiter view prior to contact reveal
 * e.g., "rahulkumar@gmail.com" -> "r***r@gmail.com"
 */
export function maskEmail(email: string): string {
  const atIndex = email.indexOf('@');
  if (atIndex <= 1) return '***@***.***';
  const name = email.slice(0, atIndex);
  const domain = email.slice(atIndex);
  if (name.length <= 2) return `${name[0]}*${domain}`;
  return `${name[0]}${'*'.repeat(Math.min(name.length - 2, 5))}${name[name.length - 1]}${domain}`;
}

/**
 * Masks a phone number for recruiter view prior to contact reveal
 * e.g., "+919876543210" -> "+91 98765 *****"
 */
export function maskPhone(phone: string): string {
  if (phone.length <= 6) return '*****';
  const prefix = phone.slice(0, phone.length - 5);
  return `${prefix}*****`;
}

/**
 * Non-overlapping employment duration calculation.
 * Merges overlapping date intervals to calculate the exact non-overlapping total experience in months.
 */
export interface ExperienceDateSpan {
  startDate: Date | string;
  endDate?: Date | string | null;
}

export function calculateTotalExperienceMonths(experiences: ExperienceDateSpan[]): number {
  if (!experiences || experiences.length === 0) return 0;

  // Convert to timestamp intervals
  const now = new Date();
  const intervals: { start: number; end: number }[] = experiences.map((exp) => {
    const start = new Date(exp.startDate).getTime();
    const end = exp.endDate ? new Date(exp.endDate).getTime() : now.getTime();
    return {
      start: Math.min(start, end),
      end: Math.max(start, end),
    };
  });

  // Sort intervals by start timestamp
  intervals.sort((a, b) => a.start - b.start);

  // Merge overlapping intervals
  const merged: { start: number; end: number }[] = [];
  for (const interval of intervals) {
    if (merged.length === 0) {
      merged.push({ ...interval });
    } else {
      const prev = merged[merged.length - 1];
      if (interval.start <= prev.end) {
        // Overlap: extend end date
        prev.end = Math.max(prev.end, interval.end);
      } else {
        merged.push({ ...interval });
      }
    }
  }

  // Calculate total non-overlapping months (approx 30.4375 days per month)
  const msInMonth = 30.4375 * 24 * 60 * 60 * 1000;
  let totalMonths = 0;
  for (const interval of merged) {
    const diff = interval.end - interval.start;
    totalMonths += Math.max(0, Math.round(diff / msInMonth));
  }

  return totalMonths;
}

/**
 * Calculates Candidate Quality Index (CQI) scored from 0 to 100
 */
export function calculateQualityScore(candidate: {
  hasCv: boolean;
  contacts?: { isVerified?: boolean; type: string }[];
  currentJobTitle?: string | null;
  currentCompany?: string | null;
  totalExperienceMonths?: number;
  skillsCount?: number;
  educationsCount?: number;
}): number {
  let score = 0;

  // Contact completeness (up to 30 pts)
  const hasEmail = candidate.contacts?.some((c) => c.type === 'EMAIL');
  const hasPhone = candidate.contacts?.some((c) => c.type.includes('PHONE') || c.type === 'WHATSAPP');
  if (hasEmail) score += 15;
  if (hasPhone) score += 15;

  // Career depth (up to 30 pts)
  if (candidate.currentJobTitle && candidate.currentCompany) score += 15;
  if ((candidate.totalExperienceMonths || 0) > 0) score += 15;

  // Skill breadth (up to 20 pts)
  if ((candidate.skillsCount || 0) >= 3) score += 20;
  else if ((candidate.skillsCount || 0) > 0) score += 10;

  // CV Availability (20 pts)
  if (candidate.hasCv) score += 20;

  return Math.min(100, score);
}
