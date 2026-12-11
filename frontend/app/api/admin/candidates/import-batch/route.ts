import { createHash, randomUUID } from 'node:crypto';
import { dbQuery, withIngestionTransaction } from '@/lib/db/postgres';
import { isUuid } from '@/lib/auth/sessionResolver';
import { groupRows } from '@/lib/ingestion/spreadsheetBatches';
import { InputError, readJson } from '@/lib/auth/requestBody';
import { guardRoute } from '@/lib/auth/routeGuard';
import { NextRequest, NextResponse } from 'next/server';
import {
  createCV,
  enrichExistingCandidateBlankFields,
  findDuplicateCandidate,
  flagPotentialDuplicateCandidate,
  recordImportJobSummary,
} from '@/lib/repository';
import { resolveRequestActor } from '@/lib/auth/sessionResolver';
import {
  computeBatchIdentityKeys,
  normalizeEmail,
  normalizeLinkedInSlug,
  normalizePhone,
} from '@/lib/identity/normalizer';
import { CVRecord } from '@/lib/types/cv';

interface NormalizedImportRow {
  rowNumber: number;
  cleanedName: string;
  profileUrl?: string;
  email: string | null;
  phone: string | null;
  role: string;
  cleanCompany: string | null;
  city: string | null;
  stateRegion: string | null;
  experienceYears: number;
  salary: string | null;
  noticePeriod: string | null;
  skills: string[];
  education: CVRecord['education'];
  rawItem: any;
  strictKeys: string[];
  allKeys: string[];
}

function cleanCandidateName(raw: string): { name: string; profileUrl?: string } {
  if (!raw) return { name: 'Unnamed Candidate' };
  const trimmed = raw.trim();
  const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (mdMatch) {
    return { name: mdMatch[1].trim(), profileUrl: mdMatch[2].trim() };
  }
  return { name: trimmed };
}

function parseExperienceYears(val: any): number {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const str = String(val).trim();
  const yrsMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:yr|year)s?/i);
  const monthsMatch = str.match(/(\d+)\s*(?:month|mo)s?/i);
  const yrs = yrsMatch ? parseFloat(yrsMatch[1]) : 0;
  const months = monthsMatch ? parseInt(monthsMatch[1], 10) : 0;
  if (!yrsMatch && !monthsMatch) {
    const floatVal = parseFloat(str.replace(/[^0-9.]/g, ''));
    return isNaN(floatVal) ? 0 : floatVal;
  }
  return Math.round((yrs + months / 12) * 10) / 10;
}

function deriveSkills(role: string, functionalArea: string, stream?: string): string[] {
  const skillsSet = new Set<string>();
  const text = `${role} ${functionalArea} ${stream || ''}`.toLowerCase();

  if (text.includes('recruit') || text.includes('talent acquisition') || text.includes('ta')) {
    ['Recruitment', 'Talent Acquisition', 'Sourcing', 'Screening', 'Interviewing', 'Candidate Management'].forEach((s) =>
      skillsSet.add(s)
    );
  }
  if (text.includes('hr') || text.includes('human resource') || text.includes('talent management')) {
    ['HR Operations', 'Employee Relations', 'HR Management', 'Compliance', 'Talent Management'].forEach((s) =>
      skillsSet.add(s)
    );
  }
  if (text.includes('software') || text.includes('developer') || text.includes('engineer')) {
    ['Software Development', 'Problem Solving', 'Git', 'Agile'].forEach((s) => skillsSet.add(s));
  }
  if (text.includes('analyst') || text.includes('development')) {
    ['Analytical Skills', 'Performance Management', 'Reporting'].forEach((s) => skillsSet.add(s));
  }

  if (skillsSet.size === 0) {
    ['Professional Experience', 'Communication', 'Industry Knowledge'].forEach((s) =>
      skillsSet.add(s)
    );
  }

  return Array.from(skillsSet);
}

