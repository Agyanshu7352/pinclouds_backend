'use client';

import { planSpreadsheetBatches } from '@/lib/ingestion/spreadsheetBatches';
import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import { normalizeEmail, normalizePhone } from '@/lib/identity/normalizer';
import {
  FileSpreadsheet,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  ArrowRight,
  ArrowLeft,
  RefreshCw,
  FileText,
  Search,
  Database,
  Users,
  Eye,
  Info,
  ClipboardPaste,
  ExternalLink
} from 'lucide-react';

interface ColumnMapping {
  [key: string]: string; // systemField -> excelColumn
}

interface ValidationResult {
  totalRows: number;
  validRows: any[];
  duplicateRows: any[];
  invalidRows: any[];
  preview: any[];
}

const SYSTEM_FIELDS = [
  { 
    key: 'name', 
    label: 'Candidate Name', 
    required: true, 
    example: 'Ahmad Suhaib',
    aliases: ['candidate name', 'name', 'full name', 'candidate', 'applicant name', 'employee name']
  },
  { 
    key: 'email', 
    label: 'Email ID', 
    required: false, 
    example: 'asnadvi2001@hotmail.com',
    aliases: ['email id', 'email', 'mail', 'e-mail', 'email address']
  },
  { 
    key: 'phone', 
    label: 'Contact Number', 
    required: false, 
    example: '91 9986329023',
    aliases: ['contact number', 'contact', 'phone', 'mobile', 'mobile number', 'phone number', 'contact no', 'cell']
  },
  { 
    key: 'dob', 
    label: 'DOB / Date of Birth', 
    required: false, 
    example: '25 Feb 1979',
    aliases: ['dob', 'date of birth', 'birth date', 'birthdate']
  },
  { 
    key: 'gender', 
    label: 'Gender', 
    required: false, 
    example: 'Male / Female',
    aliases: ['gender', 'sex']
  },
  { 
    key: 'currentLocation', 
    label: 'Current Location', 
    required: false, 
    example: 'Delhi',
    aliases: ['current location', 'location', 'current city', 'city', 'present location']
  },
  { 
    key: 'preferredLocation', 
    label: 'Preferred Location', 
    required: false, 
    example: 'Noida, Gurugram, Delhi',
    aliases: ['preferred location', 'pref location', 'preferred city', 'preferred locations']
  },
  { 
    key: 'totalExperienceYears', 
    label: 'Total Work Experience', 
    required: false, 
    example: '6 Yrs 5 Months',
    aliases: ['total work experience', 'work experience', 'total experience', 'experience', 'exp', 'total exp', 'total experience years']
  },
  { 
    key: 'currentRole', 
    label: 'Current Job Title / Role', 
    required: false, 
    example: 'HRC Specialist',
    aliases: ['current job title', 'job title', 'designation', 'current designation', 'role', 'current role', 'title', 'position']
  },
  { 
    key: 'currentFunction', 
    label: 'Current Functional Area', 
    required: false, 
    example: 'HR',
    aliases: ['current functional area', 'functional area', 'function', 'department', 'area']
  },
  { 
    key: 'currentIndustry', 
    label: 'Current Industry', 
    required: false, 
    example: 'IT - Software',
    aliases: ['current industry', 'industry', 'sector', 'business area']
  },
  { 
    key: 'currentCompany', 
    label: 'Current Company', 
    required: false, 
    example: 'Cisco Systems India',
    aliases: ['current company', 'company', 'organization', 'employer', 'current employer']
  },
  { 
    key: 'currentSalary', 
    label: 'Current Annual Salary', 
    required: false, 
    example: 'Rs. 8.65 Lacs',
    aliases: ['current annual salary', 'annual salary', 'salary', 'ctc', 'current ctc', 'remuneration']
  },
  { 
    key: 'noticePeriod', 
    label: 'Notice Period', 
    required: false, 
    example: '4 weeks',
    aliases: ['notice period', 'notice', 'availability']
  },
  { 
    key: 'highestEducation', 
    label: 'Highest Education Level', 
    required: false, 
    example: 'M.A / MBA / B.Tech',
    aliases: ['highest education level', 'highest education', 'education', 'degree', 'qualification', 'highest degree']
  },
  { 
    key: 'highestEducationStream', 
    label: 'Highest Education Stream', 
    required: false, 
    example: 'HR / Computer Science',
    aliases: ['highest education stream', 'education stream', 'stream', 'field of study', 'specialization', 'branch']
  },
  { 
    key: 'highestEducationInstitute', 
    label: 'Education Institute', 
    required: false, 
    example: 'Jawaharlal Nehru University',
    aliases: ['highest education institute', 'institute', 'college', 'university', 'school', 'institution']
  },
  { 
    key: 'yearOfPassing', 
    label: 'Year of Passing', 
    required: false, 
    example: '2013',
    aliases: ['year of passing', 'passing year', 'pass out year', 'yop', 'year']
  },
  { 
    key: 'courseType', 
    label: 'Course / Employment Type', 
    required: false, 
    example: 'Full Time',
    aliases: ['highest education course type', 'course type', 'employment type']
  },
  { 
    key: 'skills', 
    label: 'Key Skills (Derived or Provided)', 
    required: false, 
    example: 'Recruitment, Sourcing, Talent Management',
    aliases: ['skills', 'key skills', 'technologies', 'skill set']
  },
  { 
    key: 'note', 
    label: 'Note / Remarks', 
    required: false, 
    example: 'Active profile',
    aliases: ['note', 'notes', 'remarks', 'comment', 'last modified date', 'last active date']
  },
];

