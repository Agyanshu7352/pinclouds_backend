import { normalizeEmail, normalizeLinkedInSlug, normalizePhone } from '@/lib/identity/normalizer';

export interface SpreadsheetFieldDef {
  key: string;
  label: string;
  required?: boolean;
  core?: boolean;
  example: string;
  aliases: string[];
}

export const SPREADSHEET_FIELDS: SpreadsheetFieldDef[] = [
  // ── Mandatory fields (Phone Number is the primary key) ────────────────────
  {
    key: 'name',
    label: 'Candidate Name',
    required: true,
    core: true,
    example: 'Ahmad Suhaib',
    aliases: ['candidate name', 'name', 'full name', 'candidate', 'applicant name', 'employee name'],
  },
  {
    key: 'phone',
    label: 'Phone Number',
    required: true,
    core: true,
    example: '9986329023',
    aliases: [
      'phone number', 'phone', 'contact number', 'contact', 'mobile', 'mobile number',
      'mob', 'mob no', 'mobile no', 'whatsapp', 'whatsapp number',
      'ph no', 'telephone', 'tel', 'primary phone', 'contact no', 'contact no.',
      'cell', 'cell number',
    ],
  },
  // ── Optional fields ───────────────────────────────────────────────────────
  {
    key: 'email',
    label: 'Email ID',
    core: true,
    example: 'name@example.com',
    aliases: ['email id', 'email', 'mail', 'e-mail', 'email address'],
  },
  {
    key: 'currentRole',
    label: 'Current Job Title / Role',
    core: true,
    example: 'Software Engineer',
    aliases: ['current job title', 'job title', 'designation', 'current designation', 'role', 'current role', 'title', 'position'],
  },
  {
    key: 'totalExperienceYears',
    label: 'Total Work Experience',
    core: true,
    example: '6 Yrs 5 Months',
    aliases: ['total work experience', 'work experience', 'total experience', 'experience', 'exp', 'total exp', 'total experience years'],
  },
  {
    key: 'currentCompany',
    label: 'Current Company',
    core: true,
    example: 'Cisco Systems India',
    aliases: ['current company', 'company', 'organization', 'employer', 'current employer'],
  },
  {
    key: 'currentLocation',
    label: 'Current Location',
    core: true,
    example: 'Delhi',
    aliases: ['current location', 'location', 'current city', 'city', 'present location'],
  },
  {
    key: 'skills',
    label: 'Key Skills',
    core: true,
    example: 'React, Node.js, SQL',
    aliases: ['skills', 'key skills', 'technologies', 'skill set', 'primary skills'],
  },
  {
    key: 'profileUrl',
    label: 'LinkedIn / Profile URL',
    example: 'https://linkedin.com/in/example',
    aliases: ['linkedin', 'linkedin url', 'profile url', 'profile link', 'url'],
  },
  {
    key: 'currentSalary',
    label: 'Current Annual Salary',
    example: 'Rs. 8.65 Lacs',
    aliases: ['current annual salary', 'annual salary', 'salary', 'ctc', 'current ctc', 'remuneration'],
  },
  {
    key: 'noticePeriod',
    label: 'Notice Period',
    example: '4 weeks',
    aliases: ['notice period', 'notice', 'availability'],
  },
  {
    key: 'highestEducation',
    label: 'Highest Education Level',
    example: 'B.Tech / MBA',
    aliases: ['highest education level', 'highest education', 'education', 'degree', 'qualification', 'highest degree'],
  },
  {
    key: 'highestEducationStream',
    label: 'Highest Education Stream',
    example: 'Computer Science',
    aliases: ['highest education stream', 'education stream', 'stream', 'field of study', 'specialization', 'branch'],
  },
  {
    key: 'highestEducationInstitute',
    label: 'Education Institute',
    example: 'IIT Delhi',
    aliases: ['highest education institute', 'institute', 'college', 'university', 'school', 'institution'],
  },
  {
    key: 'yearOfPassing',
    label: 'Year of Passing',
    example: '2021',
    aliases: ['year of passing', 'passing year', 'pass out year', 'yop', 'year'],
  },
  {
    key: 'currentFunction',
    label: 'Current Functional Area',
    example: 'Engineering',
    aliases: ['current functional area', 'functional area', 'function', 'department', 'area'],
  },
  {
    key: 'currentIndustry',
    label: 'Current Industry',
    example: 'IT - Software',
    aliases: ['current industry', 'industry', 'sector', 'business area'],
  },
  {
    key: 'preferredLocation',
    label: 'Preferred Location',
    example: 'Bengaluru, Pune',
    aliases: ['preferred location', 'pref location', 'preferred city', 'preferred locations'],
  },
  {
    key: 'dob',
    label: 'DOB / Date of Birth',
    example: '25 Feb 1995',
    aliases: ['dob', 'date of birth', 'birth date', 'birthdate'],
  },
  {
    key: 'gender',
    label: 'Gender',
    example: 'Male / Female',
    aliases: ['gender', 'sex'],
  },
  {
    key: 'courseType',
    label: 'Course / Employment Type',
    example: 'Full Time',
    aliases: ['highest education course type', 'course type', 'employment type'],
  },
  {
    key: 'note',
    label: 'Note / Remarks',
    example: 'Active profile',
    aliases: ['note', 'notes', 'remarks', 'comment', 'last modified date', 'last active date'],
  },
];

