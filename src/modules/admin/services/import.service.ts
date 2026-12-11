// ============================================================================
// Pinclouds — Bulk Candidate Import Service (PROMPT 08)
// 5-Phase Asynchronous Ingestion, Validation, Matching & Idempotent Ingestion
// ============================================================================

import crypto from 'crypto';
import * as XLSX from 'xlsx';
import { prisma } from '../../../config/database';
import { AppError } from '../../../middleware/errorHandler';
import { createAuditLog } from '../../../utils/audit';
import { normalizeEmail, normalizePhone } from '../../../utils/candidateNormalizer';

export interface CreateImportJobInput {
  sourceType: 'CSV' | 'EXCEL' | 'ZIP_ARCHIVE' | 'API_CONNECTOR';
  originalFilename: string;
  storagePath: string;
  createdById: string;
}

export interface CandidateImportRow {
  fullName: string;
  email?: string;
  phone?: string;
  currentJobTitle?: string;
  currentCompany?: string;
  currentCity?: string;
  currentState?: string;
  totalExperienceMonths?: number;
  skills?: string[] | string;
  dob?: string | Date;
  gender?: string;
  noticePeriod?: string;
  currentSalary?: string;
  currentFunction?: string;
  currentIndustry?: string;
  yearsInCurrentCompany?: number;
  highestEducation?: string;
  highestEducationInstitute?: string;
  yearOfPassing?: number;
  employmentType?: string;
  note?: string;
  raw?: Record<string, any>;
}

export interface ExecuteImportOptions {
  dedupStrategy?: 'SKIP_EXISTING' | 'OVERWRITE_EXISTING' | 'UPDATE_BLANK_FIELDS' | 'CREATE_DUPLICATE_FLAG';
  fieldMappings?: Record<string, string>;
  rows: CandidateImportRow[];
  adminId: string;
  adminIp?: string;
}

export class ImportService {
  /**
   * Generate official candidate import template in .xlsx format
   */
  generateTemplateBuffer(): Buffer {
    const wb = XLSX.utils.book_new();
    const headers = [
      'Sno',
      'Candidate Name',
      'DOB',
      'Email ID',
      'Contact Number',
      'Current Location',
      'Preferred Location',
      'Gender',
      'Total Work Experience',
      'Current Annual Salary',
      'Current Role',
      'Current Function',
      'Current Industry',
      'Current Company',
      'Years in Current Company',
      'Notice Period',
      'Highest Education',
      'Highest Education Type',
      'Highest Education Institute',
      'Year Of Passing',
      'Highest Employment Type',
      'Skills',
      'Note',
    ];

    const sampleRows = [
      [
        1,
        'Rahul Kumar',
        '1996-06-12',
        'rahul.kumar@example.com',
        '+91 9876543210',
        'Kolkata',
        'Bengaluru, Remote',
        'Male',
        '4.5 Years',
        '12,00,000',
        'React Developer',
        'Engineering',
        'Information Technology',
        'TechCorp Global',
        '2.5',
        '30 Days',
        'B.Tech Computer Science',
        'Full-Time',
        'Jadavpur University',
        2020,
        'Permanent',
        'React, Next.js, TypeScript, Tailwind CSS',
        'Strong frontend engineer with modern React experience',
      ],
      [
        2,
        'Priya Sharma',
        '1995-03-24',
        'priya.sharma@example.com',
        '+91 9812345678',
        'Bengaluru',
        'Hyderabad, Pune',
        'Female',
        '6 Years',
        '18,50,000',
        'Full Stack Engineer',
        'Product Engineering',
        'SaaS Software',
        'CloudScale Systems',
        '3.0',
        '15 Days',
        'M.Tech Software Engineering',
        'Full-Time',
        'IIIT Bangalore',
        2018,
        'Permanent',
        'Python, FastAPI, PostgreSQL, Docker, AWS',
        'High-scale backend & microservices specialist',
      ],
    ];

    const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
    ws['!cols'] = headers.map(() => ({ wch: 22 }));
    XLSX.utils.book_append_sheet(wb, ws, 'Candidates');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  }