function parseRow(item: any, idx: number): NormalizedImportRow {
  const { name: cleanedName, profileUrl: mdUrl } = cleanCandidateName(
    item.name || item.fullName || 'Candidate'
  );
  const profileUrl =
    mdUrl || (typeof item.profileUrl === 'string' && item.profileUrl.trim() ? item.profileUrl.trim() : undefined);

  const rawEmail = String(item.email || '').trim().toLowerCase();
  const isValidEmail = rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) && rawEmail !== 'hidden';
  const email = isValidEmail ? rawEmail : null;

  const rawPhone = String(item.phone || item.contactNumber || '').trim();
  const normPhone = normalizePhone(rawPhone);
  const phone = normPhone ? rawPhone : null;

  const experienceYears = parseExperienceYears(
    item.experience || item.totalExperienceYears || item.totalWorkExperience
  );
  const role = String(item.role || item.currentRole || item.currentJobTitle || 'Professional').trim();
  const functionArea = String(item.currentFunction || item.currentFunctionalArea || '').trim();
  const company = String(item.company || item.currentCompany || '').trim();
  const cleanCompany = !company || company.toLowerCase() === 'hidden' ? null : company;
  const location = String(item.location || item.currentLocation || '').trim();
  const city = location ? location.split(',')[0]?.trim() || null : null;
  const stateRegion = location.includes(',') ? location.split(',')[1]?.trim() || null : null;
  const salary = String(item.salary || item.currentSalary || item.currentAnnualSalary || '').trim() || null;
  const noticePeriod = String(item.noticePeriod || '').trim() || null;

  let skills: string[] = [];
  if (Array.isArray(item.skills) && item.skills.length > 0) {
    skills = item.skills.map((s: any) => String(s).trim()).filter(Boolean);
  } else if (typeof item.skills === 'string' && item.skills.trim()) {
    skills = item.skills
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
  } else {
    skills = deriveSkills(role, functionArea, item.highestEducationStream);
  }

  const education: CVRecord['education'] = [];
  if (item.highestEducation || item.highestEducationLevel || item.highestEducationInstitute) {
    education.push({
      degree: item.highestEducation || item.highestEducationLevel || undefined,
      field: item.highestEducationStream || undefined,
      institution: item.highestEducationInstitute || undefined,
      year: item.yearOfPassing ? String(item.yearOfPassing) : undefined,
    });
  }

  const strictKeys: string[] = [];
  const normEmail = normalizeEmail(email);
  if (normEmail) strictKeys.push(`EMAIL:${normEmail}`);
  if (normPhone) strictKeys.push(`PHONE_E164:${normPhone}`);
  const slug = normalizeLinkedInSlug(profileUrl);
  if (slug) strictKeys.push(`LINKEDIN_SLUG:${slug}`);

  const allKeys = computeBatchIdentityKeys({
    fullName: cleanedName,
    email,
    phone,
    linkedinUrl: profileUrl,
    city,
    company: cleanCompany,
  });

  return {
    rowNumber: typeof item.rowNumber === 'number' ? item.rowNumber : idx + 1,
    cleanedName,
    profileUrl,
    email,
    phone,
    role,
    cleanCompany,
    city,
    stateRegion,
    experienceYears,
    salary,
    noticePeriod,
    skills,
    education,
    rawItem: item,
    strictKeys,
    allKeys,
  };
}

function coalesceBucketRows(rows: NormalizedImportRow[]): NormalizedImportRow {
  const base = { ...rows[0] };
  const skillSet = new Set<string>(base.skills);

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!base.email && r.email) base.email = r.email;
    if (!base.phone && r.phone) base.phone = r.phone;
    if (!base.profileUrl && r.profileUrl) base.profileUrl = r.profileUrl;
    if ((!base.role || base.role === 'Professional') && r.role && r.role !== 'Professional') {
      base.role = r.role;
    }
    if (!base.cleanCompany && r.cleanCompany) base.cleanCompany = r.cleanCompany;
    if (!base.city && r.city) {
      base.city = r.city;
      base.stateRegion = base.stateRegion || r.stateRegion;
    }
    if (!base.salary && r.salary) base.salary = r.salary;
    if (!base.noticePeriod && r.noticePeriod) base.noticePeriod = r.noticePeriod;
    if (r.experienceYears > base.experienceYears) base.experienceYears = r.experienceYears;
    if (base.education.length === 0 && r.education.length > 0) base.education = r.education;
    for (const s of r.skills) skillSet.add(s);
  }

  base.skills = Array.from(skillSet);
  return base;
}