const PLACEHOLDER_STRINGS = new Set([
  'hidden', 'n/a', 'na', 'none', 'null', 'undefined',
  'not specified', 'not provided', '-', 'na', 'nil',
]);

/** Clean cell strings, returning empty string for placeholder values. */
export function cleanCellText(raw: unknown): string {
  const s = String(raw ?? '').trim();
  if (!s || PLACEHOLDER_STRINGS.has(s.toLowerCase())) return '';
  return s;
}

/** Extract candidate name and optional URL from Markdown links like `[Name](https://...)`. */
export function cleanCandidateName(raw: string): { name: string; profileUrl?: string } {
  const trimmed = cleanCellText(raw);
  if (!trimmed) return { name: '' };
  const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (mdMatch) {
    return { name: mdMatch[1].trim(), profileUrl: mdMatch[2].trim() };
  }
  return { name: trimmed };
}

/** Parse experience values such as `"6 Yrs 5 Months"`, `"8 Yrs 0 Month"`, or `4.5`. */
export function parseExperienceYears(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return Math.min(80, val);
  const str = String(val).trim();
  if (!str) return null;
  const yrsMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:yr|year)s?/i);
  const monthsMatch = str.match(/(\d+)\s*(?:month|mo)s?/i);
  if (!yrsMatch && !monthsMatch) {
    const floatVal = parseFloat(str.replace(/[^0-9.]/g, ''));
    return Number.isFinite(floatVal) && floatVal >= 0 ? Math.min(80, Math.round(floatVal * 10) / 10) : null;
  }
  const yrs = yrsMatch ? parseFloat(yrsMatch[1]) : 0;
  const months = monthsMatch ? parseInt(monthsMatch[1], 10) : 0;
  return Math.min(80, Math.round((yrs + months / 12) * 10) / 10);
}