  /**
   * Parse uploaded Excel (.xlsx, .xls) or CSV buffer, extract headers, and generate smart mappings
   */
  parseUploadedFile(buffer: Buffer, _originalFilename: string) {
    let wb: XLSX.WorkBook;
    try {
      wb = XLSX.read(buffer, { type: 'buffer' });
    } catch (err: any) {
      throw new AppError(400, `Failed to parse file: ${err.message}. Please upload a valid .xlsx, .xls, or .csv spreadsheet.`);
    }

    const firstSheetName = wb.SheetNames[0];
    if (!firstSheetName) {
      throw new AppError(400, 'The spreadsheet contains no sheets.');
    }

    const ws = wb.Sheets[firstSheetName];
    const rawRows: Record<string, any>[] = XLSX.utils.sheet_to_json(ws, { defval: '' });

    if (rawRows.length === 0) {
      throw new AppError(400, 'The uploaded spreadsheet contains no rows.');
    }

    const headers = Object.keys(rawRows[0] || {});

    // Smart Column Matching
    const suggestedMappings: Record<string, string> = {};
    for (const header of headers) {
      const hClean = header.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      if (hClean.includes('candidatename') || hClean === 'name' || hClean === 'fullname') {
        suggestedMappings[header] = 'fullName';
      } else if (hClean.includes('email') || hClean === 'emailid') {
        suggestedMappings[header] = 'email';
      } else if (hClean.includes('contact') || hClean.includes('phone') || hClean.includes('mobile')) {
        suggestedMappings[header] = 'phone';
      } else if (hClean === 'currentlocation' || hClean === 'location' || hClean === 'city' || hClean === 'currentcity') {
        suggestedMappings[header] = 'currentCity';
      } else if (hClean.includes('preferredlocation')) {
        suggestedMappings[header] = 'preferredLocations';
      } else if (hClean.includes('currentrole') || hClean.includes('designation') || hClean.includes('role') || hClean.includes('jobtitle')) {
        suggestedMappings[header] = 'currentJobTitle';
      } else if (hClean.includes('currentcompany') || hClean === 'company') {
        suggestedMappings[header] = 'currentCompany';
      } else if (hClean.includes('experience') || hClean === 'totalexp' || hClean === 'exp') {
        suggestedMappings[header] = 'totalExperienceMonths';
      } else if (hClean.includes('salary') || hClean.includes('ctc')) {
        suggestedMappings[header] = 'currentSalary';
      } else if (hClean.includes('dob') || hClean.includes('birth')) {
        suggestedMappings[header] = 'dob';
      } else if (hClean.includes('gender') || hClean === 'sex') {
        suggestedMappings[header] = 'gender';
      } else if (hClean.includes('noticeperiod') || hClean.includes('notice')) {
        suggestedMappings[header] = 'noticePeriod';
      } else if (hClean.includes('currentfunction') || hClean === 'function') {
        suggestedMappings[header] = 'currentFunction';
      } else if (hClean.includes('currentindustry') || hClean === 'industry') {
        suggestedMappings[header] = 'currentIndustry';
      } else if (hClean.includes('yearsincurrentcompany')) {
        suggestedMappings[header] = 'yearsInCurrentCompany';
      } else if (hClean.includes('highesteducation') || hClean === 'education' || hClean === 'degree') {
        suggestedMappings[header] = 'highestEducation';
      } else if (hClean.includes('institute') || hClean.includes('college') || hClean.includes('university')) {
        suggestedMappings[header] = 'highestEducationInstitute';
      } else if (hClean.includes('yearofpassing') || hClean.includes('passingyear')) {
        suggestedMappings[header] = 'yearOfPassing';
      } else if (hClean.includes('employmenttype')) {
        suggestedMappings[header] = 'employmentType';
      } else if (hClean.includes('skill') || hClean.includes('technologies')) {
        suggestedMappings[header] = 'skills';
      } else if (hClean.includes('note') || hClean.includes('remarks')) {
        suggestedMappings[header] = 'note';
      }
    }

    return {
      headers,
      suggestedMappings,
      sampleRows: rawRows.slice(0, 5),
      totalRows: rawRows.length,
      rawRows,
    };
  }