// Helper to extract clean name from markdown link like [Ahmad Suhaib](https://...)
function cleanCandidateName(raw: string): { name: string; profileUrl?: string } {
  if (!raw) return { name: '' };
  const trimmed = raw.trim();
  const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (mdMatch) {
    return { name: mdMatch[1].trim(), profileUrl: mdMatch[2].trim() };
  }
  return { name: trimmed };
}

// Helper to parse experience strings like "6 Yrs 5 Months", "8 Yrs 0 Month", "6.5", etc.
function parseExperienceYears(val: any): number {
  if (typeof val === 'number') return val;
  if (!val) return 0;
  const str = String(val).trim();
  const yrsMatch = str.match(/(\d+(?:\.\d+)?)\s*(?:yr|year)s?/i);
  const monthsMatch = str.match(/(\d+)\s*(?:month|mo)s?/i);
  let yrs = yrsMatch ? parseFloat(yrsMatch[1]) : 0;
  let months = monthsMatch ? parseInt(monthsMatch[1], 10) : 0;
  if (!yrsMatch && !monthsMatch) {
    const floatVal = parseFloat(str.replace(/[^0-9.]/g, ''));
    return isNaN(floatVal) ? 0 : floatVal;
  }
  return Math.round((yrs + months / 12) * 10) / 10;
}

// Prefix formula-starting characters with a tab to prevent spreadsheet injection in CSV exports.
function sanitizeCell(val: any): string {
  const s = String(val ?? '').trim();
  return s.length > 0 && /^[=+\-@|%]/.test(s) ? `\t${s}` : s;
}