function cleanHeaderToken(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Map spreadsheet column headers to PinClouds fields using exact and alias matching. */
export function autoMapSpreadsheetHeaders(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const nonEmptyHeaders = headers.filter(Boolean);

  for (const field of SPREADSHEET_FIELDS) {
    const labelClean = cleanHeaderToken(field.label);
    const keyClean = cleanHeaderToken(field.key);

    let matched = nonEmptyHeaders.find((h) => {
      const hClean = cleanHeaderToken(h);
      return hClean === labelClean || hClean === keyClean;
    });

    if (!matched) {
      matched = nonEmptyHeaders.find((h) => {
        const hClean = cleanHeaderToken(h);
        return field.aliases.some((alias) => cleanHeaderToken(alias) === hClean);
      });
    }

    if (!matched) {
      matched = nonEmptyHeaders.find((h) => {
        const hClean = cleanHeaderToken(h);
        return field.aliases.some((alias) => {
          const aliasClean = cleanHeaderToken(alias);
          return aliasClean.length >= 4 && (hClean.includes(aliasClean) || aliasClean.includes(hClean));
        });
      });
    }

    if (matched) mapping[field.key] = matched;
  }

  return mapping;
}

/** Extract headers (scanning top banner rows) and non-empty rows from a sheet matrix. */
export function extractSheetTable(matrix: unknown[][]): {
  headers: string[];
  rows: unknown[][];
  headerRowIndex: number;
} {
  if (!matrix || matrix.length === 0) {
    return { headers: [], rows: [], headerRowIndex: 0 };
  }

  const scanLimit = Math.min(10, matrix.length);
  let headerRowIndex = 0;
  for (let i = 0; i < scanLimit; i++) {
    const row = Array.isArray(matrix[i]) ? matrix[i] : [];
    const nonEmptyCount = row.filter((cell) => String(cell ?? '').trim() !== '').length;
    if (nonEmptyCount >= 2) {
      headerRowIndex = i;
      break;
    }
    if (nonEmptyCount === 1 && headerRowIndex === 0) {
      headerRowIndex = i;
    }
  }

  const rawHeaderRow = Array.isArray(matrix[headerRowIndex]) ? matrix[headerRowIndex] : [];
  const headers = Array.from(rawHeaderRow, (h) => String(h ?? '').trim());
  const rows = matrix
    .slice(headerRowIndex + 1)
    .filter((r) => Array.isArray(r) && r.some((cell) => String(cell ?? '').trim() !== ''));

  return { headers, rows, headerRowIndex };
}

export async function parseSpreadsheetFile(
  data: ArrayBuffer | Uint8Array
): Promise<{ headers: string[]; rows: unknown[][]; headerRowIndex: number; sheetName: string }> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(data instanceof ArrayBuffer ? new Uint8Array(data) : data, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [], headerRowIndex: 0, sheetName: '' };
  const worksheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 });
  const { headers, rows, headerRowIndex } = extractSheetTable(matrix);
  return { headers, rows, headerRowIndex, sheetName };
}

export async function parsePastedSpreadsheetText(
  rawText: string
): Promise<{ headers: string[]; rows: unknown[][]; headerRowIndex: number }> {
  const trimmed = rawText.trim();
  if (!trimmed) return { headers: [], rows: [], headerRowIndex: 0 };
  const XLSX = await import('xlsx');
  const firstLine = trimmed.split(/\r?\n/)[0] || '';
  const workbook = XLSX.read(trimmed, {
    type: 'string',
    FS: firstLine.includes('\t') ? '\t' : undefined,
  });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) return { headers: [], rows: [], headerRowIndex: 0 };
  const worksheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1 });
  const { headers, rows, headerRowIndex } = extractSheetTable(matrix);
  return { headers, rows, headerRowIndex };
}

export type RejectionReason =
  | 'Missing candidate name'
  | 'Missing phone number'
  | 'Invalid phone format'
  | 'Duplicate phone in file';

export interface ParsedSpreadsheetCandidate {
  rowNumber: number;
  name: string;
  email: string;
  /** Raw phone cell text */
  phone: string;
  /** Normalized E.164 phone — the primary key */
  phoneE164: string;
  role: string;
  experience: number | null;
  location: string;
  company: string;
  salary: string;
  noticePeriod: string;
  currentFunction: string;
  currentIndustry: string;
  highestEducation: string;
  highestEducationStream: string;
  highestEducationInstitute: string;
  yearOfPassing: string;
  skills: string;
  profileUrl?: string;
  note: string;
}

export interface InvalidSpreadsheetRow extends Omit<ParsedSpreadsheetCandidate, 'phoneE164'> {
  phoneE164: string;
  error: RejectionReason;
}

export interface MappedSpreadsheetSummary {
  totalRows: number;
  /** Rows that WILL be imported (name + valid phone present, not duplicate in file) */
  records: ParsedSpreadsheetCandidate[];
  /** Rows that will NOT be imported — with reason */
  invalidRows: InvalidSpreadsheetRow[];
  /** Count of rows rejected because the same PHONE_E164 already appeared earlier in the file */
  duplicatePhoneInFileCount: number;
  /** @deprecated use invalidRows.length */
  duplicateInFileCount: number;
  preview: ParsedSpreadsheetCandidate[];
}