  /**
   * Helper to map a raw Excel row into a standardized CandidateImportRow based on field mappings
   */
  mapRawRow(rawRow: Record<string, any>, mappings: Record<string, string>): CandidateImportRow {
    const candidateRow: any = { raw: rawRow };

    const systemFieldNames = new Set([
      'fullName', 'firstName', 'lastName', 'email', 'phone', 'currentCity',
      'currentState', 'currentCountry', 'preferredLocations', 'gender', 'dob',
      'totalExperienceMonths', 'totalExperienceYears', 'currentSalary',
      'currentJobTitle', 'currentCompany', 'currentFunction', 'currentIndustry',
      'yearsInCurrentCompany', 'noticePeriod', 'highestEducation',
      'highestEducationInstitute', 'yearOfPassing', 'skills', 'note', 'employmentType'
    ]);

    const normalizedPairs: Array<{ systemField: string; excelCol: string }> = [];
    for (const [k, v] of Object.entries(mappings)) {
      if (!v) continue;
      if (systemFieldNames.has(k)) {
        normalizedPairs.push({ systemField: k, excelCol: v });
      } else if (systemFieldNames.has(v)) {
        normalizedPairs.push({ systemField: v, excelCol: k });
      } else {
        normalizedPairs.push({ systemField: v, excelCol: k });
      }
    }

    for (const { systemField, excelCol } of normalizedPairs) {
      const rawVal = rawRow[excelCol];
      if (rawVal !== undefined && rawVal !== null && rawVal !== '') {
        if (systemField === 'totalExperienceMonths' || systemField === 'totalExperienceYears') {
          const num = typeof rawVal === 'number' ? rawVal : parseFloat(String(rawVal).replace(/[^0-9.]/g, ''));
          if (!isNaN(num)) {
            candidateRow.totalExperienceMonths = (systemField === 'totalExperienceYears' || num <= 40) ? Math.round(num * 12) : Math.round(num);
          }
        } else if (systemField === 'yearOfPassing') {
          const y = parseInt(String(rawVal).replace(/[^0-9]/g, ''), 10);
          if (!isNaN(y)) candidateRow.yearOfPassing = y;
        } else if (systemField === 'yearsInCurrentCompany') {
          const f = parseFloat(String(rawVal).replace(/[^0-9.]/g, ''));
          if (!isNaN(f)) candidateRow.yearsInCurrentCompany = f;
        } else {
          candidateRow[systemField] = String(rawVal).trim();
        }
      }
    }
    return candidateRow;
  }

  /**
   * Phase 1: Initialize an Import Job
   */
  async createImportJob(input: CreateImportJobInput) {
    const job = await prisma.importJob.create({
      data: {
        sourceType: input.sourceType,
        originalFilename: input.originalFilename,
        storagePath: input.storagePath,
        status: 'CREATED',
        createdById: input.createdById,
      },
    });

    await createAuditLog({
      actorId: input.createdById,
      actorType: 'PLATFORM_ADMIN',
      action: 'IMPORT_INITIATED',
      resourceType: 'IMPORT_JOB',
      resourceId: job.id,
      metadata: { originalFilename: input.originalFilename, sourceType: input.sourceType },
    });

    return job;
  }