export default function AdminImportCandidatesPage() {
  const router = useRouter();

  // Stepper state
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [inputTab, setInputTab] = useState<'FILE' | 'PASTE'>('FILE');

  // File & raw data state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState('');
  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<any[]>([]);

  // Mapping state
  const [columnMapping, setColumnMapping] = useState<ColumnMapping>({});

  // Validation state
  const [validating, setValidating] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [dedupStrategy, setDedupStrategy] = useState<'SKIP_EXISTING' | 'UPDATE_BLANK_FIELDS'>('SKIP_EXISTING');

  // Execution state
  const batchIds = useRef<string[]>([]);
  const progress = useRef({ batches: 0, rows: 0, created: 0, updated: 0, skipped: 0, failed: 0 });
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState<{
    total: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
  } | null>(null);

  const [error, setError] = useState<string | null>(null);

  // 1. Download Standard Template
  const handleDownloadTemplate = () => {
    try {
      const headers = [
        'Candidate Name',
        'DOB',
        'Email ID',
        'Contact Number',
        'Current Location',
        'Preferred Location',
        'Gender',
        'Total Work Experience',
        'Current Annual Salary',
        'Current Job Title',
        'Current Functional Area',
        'Current Industry',
        'Current Company',
        'Years in Current Job',
        'Notice Period',
        'Highest Education Level',
        'Highest Education Stream',
        'Highest Education Institute',
        'Year Of Passing',
        'Highest Education Course Type',
        'Key Skills',
        'Note',
      ];

      const sampleRows = [
        [
          'Ahmad Suhaib',
          '25 Feb 1979',
          'asnadvi2001@hotmail.com',
          '91 9986329023',
          'Delhi',
          'Noida, Gurugram, Delhi',
          'Male',
          '6 Yrs 5 Months',
          'Rs. 8.65 Lacs',
          'HRC Specialist',
          'HR',
          'IT - Software',
          'Cisco Systems India',
          '3 Yrs',
          '4 weeks',
          'M.A',
          'Other',
          'Jawaharlal Nehru University',
          '2006',
          'Full Time',
          'HR Operations, Compliance, Employee Relations',
          'Verified profile',
        ],
        [
          'Nitin Chauhan',
          '19 Apr 1991',
          'nitin1111119@yahoo.in',
          '91 9971909200',
          'Delhi',
          'Noida, Delhi',
          'Male',
          '8 Yrs 0 Month',
          'Rs. 6.05 Lacs',
          'Recruiter',
          'Recruitment',
          'IT - Software',
          'Pyramid IT Consulting',
          '0 Yr',
          '2 weeks',
          'B.A',
          'Arts and Humanities',
          'CMJ University',
          '2013',
          'Full Time',
          'Recruitment, Sourcing, Screening, Talent Acquisition',
          'Immediate joiner',
        ],
      ];

      const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Candidates');
      XLSX.writeFile(wb, 'Pinclouds_Candidate_Import_Template.xlsx');
    } catch (err: any) {
      setError('Failed to generate template: ' + (err.message || err));
    }
  };

  // Perform Intelligent Header Matching
  const runAutoMapping = (headers: string[]) => {
    const autoMap: ColumnMapping = {};

    SYSTEM_FIELDS.forEach((sf) => {
      // 1. Exact match or clean match against label or key
      const sfClean = sf.label.toLowerCase().replace(/[^a-z0-9]/g, '');
      const keyClean = sf.key.toLowerCase().replace(/[^a-z0-9]/g, '');

      let matchedHeader = headers.filter(Boolean).find((h) => {
        const hClean = h.toLowerCase().replace(/[^a-z0-9]/g, '');
        return hClean === sfClean || hClean === keyClean;
      });

      // 2. Check aliases if not matched
      if (!matchedHeader && sf.aliases) {
        matchedHeader = headers.filter(Boolean).find((h) => {
          const hClean = h.toLowerCase().replace(/[^a-z0-9]/g, '');
          return sf.aliases.some((alias) => {
            const aliasClean = alias.toLowerCase().replace(/[^a-z0-9]/g, '');
            return hClean === aliasClean || hClean.includes(aliasClean) || aliasClean.includes(hClean);
          });
        });
      }

      if (matchedHeader) {
        autoMap[sf.key] = matchedHeader;
      }
    });

    setColumnMapping(autoMap);
  };

  // 2a. Handle File Selection
  const handleFileSelect = (file: File) => {
    setError(null);
    if (file.size > 50 * 1024 * 1024) {
      setError('Spreadsheet exceeds the 50 MiB limit.');
      return;
    }
    setSelectedFile(file);

    const reader = new FileReader();
    reader.onerror = () => setError('Could not read the spreadsheet. Select it again to retry.');
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const json = XLSX.utils.sheet_to_json<any>(worksheet, { header: 1 });

        if (json.length === 0) {
          setError('The selected spreadsheet is empty.');
          return;
        }

        const headers: string[] = Array.from(json[0] || [], h => String(h ?? '').trim());
        const rows = json.slice(1).filter((r: any[]) => r && r.length > 0 && r.some((cell) => cell !== undefined && cell !== ''));

        if (!headers.some(Boolean)) {
          setError('Could not detect header columns in the first row.');
          return;
        }

        setFileHeaders(headers);
        setRawRows(rows);
        runAutoMapping(headers);
        setStep(2);
      } catch (err: any) {
        setError('Failed to parse spreadsheet: ' + (err.message || 'Invalid format'));
      }
    };
    reader.readAsArrayBuffer(file);
  };

  // 2b. Handle Pasted Tabular Data
  const handleParsePastedData = () => {
    setError(null);
    if (!pastedText.trim()) {
      setError('Please paste spreadsheet or table rows in the text area.');
      return;
    }

    try {
      const lines = pastedText.trim().split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) {
        setError('Pasted content must include at least 1 header line and 1 data line.');
        return;
      }

      // Check if delimiter is tab, comma, or multi-space
      const firstLine = lines[0];
      let delimiter = '\t';
      if (firstLine.includes('\t')) delimiter = '\t';
      else if (firstLine.includes(',')) delimiter = ',';
      else delimiter = '\t';

      // Parse headers
      const headers = firstLine.split(delimiter).map(h => h.trim());
      const rows: string[][] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = lines[i].split(delimiter).map(c => c.trim());
        if (cols.length > 0 && cols.some(c => c !== '')) {
          rows.push(cols);
        }
      }

      if (headers.length === 0 || rows.length === 0) {
        setError('Could not parse rows from pasted text. Please verify formatting.');
        return;
      }

      setFileHeaders(headers);
      setRawRows(rows);
      runAutoMapping(headers);
      setStep(2);
    } catch (err: any) {
      setError('Failed to parse pasted data: ' + err.message);
    }
  };

  // 3. Run Validation on Mapped Columns
  const handleValidateMapping = async () => {
    if (!columnMapping.name) {
      setError('Please map the "Candidate Name" column to proceed.');
      return;
    }

    setValidating(true);
    setError(null);

    try {
      const nameColIdx = fileHeaders.indexOf(columnMapping.name);
      const emailColIdx = columnMapping.email ? fileHeaders.indexOf(columnMapping.email) : -1;
      const phoneColIdx = columnMapping.phone ? fileHeaders.indexOf(columnMapping.phone) : -1;
      const roleColIdx = columnMapping.currentRole ? fileHeaders.indexOf(columnMapping.currentRole) : -1;
      const expColIdx = columnMapping.totalExperienceYears ? fileHeaders.indexOf(columnMapping.totalExperienceYears) : -1;
      const locColIdx = columnMapping.currentLocation ? fileHeaders.indexOf(columnMapping.currentLocation) : -1;
      const companyColIdx = columnMapping.currentCompany ? fileHeaders.indexOf(columnMapping.currentCompany) : -1;
      const salaryColIdx = columnMapping.currentSalary ? fileHeaders.indexOf(columnMapping.currentSalary) : -1;
      const noticeColIdx = columnMapping.noticePeriod ? fileHeaders.indexOf(columnMapping.noticePeriod) : -1;
      const funcColIdx = columnMapping.currentFunction ? fileHeaders.indexOf(columnMapping.currentFunction) : -1;
      const indColIdx = columnMapping.currentIndustry ? fileHeaders.indexOf(columnMapping.currentIndustry) : -1;
      const eduColIdx = columnMapping.highestEducation ? fileHeaders.indexOf(columnMapping.highestEducation) : -1;
      const streamColIdx = columnMapping.highestEducationStream ? fileHeaders.indexOf(columnMapping.highestEducationStream) : -1;
      const instColIdx = columnMapping.highestEducationInstitute ? fileHeaders.indexOf(columnMapping.highestEducationInstitute) : -1;
      const yopColIdx = columnMapping.yearOfPassing ? fileHeaders.indexOf(columnMapping.yearOfPassing) : -1;
      const skillsColIdx = columnMapping.skills ? fileHeaders.indexOf(columnMapping.skills) : -1;

      const validList: any[] = [];
      const duplicateList: any[] = [];
      const invalidList: any[] = [];
      const seenEmails = new Set<string>();
      const seenPhones = new Set<string>();

      rawRows.forEach((row, idx) => {
        const rawNameField = nameColIdx !== -1 ? String(row[nameColIdx] || '').trim() : '';
        const { name: cleanedName, profileUrl } = cleanCandidateName(rawNameField);

        const rawEmail = emailColIdx !== -1 ? String(row[emailColIdx] || '').trim().toLowerCase() : '';
        const rawPhone = phoneColIdx !== -1 ? String(row[phoneColIdx] || '').trim() : '';
        const rawRole = roleColIdx !== -1 ? String(row[roleColIdx] || '').trim() : '';
        const cleanRole = rawRole.toLowerCase().includes('hidden') ? 'HR Specialist' : (rawRole || 'Professional');

        const rawExp = expColIdx !== -1 ? row[expColIdx] : '';
        const parsedExp = parseExperienceYears(rawExp);

        const rawLocation = locColIdx !== -1 ? String(row[locColIdx] || '').trim() : 'Delhi, India';
        const rawCompany = companyColIdx !== -1 ? String(row[companyColIdx] || '').trim() : '';
        const cleanCompany = rawCompany.toLowerCase() === 'hidden' ? '' : rawCompany;

        const candidateRecord = {
          rowNumber: idx + 2,
          name: cleanedName,
          email: rawEmail.toLowerCase() === 'hidden' ? '' : rawEmail,
          phone: rawPhone.toLowerCase() === 'hidden' ? '' : rawPhone,
          role: cleanRole,
          experience: parsedExp,
          location: rawLocation,
          company: cleanCompany,
          salary: salaryColIdx !== -1 ? String(row[salaryColIdx] || '').trim() : '',
          noticePeriod: noticeColIdx !== -1 ? String(row[noticeColIdx] || '').trim() : '',
          currentFunction: funcColIdx !== -1 ? String(row[funcColIdx] || '').trim() : '',
          currentIndustry: indColIdx !== -1 ? String(row[indColIdx] || '').trim() : '',
          highestEducation: eduColIdx !== -1 ? String(row[eduColIdx] || '').trim() : '',
          highestEducationStream: streamColIdx !== -1 ? String(row[streamColIdx] || '').trim() : '',
          highestEducationInstitute: instColIdx !== -1 ? String(row[instColIdx] || '').trim() : '',
          yearOfPassing: yopColIdx !== -1 ? String(row[yopColIdx] || '').trim() : '',
          skills: skillsColIdx !== -1 ? String(row[skillsColIdx] || '').trim() : '',
          profileUrl,
        };

        const canonEmail = normalizeEmail(candidateRecord.email);
        const canonPhone = normalizePhone(candidateRecord.phone);

        // Name is required; Email/Phone checked canonically (Gmail dots/+tags & E.164 phones)
        if (!cleanedName || cleanedName.toLowerCase() === 'sno') {
          invalidList.push({ ...candidateRecord, error: 'Missing candidate name' });
        } else if (canonEmail && seenEmails.has(canonEmail)) {
          duplicateList.push({ ...candidateRecord, error: 'Duplicate email within spreadsheet' });
        } else if (canonPhone && seenPhones.has(canonPhone)) {
          duplicateList.push({ ...candidateRecord, error: 'Duplicate phone within spreadsheet' });
        } else {
          if (canonEmail) seenEmails.add(canonEmail);
          if (canonPhone) seenPhones.add(canonPhone);
          validList.push(candidateRecord);
        }
      });

      batchIds.current = [];
      progress.current = { batches: 0, rows: 0, created: 0, updated: 0, skipped: 0, failed: 0 };
      setValidationResult({
        totalRows: rawRows.length,
        validRows: validList,
        duplicateRows: duplicateList,
        invalidRows: invalidList,
        preview: validList.slice(0, 8),
      });

      setStep(3);
    } catch (err: any) {
      setError('Validation failed: ' + err.message);
    } finally {
      setValidating(false);
    }
  };

  // 4. Confirm & Execute Import
  const handleExecuteImport = async () => {
    const allIngestableRows = [
      ...(validationResult?.validRows || []),
      ...(validationResult?.duplicateRows || []),
    ].sort((a, b) => (a.rowNumber || 0) - (b.rowNumber || 0));

    if (!validationResult || allIngestableRows.length === 0) {
      setError('No valid candidate records to import.');
      return;
    }

    setImporting(true);
    setError(null);
    setImportProgress(Math.round(progress.current.rows * 100 / allIngestableRows.length));

    try {
      const fileName = selectedFile?.name || 'shine_candidates_import.xlsx';

      const batches = planSpreadsheetBatches(allIngestableRows);
      const saved = progress.current;
      for (const records of batches.slice(saved.batches)) {
        const batchId = batchIds.current[saved.batches] ??= crypto.randomUUID();
        const response = await fetch('/api/admin/candidates/import-batch', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ records, originalFileName: fileName, dedupStrategy, summaryOnly: true, batchId }),
        });
        const data = await response.json();
        if (!response.ok || !data.success) throw new Error(data.error || 'Could not import batch');
        saved.created += data.createdCount;
        saved.updated += data.updatedCount;
        saved.skipped += data.skippedCount;
        saved.failed += data.failedCount;
        saved.rows += records.length;
        saved.batches++;
        setImportProgress(Math.round(saved.rows * 100 / allIngestableRows.length));
      }
      setImportResult({
        total: validationResult.totalRows, created: saved.created, updated: saved.updated,
        skipped: saved.skipped, failed: validationResult.invalidRows.length + saved.failed,
      });
      setStep(4);
    } catch (err: any) {
      console.error('Import execution error:', err);
      setError('Import stopped after ' + progress.current.rows + ' confirmed rows. ' + (err.message || 'Please retry.'));
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadErrorReport = () => {
    const errorRows = [
      ...(validationResult?.invalidRows || []).map((r: any) => ({ ...r, _type: 'Invalid', _reason: r.error || 'Missing required field' })),
      ...(validationResult?.duplicateRows || []).map((r: any) => ({ ...r, _type: 'Duplicate', _reason: r.error || 'Duplicate within file' })),
    ];
    if (errorRows.length === 0) return;

    const headers = ['Type', 'Row #', 'Name', 'Email', 'Phone', 'Role', 'Company', 'Location', 'Experience (Yrs)', 'Reason'];
    const csvLines = [
      headers.join(','),
      ...errorRows.map(r =>
        [
          sanitizeCell(r._type),
          sanitizeCell(r.rowNumber),
          sanitizeCell(r.name),
          sanitizeCell(r.email),
          sanitizeCell(r.phone),
          sanitizeCell(r.role),
          sanitizeCell(r.company),
          sanitizeCell(r.location),
          sanitizeCell(r.experience),
          sanitizeCell(r._reason),
        ]
          .map(v => `"${v.replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];

    const blob = new Blob(['﻿' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import_errors_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 mb-1">
            <Link href="/admin" className="hover:text-blue-600">Admin Console</Link>
            <span>/</span>
            <span className="text-slate-800">Spreadsheet Import</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Bulk Candidate Import
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Import candidate profiles from Excel, CSV, or portal exports (Shine, Naukri, LinkedIn) directly into the database without requiring CV documents.
          </p>
        </div>

        <button
          onClick={handleDownloadTemplate}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition-colors self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5 text-blue-600" />
          <span>Download Standard Template (.xlsx)</span>
        </button>
      </div>

      {/* Stepper Navigation */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
        <div className="grid grid-cols-4 gap-2 sm:gap-4 text-center">
          {[
            { num: 1, title: 'Upload Spreadsheet', desc: 'Select or Paste' },
            { num: 2, title: 'Column Mapping', desc: 'Match fields' },
            { num: 3, title: 'Validation & Preview', desc: 'Verify records' },
            { num: 4, title: 'Completed', desc: 'Saved to Database' },
          ].map((s) => (
            <div
              key={s.num}
              className={`p-3 rounded-xl transition-all ${
                step === s.num
                  ? 'bg-blue-50 border border-blue-200 text-blue-700'
                  : step > s.num
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-400'
              }`}
            >
              <div className="text-xs font-bold uppercase tracking-wider">Step {s.num}</div>
              <div className="text-xs sm:text-sm font-semibold truncate mt-0.5">{s.title}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-3">
          <XCircle className="w-5 h-5 flex-shrink-0 text-red-500 mt-0.5" />
          <div className="flex-1 font-medium">{error}</div>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 text-xs font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* STEP 1: Upload File or Paste Data */}
      {step === 1 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <button
              onClick={() => setInputTab('FILE')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                inputTab === 'FILE'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Upload Spreadsheet (.xlsx, .xls, .csv)</span>
            </button>
            <button
              onClick={() => setInputTab('PASTE')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                inputTab === 'PASTE'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Paste Excel Data Directly</span>
            </button>
          </div>

          {inputTab === 'FILE' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (e.dataTransfer.files?.[0]) handleFileSelect(e.dataTransfer.files[0]);
              }}
              className="border-2 border-dashed border-slate-200 hover:border-blue-500 rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3 bg-slate-50/50 hover:bg-blue-50/30 transition-all cursor-pointer"
              onClick={() => document.getElementById('file-input')?.click()}
            >
              <input
                id="file-input"
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileSelect(e.target.files[0]);
                }}
              />
              <div className="w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center shadow-xs">
                <Upload className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">
                  Click to browse or drag and drop your spreadsheet here
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Supports Excel (.xlsx, .xls) and CSV exports from Shine, Naukri, Monster, etc. (Up to 50 MiB)
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Paste rows copied from Excel or web portal (with headers):
                </label>
                <textarea
                  rows={8}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder={`Candidate Name\tDOB\tEmail ID\tContact Number\tCurrent Location\tTotal Work Experience\tCurrent Job Title\nAhmad Suhaib\t25 Feb 1979\tasnadvi2001@hotmail.com\t91 9986329023\tDelhi\t6 Yrs 5 Months\tHRC Specialist\nNitin Chauhan\t19 Apr 1991\tnitin1111119@yahoo.in\t91 9971909200\tDelhi\t8 Yrs 0 Month\tRecruiter`}
                  className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  onClick={handleParsePastedData}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-colors flex items-center gap-2"
                >
                  <span>Parse Pasted Rows</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: Column Mapping */}
      {step === 2 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Map Spreadsheet Columns to System Fields</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                We automatically mapped matching columns. Review the mapping below before validating data.
              </p>
            </div>
            <span className="text-xs font-bold px-3 py-1 bg-blue-50 text-blue-700 rounded-full border border-blue-200">
              {rawRows.length} rows detected
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {SYSTEM_FIELDS.map((sf) => {
              const currentVal = columnMapping[sf.key] || '';
              return (
                <div
                  key={sf.key}
                  className={`p-3.5 rounded-xl border transition-all ${
                    currentVal ? 'bg-slate-50/70 border-slate-200' : 'bg-white border-dashed border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <span>{sf.label}</span>
                      {sf.required && <span className="text-red-500 text-[10px] font-bold">*Required</span>}
                    </label>
                    <span className="text-[10px] text-slate-400">e.g. {sf.example}</span>
                  </div>

                  <select
                    value={currentVal}
                    onChange={(e) =>
                      setColumnMapping({ ...columnMapping, [sf.key]: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-200 py-1.5 px-2.5 text-xs font-semibold bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="">-- Do Not Import / Not In File --</option>
                    {fileHeaders.filter(Boolean).map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
            <button
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Upload</span>
            </button>

            <button
              onClick={handleValidateMapping}
              disabled={validating}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-colors"
            >
              {validating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Validating Candidate Records...</span>
                </>
              ) : (
                <>
                  <span>Validate &amp; Preview Records</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: Validation and Preview */}
      {step === 3 && validationResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">Validation Summary &amp; Preview</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Review verified candidate records before final database ingestion.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-semibold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                {validationResult.validRows.length} Valid
              </span>
              {validationResult.duplicateRows.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                  {validationResult.duplicateRows.length} Duplicates
                </span>
              )}
              {validationResult.invalidRows.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-red-50 text-red-700 border border-red-200">
                  {validationResult.invalidRows.length} Invalid
                </span>
              )}
            </div>
          </div>

          {/* Deduplication Strategy Selector */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs font-bold text-slate-800 block">Deduplication Handling</span>
              <span className="text-[11px] text-slate-500">
                How should the system handle candidates whose email already exists in the repository?
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDedupStrategy('SKIP_EXISTING')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  dedupStrategy === 'SKIP_EXISTING'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                Skip Existing
              </button>
              <button
                type="button"
                onClick={() => setDedupStrategy('UPDATE_BLANK_FIELDS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  dedupStrategy === 'UPDATE_BLANK_FIELDS'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                Update Missing Data
              </button>
            </div>
          </div>

          {/* Preview Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
              Candidate Preview (Showing first {validationResult.preview.length} of {validationResult.validRows.length} records)
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/50 text-slate-500 border-b border-slate-100 font-semibold text-[11px]">
                  <tr>
                    <th className="py-2.5 px-4">Row</th>
                    <th className="py-2.5 px-4">Candidate Name</th>
                    <th className="py-2.5 px-4">Designation</th>
                    <th className="py-2.5 px-4">Company</th>
                    <th className="py-2.5 px-4">Experience</th>
                    <th className="py-2.5 px-4">Location</th>
                    <th className="py-2.5 px-4">Contact</th>
                    <th className="py-2.5 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {validationResult.preview.map((cand, idx) => (
                    <tr key={idx} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 text-slate-400 font-mono text-[11px]">{cand.rowNumber}</td>
                      <td className="py-2.5 px-4 font-bold text-slate-900">
                        {cand.name}
                        {cand.profileUrl && (
                          <span className="block text-[10px] text-blue-500 font-normal truncate max-w-[120px]">
                            {cand.profileUrl}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{cand.role}</td>
                      <td className="py-2.5 px-4 text-slate-600">{cand.company || 'N/A'}</td>
                      <td className="py-2.5 px-4 text-slate-600">{cand.experience} Yrs</td>
                      <td className="py-2.5 px-4 text-slate-600">{cand.location}</td>
                      <td className="py-2.5 px-4 text-slate-500 text-[11px]">
                        <div>{cand.email || 'Email: Hidden'}</div>
                        <div>{cand.phone}</div>
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Ready
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                disabled={importing || progress.current.rows > 0}
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Adjust Mapping</span>
              </button>
              {((validationResult.invalidRows?.length ?? 0) + (validationResult.duplicateRows?.length ?? 0)) > 0 && (
                <button
                  onClick={handleDownloadErrorReport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-red-500" />
                  Download Error Report ({(validationResult.invalidRows?.length ?? 0) + (validationResult.duplicateRows?.length ?? 0)})
                </button>
              )}
            </div>

            <button
              onClick={handleExecuteImport}
              disabled={importing || validationResult.validRows.length === 0}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-colors disabled:opacity-50"
            >
              {importing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Ingesting Records ({importProgress}%)...</span>
                </>
              ) : (
                <>
                  <Database className="w-4 h-4" />
                  <span>Confirm &amp; Ingest {validationResult.validRows.length} Candidates</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4: Success & Navigation */}
      {step === 4 && importResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center space-y-6">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
              Bulk Import Successfully Completed!
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-lg mx-auto">
              Candidate records have been safely ingested into the repository with full searchability. They are now instantly accessible in the candidate workspace.
            </p>
          </div>

          {/* Result Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-3xl mx-auto">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
              <div className="text-2xl font-extrabold text-slate-900">{importResult.total}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">Total Rows</div>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
              <div className="text-2xl font-extrabold text-emerald-700">{importResult.created}</div>
              <div className="text-[11px] font-semibold text-emerald-600 uppercase mt-0.5">New Created</div>
            </div>
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-100 text-center">
              <div className="text-2xl font-extrabold text-blue-700">{importResult.updated}</div>
              <div className="text-[11px] font-semibold text-blue-600 uppercase mt-0.5">Updated</div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-100 text-center">
              <div className="text-2xl font-extrabold text-amber-700">{importResult.skipped}</div>
              <div className="text-[11px] font-semibold text-amber-600 uppercase mt-0.5">Duplicates</div>
            </div>
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100 text-center">
              <div className="text-2xl font-extrabold text-slate-700">{importResult.failed}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">Invalid</div>
            </div>
          </div>

          {/* Direct Navigation Links */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/admin/candidates"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-colors"
            >
              <Users className="w-4 h-4" />
              <span>View in Candidates Repository</span>
            </Link>

            <Link
              href="/recruiter/search"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs shadow-xs transition-colors"
            >
              <Search className="w-4 h-4 text-slate-400" />
              <span>Search in Recruiter Portal</span>
            </Link>

            <button
              onClick={() => {
                setStep(1);
                setSelectedFile(null);
                setPastedText('');
                setRawRows([]);
                setValidationResult(null);
                setImportResult(null);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Import Another File</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