export function buildMappedSpreadsheetRecords(
  headers: string[],
  rawRows: unknown[][],
  columnMapping: Record<string, string>,
  headerRowOffset = 2
): MappedSpreadsheetSummary {
  const colIndex = (fieldKey: string) =>
    columnMapping[fieldKey] ? headers.indexOf(columnMapping[fieldKey]) : -1;

  const idx = {
    name:      colIndex('name'),
    email:     colIndex('email'),
    phone:     colIndex('phone'),
    role:      colIndex('currentRole'),
    exp:       colIndex('totalExperienceYears'),
    loc:       colIndex('currentLocation'),
    company:   colIndex('currentCompany'),
    salary:    colIndex('currentSalary'),
    notice:    colIndex('noticePeriod'),
    func:      colIndex('currentFunction'),
    ind:       colIndex('currentIndustry'),
    edu:       colIndex('highestEducation'),
    stream:    colIndex('highestEducationStream'),
    inst:      colIndex('highestEducationInstitute'),
    yop:       colIndex('yearOfPassing'),
    skills:    colIndex('skills'),
    profileUrl:colIndex('profileUrl'),
    note:      colIndex('note'),
  };

  const cell = (row: unknown[], col: number) => (col !== -1 ? cleanCellText(row[col]) : '');

  const records: ParsedSpreadsheetCandidate[] = [];
  const invalidRows: InvalidSpreadsheetRow[] = [];
  // Dedup strictly by PHONE_E164 within the file
  const seenPhones = new Map<string, number>(); // phoneE164 → first rowNumber
  let duplicatePhoneInFileCount = 0;

  rawRows.forEach((row, i) => {
    const rowNumber = i + headerRowOffset;

    // ── Validate Name ────────────────────────────────────────────────────────
    const rawName = idx.name !== -1 ? cleanCellText(row[idx.name]) : '';
    const { name: cleanedName, profileUrl: mdUrl } = rawName
      ? cleanCandidateName(rawName)
      : { name: '', profileUrl: undefined };

    const isHeaderRow = cleanedName.toLowerCase() === 'sno' || cleanedName.toLowerCase() === '#';

    // ── Build the base record (used both for valid rows and rejected rows) ───
    const rawPhone = idx.phone !== -1 ? cleanCellText(row[idx.phone]) : '';
    const phoneE164 = normalizePhone(rawPhone) ?? '';
    const profileUrl = mdUrl || cell(row, idx.profileUrl) || undefined;

    const baseRecord = {
      rowNumber,
      name: cleanedName,
      email: cell(row, idx.email).toLowerCase(),
      phone: rawPhone,
      phoneE164,
      role: cell(row, idx.role),
      experience: idx.exp !== -1 ? parseExperienceYears(row[idx.exp]) : null,
      location: cell(row, idx.loc),
      company: cell(row, idx.company),
      salary: cell(row, idx.salary),
      noticePeriod: cell(row, idx.notice),
      currentFunction: cell(row, idx.func),
      currentIndustry: cell(row, idx.ind),
      highestEducation: cell(row, idx.edu),
      highestEducationStream: cell(row, idx.stream),
      highestEducationInstitute: cell(row, idx.inst),
      yearOfPassing: cell(row, idx.yop),
      skills: cell(row, idx.skills),
      profileUrl,
      note: cell(row, idx.note),
    };

    // Skip phantom header rows that SheetJS sometimes repeats
    if (isHeaderRow) return;

    // ── Mandatory field: Name ────────────────────────────────────────────────
    if (!cleanedName) {
      invalidRows.push({ ...baseRecord, error: 'Missing candidate name' });
      return;
    }

    // ── Mandatory field: Phone ───────────────────────────────────────────────
    if (!rawPhone) {
      invalidRows.push({ ...baseRecord, error: 'Missing phone number' });
      return;
    }
    if (!phoneE164) {
      invalidRows.push({ ...baseRecord, error: 'Invalid phone format' });
      return;
    }

    // ── Dedup within file by PHONE_E164 (phone is the primary key) ───────────
    if (seenPhones.has(phoneE164)) {
      duplicatePhoneInFileCount++;
      invalidRows.push({ ...baseRecord, error: 'Duplicate phone in file' });
      return;
    }
    seenPhones.set(phoneE164, rowNumber);

    records.push(baseRecord);
  });

  return {
    totalRows: rawRows.length,
    records,
    invalidRows,
    duplicatePhoneInFileCount,
    duplicateInFileCount: duplicatePhoneInFileCount,
    preview: records.slice(0, 6),
  };
}