  /**
   * Phase 2: Stream Validate Import Rows and Generate Preview
   */
  async validateImportRows(importJobId: string, rows: CandidateImportRow[]) {
    const job = await prisma.importJob.findUnique({ where: { id: importJobId } });
    if (!job) throw new AppError(404, 'Import job not found');

    await prisma.importJob.update({
      where: { id: importJobId },
      data: { status: 'VALIDATING', totalRows: rows.length },
    });

    const validPreview: any[] = [];
    const invalidPreview: any[] = [];

    let validCount = 0;
    let invalidCount = 0;
    let duplicateCount = 0;
    let missingRequiredCount = 0;

    // Collect emails and phones for fast batched DB duplicate check
    const emailsToCheck: string[] = [];
    const phonesToCheck: string[] = [];

    for (const r of rows) {
      if (r.email) {
        const norm = normalizeEmail(r.email);
        if (norm) emailsToCheck.push(norm);
      }
      if (r.phone) {
        const norm = normalizePhone(r.phone);
        if (norm) phonesToCheck.push(norm);
      }
    }

    // Query DB in single batch
    const [existingEmailContacts, existingPhoneContacts] = await Promise.all([
      emailsToCheck.length > 0
        ? prisma.candidateContact.findMany({
            where: { normalizedValue: { in: emailsToCheck }, type: 'EMAIL' },
            select: { normalizedValue: true, candidateId: true },
          })
        : [],
      phonesToCheck.length > 0
        ? prisma.candidateContact.findMany({
            where: { normalizedValue: { in: phonesToCheck }, type: { in: ['PHONE_MOBILE', 'PHONE_WORK'] } },
            select: { normalizedValue: true, candidateId: true },
          })
        : [],
    ]);

    const existingEmailSet = new Set(existingEmailContacts.map((c) => c.normalizedValue));
    const existingPhoneSet = new Set(existingPhoneContacts.map((c) => c.normalizedValue));

    // Validate each row
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    rows.forEach((row, idx) => {
      const rowNum = idx + 1;
      const errors: string[] = [];

      if (!row.fullName || row.fullName.trim().length === 0) {
        errors.push('Full name is required');
        missingRequiredCount++;
      }

      const normEmail = row.email ? normalizeEmail(row.email) : null;
      const normPhone = row.phone ? normalizePhone(row.phone) : null;

      if (!normEmail && !normPhone) {
        errors.push('Either email or phone number is required');
        missingRequiredCount++;
      }

      if (row.email && !emailRegex.test(row.email.trim())) {
        errors.push(`Invalid email format: "${row.email}"`);
      }

      const isDuplicate =
        (normEmail && existingEmailSet.has(normEmail)) ||
        (normPhone && existingPhoneSet.has(normPhone));

      if (isDuplicate) {
        duplicateCount++;
      }

      if (errors.length > 0) {
        invalidCount++;
        if (invalidPreview.length < 10) {
          invalidPreview.push({ rowNumber: rowNum, data: row, errors });
        }
      } else {
        validCount++;
        if (validPreview.length < 10) {
          validPreview.push({ rowNumber: rowNum, data: row, isDuplicate });
        }
      }
    });

    const validationSummary = {
      totalRows: rows.length,
      validRows: validCount,
      invalidRows: invalidCount,
      duplicateRows: duplicateCount,
      missingRequiredRows: missingRequiredCount,
      validPreviewSample: validPreview,
      invalidPreviewSample: invalidPreview,
    };

    const updatedJob = await prisma.importJob.update({
      where: { id: importJobId },
      data: {
        status: 'READY',
        validationSummary: validationSummary as any,
        duplicateRows: duplicateCount,
        failedRows: invalidCount,
        successfulRows: validCount,
      },
    });

    return {
      ...updatedJob,
      validRows: validCount,
      invalidRows: invalidCount,
      duplicateRows: duplicateCount,
      totalRows: rows.length,
      preview: validPreview.concat(invalidPreview),
    };
  }

  /**
   * Phase 4: Execute Asynchronous Chunk Ingestion
   */
  async executeImportJob(importJobId: string, options: ExecuteImportOptions) {
    const job = await prisma.importJob.findUnique({ where: { id: importJobId } });
    if (!job) throw new AppError(404, 'Import job not found');
    if (job.status !== 'READY' && job.status !== 'CREATED') {
      throw new AppError(400, `Cannot execute import job in state: ${job.status}`);
    }

    const { rows, dedupStrategy = 'SKIP_EXISTING', adminId, adminIp } = options;

    await prisma.importJob.update({
      where: { id: importJobId },
      data: {
        status: 'PROCESSING',
        startedAt: new Date(),
        dedupStrategy,
      },
    });

    let processedCount = 0;
    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let duplicateCount = 0;

    // Process rows in batches of 50
    const batchSize = 50;
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);