export async function POST(req: NextRequest) {
  const denied = await guardRoute(req, "admin");
  if (denied) return denied;
  try {
    const body = await readJson(req, 4 * 1024 * 1024);
    const {
      records,
      originalFileName = 'candidates_import.xlsx',
      dedupStrategy = 'SKIP_EXISTING',
    } = body as {
      records: any[];
      originalFileName?: string;
      dedupStrategy?: 'SKIP_EXISTING' | 'UPDATE_BLANK_FIELDS';
    };

    if (!Array.isArray(records) || records.length === 0 || records.length > 5000) {
      return NextResponse.json({ error: 'Provide between 1 and 5000 records per request' }, { status: 400 });
    }

    const actor = await resolveRequestActor(req);

    // Step 1: Intra-file consolidation (collapses 10-100 duplicate rows of the same student cleanly)
    if (records.some(row => !row || typeof (row.name || row.fullName) !== 'string' || !(row.name || row.fullName).trim())) {
      throw new InputError('Each row requires a candidate name');
    }
    const parsedRows = records.map((r, idx) => parseRow(r, idx));
    const buckets = groupRows(parsedRows, row => row.allKeys);

    if (body.batchId !== undefined && (!isUuid(body.batchId) || body.summaryOnly !== true)) {
      throw new InputError('Invalid spreadsheet batch identifier');
    }
    const jobId = body.batchId || randomUUID();
    const digest = createHash('sha256').update(JSON.stringify([originalFileName, dedupStrategy, records])).digest('hex');
    const keys = [jobId, ...parsedRows.flatMap(row => row.allKeys)];
    const result = await withIngestionTransaction(keys, async () => {
      if (body.batchId) {
        const prior = await dbQuery('SELECT validation_summary, created_by_id FROM public.import_jobs WHERE id = $1', [jobId]);
        if (prior.rowCount) {
          const { validation_summary: saved, created_by_id } = prior.rows[0];
          if (saved?.digest !== digest || created_by_id !== actor.userId) throw new InputError('Batch identifier already in use', 409);
          const { digest: _digest, ...counts } = saved;
          return counts;
        }
      }
      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let duplicateCount = 0;
      const failedCount = 0;
      const createdRecords: CVRecord[] = [];
      const importAuditRows: Array<{
        rowNumber: number;
        rawPayload: any;
        status: string;
        candidateId?: string | null;
        errorMessage?: string | null;
      }> = [];

      // Step 2: Process each unique student bucket against live Supabase fingerprints & contacts
      for (const bucketRows of buckets) {
        const intraFileDupRows = bucketRows.slice(1);
        const consolidated =
          dedupStrategy === 'UPDATE_BLANK_FIELDS'
            ? coalesceBucketRows(bucketRows)
            : bucketRows[0];

        if (intraFileDupRows.length > 0) {
          duplicateCount += intraFileDupRows.length;
          if (dedupStrategy === 'SKIP_EXISTING') {
            skippedCount += intraFileDupRows.length;
          }
          for (const dup of intraFileDupRows) {
            importAuditRows.push({
              rowNumber: dup.rowNumber,
              rawPayload: dup.rawItem,
              status: dedupStrategy === 'UPDATE_BLANK_FIELDS' ? 'COALESCED_IN_BATCH' : 'DUPLICATE_SKIPPED',
              errorMessage:
                dedupStrategy === 'UPDATE_BLANK_FIELDS'
                  ? 'Merged non-blank attributes into consolidated batch student record.'
                  : 'Duplicate student row within spreadsheet; skipped.',
            });
          }
        }

        const existingMatch = await findDuplicateCandidate({
          email: consolidated.email,
          phone: consolidated.phone,
          linkedinUrl: consolidated.profileUrl,
          fullName: consolidated.cleanedName,
          city: consolidated.city,
          company: consolidated.cleanCompany,
        });

        // Strict identity collision in Supabase
        if (existingMatch && existingMatch.matchType === 'strict_identity') {
          duplicateCount++;
          if (dedupStrategy === 'SKIP_EXISTING') {
            skippedCount++;
            importAuditRows.push({
              rowNumber: consolidated.rowNumber,
              rawPayload: consolidated.rawItem,
              status: 'DUPLICATE_SKIPPED',
              candidateId: existingMatch.candidate.id,
              errorMessage: `Matched existing student by ${existingMatch.matchedBy}; skipped.`,
            });
            continue;
          }

          // UPDATE_BLANK_FIELDS: fill missing attributes on the existing canonical student
          const { cv: updatedCv, updatedFields } = await enrichExistingCandidateBlankFields(
            existingMatch.candidate.id,
            {
              designation: consolidated.role,
              current_company: consolidated.cleanCompany,
              city: consolidated.city,
              state_region: consolidated.stateRegion,
              experience_years: consolidated.experienceYears,
              skills: consolidated.skills,
              email: consolidated.email,
              phone: consolidated.phone,
              salary: consolidated.salary,
              notice_period: consolidated.noticePeriod,
              profile_url: consolidated.profileUrl,
              education: consolidated.education,
            }
          );

          updatedCount++;
          createdRecords.push(updatedCv);
          importAuditRows.push({
            rowNumber: consolidated.rowNumber,
            rawPayload: consolidated.rawItem,
            status: 'UPDATED_EXISTING',
            candidateId: updatedCv.id,
            errorMessage:
              updatedFields.length > 0
                ? `Enriched blank fields (${updatedFields.join(', ')}) on existing student.`
                : 'Existing student verified; no new blank fields to fill.',
          });
          continue;
        }

        // Create 1 consolidated student profile (and flag soft namesake collision if needed)
        const locationStr = consolidated.city
          ? `${consolidated.city}${consolidated.stateRegion ? `, ${consolidated.stateRegion}` : ''}`
          : 'India';

        const newRecord = await createCV({
          file_storage_path: '',
          original_file_name: originalFileName,
          mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          file_size_bytes: 0,
          full_name: consolidated.cleanedName,
          designation_original: consolidated.role,
          designation_normalized: consolidated.role,
          city: consolidated.city || 'India',
          state_region: consolidated.stateRegion,
          country: 'India',
          experience_years: consolidated.experienceYears,
          skills: consolidated.skills,
          education: consolidated.education,
          current_company: consolidated.cleanCompany,
          previous_companies: [],
          extracted_text: `Candidate Profile: ${consolidated.cleanedName}\nRole: ${consolidated.role}\nExperience: ${consolidated.experienceYears} Yrs\nCompany: ${consolidated.cleanCompany || ''}\nLocation: ${locationStr}\nSalary: ${consolidated.salary || ''}\nNotice Period: ${consolidated.noticePeriod || ''}\nEducation: ${consolidated.education.map((e) => `${e.degree || ''} ${e.institution || ''}`).join(', ')}${consolidated.profileUrl ? `\nProfile URL: ${consolidated.profileUrl}` : ''}`,
          processing_status: 'completed',
          parser_confidence: {
            full_name: 1.0,
            designation_normalized: 0.95,
            experience_years: 0.95,
          },
          source: 'excel_import',
          has_cv: false,
          cv_status: 'NOT_AVAILABLE',
          email: consolidated.email,
          phone: consolidated.phone,
          salary: consolidated.salary,
          notice_period: consolidated.noticePeriod,
          profile_url: consolidated.profileUrl || null,
        });

        if (existingMatch && existingMatch.matchType === 'soft_name_match') {
          await flagPotentialDuplicateCandidate(
            newRecord.id,
            existingMatch.candidate.id,
            75,
            {
              matchedBy: existingMatch.matchedBy,
              fullName: consolidated.cleanedName,
              city: consolidated.city,
              source: 'excel_import',
            }
          );
        }

        createdRecords.push(newRecord);
        createdCount++;
        importAuditRows.push({
          rowNumber: consolidated.rowNumber,
          rawPayload: consolidated.rawItem,
          status: 'SUCCESS',
          candidateId: newRecord.id,
        });
      }

      const summary = { success: true, total: records.length, createdCount, updatedCount, skippedCount, duplicateCount, failedCount };
      await recordImportJobSummary({
        jobId, summary: { digest, ...summary },
        sourceType: 'EXCEL_UPLOAD',
        originalFilename: originalFileName,
        dedupStrategy,
        createdByUserId: actor.userId,
        totalRows: records.length,
        successfulRows: createdCount + updatedCount,
        duplicateRows: duplicateCount,
        skippedRows: skippedCount,
        failedRows: failedCount,
        rows: importAuditRows,
      });

      return { ...summary, records: body.summaryOnly ? undefined : createdRecords };
    });
    return NextResponse.json(result);
  } catch (error: any) {
    if (error instanceof InputError) return error.response();
    console.error('Import batch API error:', error);
    return NextResponse.json(
      { error: 'Failed to import candidate batch' },
      { status: 500 }
    );
  }
}