      for (let j = 0; j < batch.length; j++) {
        const row = batch[j];
        const rowNumber = i + j + 1;
        processedCount++;

        try {
          if (!row.fullName || (!row.email && !row.phone)) {
            throw new Error('Missing required identity fields (name, email/phone)');
          }

          const normEmail = row.email ? normalizeEmail(row.email) : null;
          const normPhone = row.phone ? normalizePhone(row.phone) : null;

          // Check if candidate already exists via identity fingerprints or contacts
          let existingCandidateId: string | null = null;
          if (normEmail) {
            const fp = await prisma.candidateIdentityFingerprint.findUnique({
              where: { fingerprintType_fingerprintValue: { fingerprintType: 'EMAIL', fingerprintValue: normEmail } },
              select: { candidateId: true },
            });
            if (fp) existingCandidateId = fp.candidateId;
          }
          if (!existingCandidateId && normPhone) {
            const fp = await prisma.candidateIdentityFingerprint.findUnique({
              where: { fingerprintType_fingerprintValue: { fingerprintType: 'PHONE_E164', fingerprintValue: normPhone } },
              select: { candidateId: true },
            });
            if (fp) existingCandidateId = fp.candidateId;
          }
          if (!existingCandidateId && normEmail) {
            const found = await prisma.candidateContact.findFirst({
              where: { normalizedValue: normEmail, type: 'EMAIL' },
              select: { candidateId: true },
            });
            if (found) existingCandidateId = found.candidateId;
          }
          if (!existingCandidateId && normPhone) {
            const found = await prisma.candidateContact.findFirst({
              where: { normalizedValue: normPhone, type: { in: ['PHONE_MOBILE', 'PHONE_WORK'] } },
              select: { candidateId: true },
            });
            if (found) existingCandidateId = found.candidateId;
          }

          if (existingCandidateId) {
            duplicateCount++;
            if (dedupStrategy === 'SKIP_EXISTING') {
              skippedCount++;
              await prisma.importRecord.create({
                data: {
                  importJobId,
                  rowNumber,
                  rawPayload: row as any,
                  status: 'DUPLICATE_SKIPPED',
                  candidateId: existingCandidateId,
                  errorMessage: 'Candidate already exists in database; skipped as per dedup strategy',
                },
              });
              continue;
            } else if (dedupStrategy === 'UPDATE_BLANK_FIELDS' || dedupStrategy === 'OVERWRITE_EXISTING') {
              const existingCand = await prisma.candidate.findUnique({
                where: { id: existingCandidateId },
                include: { profile: true },
              });

              if (existingCand) {
                const updates: any = {};
                if (dedupStrategy === 'OVERWRITE_EXISTING') {
                  if (row.currentJobTitle) updates.currentJobTitle = row.currentJobTitle;
                  if (row.currentCompany) updates.currentCompany = row.currentCompany;
                  if (row.currentCity) updates.currentCity = row.currentCity;
                  if (row.currentState) updates.currentState = row.currentState;
                } else {
                  if (!existingCand.currentJobTitle && row.currentJobTitle) updates.currentJobTitle = row.currentJobTitle;
                  if (!existingCand.currentCompany && row.currentCompany) updates.currentCompany = row.currentCompany;
                  if (!existingCand.currentCity && row.currentCity) updates.currentCity = row.currentCity;
                  if (!existingCand.currentState && row.currentState) updates.currentState = row.currentState;
                }

                if (Object.keys(updates).length > 0) {
                  await prisma.candidate.update({
                    where: { id: existingCandidateId },
                    data: updates,
                  });
                }
              }
              successCount++;
              await prisma.importRecord.create({
                data: {
                  importJobId,
                  rowNumber,
                  rawPayload: row as any,
                  status: 'SUCCESS',
                  candidateId: existingCandidateId,
                },
              });
              continue;
            }
          }

          // Ingest new candidate in transaction
          const newCandidateId = await prisma.$transaction(async (tx) => {
            const slugBase = row.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
            const canonicalSlug = `${slugBase || 'candidate'}-${crypto.randomBytes(4).toString('hex')}`;

            // Parse skills
            let parsedSkills: string[] = [];
            if (Array.isArray(row.skills)) {
              parsedSkills = row.skills;
            } else if (typeof row.skills === 'string') {
              parsedSkills = row.skills.split(',').map((s) => s.trim()).filter(Boolean);
            }

            const candidate = await tx.candidate.create({
              data: {
                canonicalSlug,
                status: 'IMPORTED_WITHOUT_CV',
                sourceType: 'ADMIN_BULK_CSV_IMPORT',
                importJobId,
                hasCv: false,
                currentJobTitle: row.currentJobTitle || null,
                currentCompany: row.currentCompany || null,
                currentCity: row.currentCity || null,
                currentState: row.currentState || null,
                totalExperienceMonths: row.totalExperienceMonths || 0,
                primarySkillsSummary: parsedSkills,
              },
            });

            // Parse DOB if available
            let parsedDob: Date | null = null;
            if (row.dob) {
              const d = new Date(row.dob);
              if (!isNaN(d.getTime())) parsedDob = d;
            }

            // Create Profile with extended dataset attributes
            await tx.candidateProfile.create({
              data: {
                candidateId: candidate.id,
                fullName: row.fullName,
                firstName: row.fullName.split(' ')[0] || row.fullName,
                dob: parsedDob,
                gender: row.gender || null,
                noticePeriod: row.noticePeriod || null,
                currentSalary: row.currentSalary || null,
                currentFunction: row.currentFunction || null,
                currentIndustry: row.currentIndustry || null,
                yearsInCurrentCompany: row.yearsInCurrentCompany || null,
                highestEducationInstitute: row.highestEducationInstitute || null,
                yearOfPassing: row.yearOfPassing || null,
                employmentType: row.employmentType || null,
                note: row.note || null,
                rawMetadata: row.raw || undefined,
              },
            });

            // Create Contacts
            if (normEmail) {
              await tx.candidateContact.create({
                data: {
                  candidateId: candidate.id,
                  type: 'EMAIL',
                  value: row.email || normEmail,
                  normalizedValue: normEmail,
                  isPrimary: true,
                },
              });
            }
            if (normPhone) {
              await tx.candidateContact.create({
                data: {
                  candidateId: candidate.id,
                  type: 'PHONE_MOBILE',
                  value: row.phone || normPhone,
                  normalizedValue: normPhone,
                  isPrimary: !normEmail,
                },
              });
            }

            // Create Identity Fingerprints (atomic DB dedup keys)
            const fps: Array<{ candidateId: string; fingerprintType: string; fingerprintValue: string }> = [];
            if (normEmail) {
              fps.push({ candidateId: candidate.id, fingerprintType: 'EMAIL', fingerprintValue: normEmail });
            }
            if (normPhone) {
              fps.push({ candidateId: candidate.id, fingerprintType: 'PHONE_E164', fingerprintValue: normPhone });
            }
            if (fps.length > 0) {
              await tx.candidateIdentityFingerprint.createMany({
                data: fps,
                skipDuplicates: true,
              });
            }

            // Create Search Document
            await tx.candidateSearchDocument.create({
              data: {
                candidateId: candidate.id,
                canonicalSlug: candidate.canonicalSlug,
                fullName: row.fullName,
                currentJobTitle: candidate.currentJobTitle,
                currentCompany: candidate.currentCompany,
                currentCity: candidate.currentCity,
                currentState: candidate.currentState,
                totalExperienceMonths: candidate.totalExperienceMonths,
                hasCv: false,
                status: 'IMPORTED_WITHOUT_CV',
                canonicalSkills: parsedSkills,
              },
            });

            return candidate.id;
          }, { timeout: 30000, maxWait: 10000 });

          successCount++;
          await prisma.importRecord.create({
            data: {
              importJobId,
              rowNumber,
              rawPayload: row as any,
              status: 'SUCCESS',
              candidateId: newCandidateId,
            },
          });
        } catch (err: any) {
          failedCount++;
          await prisma.importRecord.create({
            data: {
              importJobId,
              rowNumber,
              rawPayload: row as any,
              status: 'FAILED',
              errorCode: 'ROW_PROCESSING_ERROR',
              errorMessage: err.message,
            },
          });
        }
      }
    }

    const finalStatus = failedCount > 0 ? 'COMPLETED_WITH_ERRORS' : 'COMPLETED';

    const completedJob = await prisma.importJob.update({
      where: { id: importJobId },
      data: {
        status: finalStatus,
        completedAt: new Date(),
        processedRows: processedCount,
        successfulRows: successCount,
        failedRows: failedCount,
        duplicateRows: duplicateCount,
        skippedRows: skippedCount,
      },
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'IMPORT_INITIATED',
      resourceType: 'IMPORT_JOB',
      resourceId: importJobId,
      metadata: {
        status: finalStatus,
        total: processedCount,
        success: successCount,
        failed: failedCount,
        skipped: skippedCount,
      },
      ipAddress: adminIp,
    });

    return {
      ...completedJob,
      processedCount,
      createdCount: successCount,
      failedCount,
      skippedCount,
      duplicateCount,
    };
  }

  /**
   * Cancel an ongoing import job
   */
  async cancelImportJob(importJobId: string, adminId: string, adminIp?: string) {
    const job = await prisma.importJob.findUnique({ where: { id: importJobId } });
    if (!job) throw new AppError(404, 'Import job not found');

    const updated = await prisma.importJob.update({
      where: { id: importJobId },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });

    await createAuditLog({
      actorId: adminId,
      actorType: 'PLATFORM_ADMIN',
      action: 'IMPORT_CANCELLED',
      resourceType: 'IMPORT_JOB',
      resourceId: importJobId,
      ipAddress: adminIp,
    });

    return updated;
  }

  /**
   * Get single import job with stats and records
   */
  async getImportJob(importJobId: string) {
    const job = await prisma.importJob.findUnique({
      where: { id: importJobId },
      include: {
        createdBy: { select: { id: true, email: true, displayName: true } },
        records: {
          take: 50,
          orderBy: { rowNumber: 'asc' },
        },
      },
    });
    if (!job) throw new AppError(404, 'Import job not found');
    return job;
  }

  /**
   * List paginated import jobs
   */
  async listImportJobs(filters: { page: number; limit: number; status?: string }) {
    const { page, limit, status } = filters;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (status) where.status = status;

    const [jobs, total] = await prisma.$transaction([
      prisma.importJob.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          createdBy: { select: { id: true, displayName: true, email: true } },
        },
      }),
      prisma.importJob.count({ where }),
    ]);

    return {
      jobs,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  /**
   * Get failed rows and error details for an import job
   */
  async getErrorReport(importJobId: string) {
    const job = await prisma.importJob.findUnique({ where: { id: importJobId } });
    if (!job) throw new AppError(404, 'Import job not found');

    const records = await prisma.importRecord.findMany({
      where: {
        importJobId,
        status: { in: ['FAILED', 'DUPLICATE_SKIPPED'] },
      },
      orderBy: { rowNumber: 'asc' },
    });
    return {
      importJobId,
      status: job.status,
      failedRows: job.failedRows,
      duplicateRows: job.duplicateRows,
      records,
    };
  }

  /**
   * Generate downloadable CSV error report for an import job
   */
  async generateErrorReportCsv(importJobId: string): Promise<string> {
    const { records } = await this.getErrorReport(importJobId);
    const headers = ['Row Number', 'Status', 'Error Code', 'Error Message', 'Candidate Data'];
    const lines = [headers.join(',')];

    for (const r of records) {
      const payloadStr = JSON.stringify(r.rawPayload || {}).replace(/"/g, '""');
      lines.push(
        `${r.rowNumber},"${r.status}","${r.errorCode || ''}","${(r.errorMessage || '').replace(/"/g, '""')}","${payloadStr}"`
      );
    }

    return lines.join('\n');
  }
}

export const importService = new ImportService();
