'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Database,
  Download,
  FileSpreadsheet,
  Info,
  Phone,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { planSpreadsheetBatches } from '@/lib/ingestion/spreadsheetBatches';
import {
  autoMapSpreadsheetHeaders,
  buildMappedSpreadsheetRecords,
  parsePastedSpreadsheetText,
  parseSpreadsheetFile,
  SPREADSHEET_FIELDS,
} from '@/lib/ingestion/spreadsheetParser';

// ── Toast ─────────────────────────────────────────────────────────────────────
function Toast({ message, type, onDismiss }: { message: string; type: 'success' | 'error'; onDismiss: () => void }) {
  return (
    <div className={`fixed top-5 right-5 z-50 flex items-start gap-3 px-5 py-3.5 rounded-2xl shadow-xl text-sm font-semibold max-w-sm ${
      type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
    }`}>
      {type === 'success' ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
      <span className="flex-1">{message}</span>
      <button onClick={onDismiss} className="ml-2 opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
    </div>
  );
}

// ── Session persistence across sidebar navigation ────────────────────────────
const SESSION_KEY = 'pinclouds_import_v1';

interface ImportSession {
  sourceName: string;
  fileHeaders: string[];
  rawRows: unknown[][];
  headerRowIndex: number;
  columnMapping: Record<string, string>;
  dedupStrategy: 'SKIP_EXISTING' | 'UPDATE_BLANK_FIELDS';
  batchIds: string[];
  progress: { batches: number; rows: number; created: number; updated: number; skipped: number; failed: number; duplicatePhone: number };
}

function saveImportSession(data: ImportSession) {
  try {
    const json = JSON.stringify(data);
    // Only save if under 4 MB; skip raw rows for very large files but keep progress
    if (json.length < 4 * 1024 * 1024) {
      sessionStorage.setItem(SESSION_KEY, json);
    } else {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...data, fileHeaders: [], rawRows: [] }));
    }
  } catch {}
}

function loadImportSession(): ImportSession | null {
  try {
    const json = sessionStorage.getItem(SESSION_KEY);
    return json ? (JSON.parse(json) as ImportSession) : null;
  } catch { return null; }
}

function clearImportSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
}
// ─────────────────────────────────────────────────────────────────────────────

function sanitizeCell(val: unknown): string {
  const s = String(val ?? '').trim();
  return s.length > 0 && /^[=+\-@|%]/.test(s) ? `\t${s}` : s;
}

// Candidate Name + Phone Number are FIRST (mandatory columns)
const TEMPLATE_HEADERS = [
  'Candidate Name', 'Phone Number', 'Email ID', 'Current Job Title', 'Total Work Experience',
  'Current Company', 'Current Location', 'Key Skills', 'Current Annual Salary', 'Notice Period',
  'Highest Education Level', 'Highest Education Stream', 'Highest Education Institute',
  'Year Of Passing', 'Current Functional Area', 'Current Industry', 'LinkedIn / Profile URL',
  'Gender', 'DOB', 'Preferred Location', 'Note',
];

const TEMPLATE_SAMPLE_ROWS = [
  [
    'Ahmad Suhaib', '9986329023', 'asnadvi2001@hotmail.com', 'HRC Specialist', '6 Yrs 5 Months',
    'Cisco Systems India', 'Delhi', 'HR Operations, Compliance, Employee Relations',
    'Rs. 8.65 Lacs', '4 weeks', 'M.A', 'Other', 'Jawaharlal Nehru University', '2006',
    'HR', 'IT - Software', 'https://linkedin.com/in/example', 'Male', '25 Feb 1979',
    'Noida, Gurugram', 'Verified profile',
  ],
  [
    'Nitin Chauhan', '9971909200', 'nitin1111119@yahoo.in', 'Recruiter', '8 Yrs 0 Month',
    'Pyramid IT Consulting', 'Delhi', 'Recruitment, Sourcing, Screening',
    'Rs. 6.05 Lacs', '2 weeks', 'B.A', 'Arts and Humanities', 'CMJ University', '2013',
    'Recruitment', 'IT - Software', '', 'Male', '19 Apr 1991', 'Noida, Delhi', 'Immediate joiner',
  ],
];

type PreviewFilter = 'all' | 'ready' | 'rejected' | 'duplicates';

export default function AdminImportCandidatesPage() {
  const [inputTab, setInputTab] = useState<'FILE' | 'PASTE'>('FILE');
  const [isDragOver, setIsDragOver] = useState(false);
  const [sourceName, setSourceName] = useState<string>('');
  const [pastedText, setPastedText] = useState('');
  const [fileHeaders, setFileHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<unknown[][]>([]);
  const [headerRowIndex, setHeaderRowIndex] = useState(0);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [showMapping, setShowMapping] = useState(false);
  const [showAdvancedFields, setShowAdvancedFields] = useState(false);
  const [dedupStrategy, setDedupStrategy] = useState<'SKIP_EXISTING' | 'UPDATE_BLANK_FIELDS'>('SKIP_EXISTING');
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');

  const batchIds = useRef<string[]>([]);
  const progress = useRef({ batches: 0, rows: 0, created: 0, updated: 0, skipped: 0, failed: 0, duplicatePhone: 0 });
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const [importResult, setImportResult] = useState<{
    total: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    duplicatePhoneCount: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore import state if user navigated away mid-import
  useEffect(() => {
    const saved = loadImportSession();
    if (!saved || !saved.sourceName) return;
    if (saved.fileHeaders.length > 0 && saved.rawRows.length > 0) {
      setSourceName(saved.sourceName);
      setFileHeaders(saved.fileHeaders);
      setRawRows(saved.rawRows);
      setHeaderRowIndex(saved.headerRowIndex ?? 0);
      setColumnMapping(saved.columnMapping ?? {});
      setDedupStrategy(saved.dedupStrategy ?? 'SKIP_EXISTING');
    }
    if (saved.progress && saved.progress.rows > 0) {
      progress.current = saved.progress;
      batchIds.current = saved.batchIds ?? [];
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasLoadedData = fileHeaders.length > 0 && rawRows.length > 0;

  const uniqueHeaders = useMemo(
    () => Array.from(new Set(fileHeaders.filter(Boolean))),
    [fileHeaders]
  );

  const mapped = useMemo(() => {
    if (!hasLoadedData) return null;
    return buildMappedSpreadsheetRecords(fileHeaders, rawRows, columnMapping, headerRowIndex + 2);
  }, [hasLoadedData, fileHeaders, rawRows, columnMapping, headerRowIndex]);

  const mappedFieldCount = useMemo(
    () => Object.values(columnMapping).filter(Boolean).length,
    [columnMapping]
  );

  const mandatoryMapped = columnMapping.name && columnMapping.phone;

  const resetProgress = () => {
    batchIds.current = [];
    progress.current = { batches: 0, rows: 0, created: 0, updated: 0, skipped: 0, failed: 0, duplicatePhone: 0 };
    setImportProgress(0);
    setImportResult(null);
  };

  const resetAll = () => {
    clearImportSession();
    setSourceName('');
    setPastedText('');
    setFileHeaders([]);
    setRawRows([]);
    setHeaderRowIndex(0);
    setColumnMapping({});
    setShowMapping(false);
    setShowAdvancedFields(false);
    setPreviewFilter('all');
    setError(null);
    resetProgress();
  };

  const loadParsedSheet = (
    name: string,
    parsed: { headers: string[]; rows: unknown[][]; headerRowIndex: number }
  ) => {
    if (!parsed.headers.some(Boolean) || parsed.rows.length === 0) {
      setError('No header row or candidate data found in the spreadsheet.');
      return;
    }
    const autoMap = autoMapSpreadsheetHeaders(parsed.headers);
    setSourceName(name);
    setFileHeaders(parsed.headers);
    setRawRows(parsed.rows);
    setHeaderRowIndex(parsed.headerRowIndex);
    setColumnMapping(autoMap);
    // Auto-expand column mapping if either mandatory column (Name or Phone) was not detected
    setShowMapping(!autoMap.name || !autoMap.phone);
    setPreviewFilter('all');
    resetProgress();
    // Persist so navigating to CV Upload and back restores the loaded file
    saveImportSession({
      sourceName: name,
      fileHeaders: parsed.headers,
      rawRows: parsed.rows,
      headerRowIndex: parsed.headerRowIndex,
      columnMapping: autoMap,
      dedupStrategy,
      batchIds: [],
      progress: { batches: 0, rows: 0, created: 0, updated: 0, skipped: 0, failed: 0, duplicatePhone: 0 },
    });
  };

  const handleDownloadTemplate = async () => {
    try {
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.aoa_to_sheet([TEMPLATE_HEADERS, ...TEMPLATE_SAMPLE_ROWS]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Candidates');
      XLSX.writeFile(wb, 'Pinclouds_Candidate_Import_Template.xlsx');
    } catch (err: any) {
      setError('Failed to generate template: ' + (err?.message || 'Unknown error'));
    }
  };

  const handleFileSelect = async (file: File) => {
    setError(null);
    if (file.size > 50 * 1024 * 1024) {
      setError('Spreadsheet exceeds the 50 MiB limit.');
      return;
    }
    try {
      const buffer = await file.arrayBuffer();
      const parsed = await parseSpreadsheetFile(buffer);
      loadParsedSheet(file.name, parsed);
    } catch (err: any) {
      setError('Failed to parse spreadsheet: ' + (err?.message || 'Invalid format'));
    }
  };

  const handleParsePasted = async () => {
    setError(null);
    if (!pastedText.trim()) {
      setError('Please paste spreadsheet rows (including headers).');
      return;
    }
    try {
      const parsed = await parsePastedSpreadsheetText(pastedText);
      loadParsedSheet('pasted_candidates.csv', parsed);
    } catch (err: any) {
      setError('Failed to parse pasted rows: ' + (err?.message || 'Invalid format'));
    }
  };

  const handleExecuteImport = async () => {
    if (!mapped || mapped.records.length === 0) {
      setError('No valid candidate rows to import.');
      return;
    }
    if (!columnMapping.name) {
      setShowMapping(true);
      setError('Please map the Candidate Name column before importing.');
      return;
    }
    if (!columnMapping.phone) {
      setShowMapping(true);
      setError('Please map the Phone Number column — it is required as the primary key.');
      return;
    }

    setImporting(true);
    setError(null);
    setImportProgress(Math.round((progress.current.rows * 100) / mapped.records.length));

    try {
      const batches = planSpreadsheetBatches(mapped.records);
      const saved = progress.current;
      for (const records of batches.slice(saved.batches)) {
        const batchId = (batchIds.current[saved.batches] ??= crypto.randomUUID());
        const abortCtrl = new AbortController();
        const abortTimer = setTimeout(() => abortCtrl.abort(), 5 * 60 * 1000);
        const response = await fetch('/api/admin/candidates/import-batch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            records,
            originalFileName: sourceName || 'candidates_import.xlsx',
            dedupStrategy,
            summaryOnly: true,
            batchId,
          }),
          signal: abortCtrl.signal,
        }).finally(() => clearTimeout(abortTimer));
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.success) {
          throw new Error(data.error || `Could not import batch (${response.status})`);
        }
        saved.created += data.createdCount;
        saved.updated += data.updatedCount;
        saved.skipped += data.skippedCount;
        saved.failed += data.failedCount;
        saved.duplicatePhone += data.duplicatePhoneCount ?? 0;
        saved.rows += records.length;
        saved.batches++;
        setImportProgress(Math.round((saved.rows * 100) / mapped.records.length));
        // Keep session in sync so navigation away allows resume
        saveImportSession({
          sourceName,
          fileHeaders,
          rawRows,
          headerRowIndex,
          columnMapping,
          dedupStrategy,
          batchIds: [...batchIds.current],
          progress: { ...saved },
        });
      }
      const result = {
        total: mapped.totalRows,
        created: saved.created,
        updated: saved.updated,
        skipped: saved.skipped,
        failed: (mapped?.invalidRows.length ?? 0) + saved.failed,
        duplicatePhoneCount: saved.duplicatePhone,
      };
      setImportResult(result);
      clearImportSession();
      const parts: string[] = [];
      if (result.created > 0) parts.push(`${result.created} created`);
      if (result.updated > 0) parts.push(`${result.updated} updated`);
      if (result.duplicatePhoneCount > 0) parts.push(`${result.duplicatePhoneCount} duplicate phone${result.duplicatePhoneCount > 1 ? 's' : ''}`);
      if (result.failed > 0) parts.push(`${result.failed} rejected`);
      setToast({ message: `Import complete — ${parts.join(', ')}`, type: result.failed > 0 && result.created === 0 && result.updated === 0 ? 'error' : 'success' });
    } catch (err: any) {
      setError('Import paused after ' + progress.current.rows + ' rows: ' + (err?.message || 'Please retry.'));
    } finally {
      setImporting(false);
    }
  };

  const handleDownloadInvalidCsv = () => {
    if (!mapped || mapped.invalidRows.length === 0) return;
    const headers = ['Row #', 'Name', 'Phone', 'Email', 'Role', 'Company', 'Location', 'Reason'];
    const csvLines = [
      headers.join(','),
      ...mapped.invalidRows.map((r) =>
        [
          sanitizeCell(r.rowNumber),
          sanitizeCell(r.name),
          sanitizeCell(r.phone),
          sanitizeCell(r.email),
          sanitizeCell(r.role),
          sanitizeCell(r.company),
          sanitizeCell(r.location),
          sanitizeCell(r.error),
        ]
          .map((v) => `"${v.replace(/"/g, '""')}"`)
          .join(',')
      ),
    ];
    const blob = new Blob(['﻿' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `import_rejected_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const visibleFields = showAdvancedFields
    ? SPREADSHEET_FIELDS
    : SPREADSHEET_FIELDS.filter((f) => f.core || f.required);

  // ── Categorised invalid rows for filter tabs ───────────────────────────────
  const rejectedMissingPhone = mapped?.invalidRows.filter(
    (r) => r.error === 'Missing phone number' || r.error === 'Invalid phone format'
  ) ?? [];
  const rejectedMissingName = mapped?.invalidRows.filter(
    (r) => r.error === 'Missing candidate name'
  ) ?? [];
  const rejectedDuplicatePhone = mapped?.invalidRows.filter(
    (r) => r.error === 'Duplicate phone in file'
  ) ?? [];

  const previewRows = useMemo(() => {
    if (!mapped) return [];
    if (previewFilter === 'ready') return mapped.records.slice(0, 20);
    if (previewFilter === 'rejected') return mapped.invalidRows.filter(
      (r) => r.error !== 'Duplicate phone in file'
    ).slice(0, 20) as any[];
    if (previewFilter === 'duplicates') return rejectedDuplicatePhone.slice(0, 20) as any[];
    // 'all': show ready first then rejected
    return [
      ...mapped.records.slice(0, 10),
      ...mapped.invalidRows.slice(0, 10),
    ];
  }, [mapped, previewFilter, rejectedDuplicatePhone]);

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}

      {/* Header */}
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
            Drop an Excel / CSV file — columns auto-map and import in one click.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          {(hasLoadedData || importResult) && (
            <button
              onClick={resetAll}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Batch</span>
            </button>
          )}
          <button
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-blue-600" />
            <span>Download Template (.xlsx)</span>
          </button>
        </div>
      </div>

      {/* Mandatory fields callout */}
      <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 flex flex-col sm:flex-row gap-4">
        <div className="flex-1">
          <div className="flex items-center gap-2 mb-2">
            <Info className="w-4 h-4 text-blue-600 flex-shrink-0" />
            <span className="text-xs font-bold text-blue-800 uppercase tracking-wide">Required Columns (2)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold">
              Candidate Name *
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-bold">
              <Phone className="w-3 h-3" />
              Phone Number * (Primary Key)
            </span>
          </div>
          <p className="text-[11px] text-blue-700 mt-2">
            Phone is the unique identifier — rows without a valid phone are <strong>never uploaded</strong>.
            Two candidates with different phones are always kept as separate records, even if they share the same email.
          </p>
        </div>
        <div className="flex-1 border-l border-blue-200 pl-4 hidden sm:block">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">Optional Columns</div>
          <div className="flex flex-wrap gap-1.5">
            {['Email', 'Role', 'Experience', 'Company', 'Location', 'Skills', 'Salary', 'Notice Period', 'Education', 'LinkedIn'].map((f) => (
              <span key={f} className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium">{f}</span>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Missing optional fields stay blank — no placeholder values are invented.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-3">
          <XCircle className="w-5 h-5 flex-shrink-0 text-red-500 mt-0.5" />
          <div className="flex-1 font-medium">{error}</div>
          <button onClick={() => setError(null)} className="text-red-400 hover:text-red-600 text-xs font-bold">
            Dismiss
          </button>
        </div>
      )}

      {/* Resume banner — shown when user navigated away mid-import and came back */}
      {hasLoadedData && !importResult && progress.current.rows > 0 && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 flex items-center gap-3 text-xs">
          <RefreshCw className="w-4 h-4 text-blue-500 flex-shrink-0" />
          <span className="text-blue-800 font-semibold">
            Import paused at {progress.current.rows} of {mapped?.records.length ?? '?'} rows
            ({progress.current.created} created, {progress.current.updated} updated).
          </span>
          <span className="text-blue-600">Click &ldquo;Resume Import&rdquo; below to continue.</span>
        </div>
      )}

      {/* VIEW 1: Drop File or Paste */}
      {!hasLoadedData && !importResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <button
              onClick={() => setInputTab('FILE')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                inputTab === 'FILE' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Upload Spreadsheet (.xlsx, .xls, .csv)</span>
            </button>
            <button
              onClick={() => setInputTab('PASTE')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 ${
                inputTab === 'PASTE' ? 'bg-blue-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ClipboardPaste className="w-4 h-4" />
              <span>Paste Rows</span>
            </button>
          </div>

          {inputTab === 'FILE' ? (
            <div
              onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files?.[0]) void handleFileSelect(e.dataTransfer.files[0]);
              }}
              onClick={() => document.getElementById('file-input')?.click()}
              className={`border-2 border-dashed rounded-2xl p-10 text-center flex flex-col items-center justify-center gap-3 transition-all cursor-pointer ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50 scale-[1.01]'
                  : 'border-slate-200 bg-slate-50/50 hover:border-blue-400 hover:bg-blue-50/30'
              }`}
            >
              <input
                id="file-input"
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void handleFileSelect(file);
                }}
              />
              <div className={`w-14 h-14 rounded-2xl flex items-center justify-center shadow-xs transition-colors ${isDragOver ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-600'}`}>
                <Upload className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-bold text-slate-800">
                  {isDragOver ? 'Drop to load file' : 'Drop your spreadsheet here or click to browse'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  .xlsx, .xls, .csv exports from Shine, Naukri, LinkedIn, etc. · Max 50 MiB
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <textarea
                rows={8}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={'Candidate Name\tPhone Number\tEmail ID\tCurrent Job Title\nAhmad Suhaib\t9986329023\tasnadvi2001@hotmail.com\tHRC Specialist'}
                className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex justify-end">
                <button
                  onClick={() => void handleParsePasted()}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm transition-colors"
                >
                  Load Pasted Rows
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Mapped Preview + Import */}
      {hasLoadedData && mapped && !importResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-5">
          {/* File + stats header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <div className="text-sm font-bold text-slate-900">{sourceName}</div>
                <div className="text-xs text-slate-500">
                  {mappedFieldCount}/{fileHeaders.filter(Boolean).length} columns matched
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Missing mandatory column warnings */}
              {!columnMapping.name && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-[11px] font-bold">
                  <AlertTriangle className="w-3 h-3" /> Name not mapped
                </span>
              )}
              {!columnMapping.phone && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-100 text-red-700 text-[11px] font-bold">
                  <AlertTriangle className="w-3 h-3" /> Phone not mapped
                </span>
              )}
              <button
                type="button"
                disabled={importing}
                onClick={() => setShowMapping((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                <span>Map Columns</span>
                {showMapping ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={resetAll}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:text-slate-800 hover:bg-slate-100"
              >
                Change File
              </button>
            </div>
          </div>

          {/* Validation Summary Pills */}
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
              {mapped.records.length} Ready to Import
            </span>
            {rejectedMissingPhone.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                <XCircle className="w-3.5 h-3.5" />
                {rejectedMissingPhone.length} Missing / Invalid Phone
              </span>
            )}
            {rejectedMissingName.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-700 text-xs font-bold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {rejectedMissingName.length} Missing Name
              </span>
            )}
            {rejectedDuplicatePhone.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 text-xs font-bold">
                <Phone className="w-3.5 h-3.5" />
                {rejectedDuplicatePhone.length} Duplicate Phone in File
              </span>
            )}
          </div>

          {/* Column Mapping Drawer */}
          {showMapping && (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800">
                  Column Mapping
                  {(!columnMapping.name || !columnMapping.phone) && (
                    <span className="text-red-600 ml-2">
                      — Map {!columnMapping.name ? 'Candidate Name' : ''}{!columnMapping.name && !columnMapping.phone ? ' & ' : ''}{!columnMapping.phone ? 'Phone Number' : ''} to continue
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAdvancedFields((v) => !v)}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {showAdvancedFields ? 'Show Core Fields Only' : `Show All ${SPREADSHEET_FIELDS.length} Fields`}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {visibleFields.map((sf) => (
                  <div key={sf.key} className="space-y-1">
                    <label className={`text-[11px] font-semibold block ${sf.required ? 'text-blue-700' : 'text-slate-700'}`}>
                      {sf.label}
                      {sf.required && <span className="text-red-500 ml-1">* Required</span>}
                    </label>
                    <select
                      value={columnMapping[sf.key] || ''}
                      onChange={(e) => {
                        resetProgress();
                        setColumnMapping((prev) => ({ ...prev, [sf.key]: e.target.value }));
                      }}
                      className={`w-full rounded-lg border py-1.5 px-2 text-xs bg-white text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500 ${
                        sf.required && !columnMapping[sf.key]
                          ? 'border-red-300 ring-1 ring-red-200'
                          : 'border-slate-200'
                      }`}
                    >
                      <option value="">-- Not mapped --</option>
                      {uniqueHeaders.map((header) => (
                        <option key={header} value={header}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dedup Strategy — updated copy for phone-primary */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600">
              <span className="font-bold text-slate-800 mr-1.5">Existing Phone Match:</span>
              When a candidate with the same phone already exists in the database:
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => setDedupStrategy('SKIP_EXISTING')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  dedupStrategy === 'SKIP_EXISTING'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
                title="Skip the row entirely — the existing candidate record is left unchanged"
              >
                Skip Existing Phone
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={() => setDedupStrategy('UPDATE_BLANK_FIELDS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  dedupStrategy === 'UPDATE_BLANK_FIELDS'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
                title="Fill in only the fields that are blank on the existing candidate — never overwrite filled data"
              >
                Update Missing Fields
              </button>
            </div>
          </div>

          {/* Preview Filter Tabs + Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2">
              {(
                [
                  { key: 'all', label: 'All', count: (mapped.records.length + mapped.invalidRows.length) },
                  { key: 'ready', label: 'Ready', count: mapped.records.length },
                  { key: 'rejected', label: 'Rejected', count: rejectedMissingPhone.length + rejectedMissingName.length },
                  { key: 'duplicates', label: 'Duplicate Phones', count: rejectedDuplicatePhone.length },
                ] as { key: PreviewFilter; label: string; count: number }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPreviewFilter(tab.key)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    previewFilter === tab.key
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-500 hover:bg-slate-200'
                  }`}
                >
                  {tab.label} <span className="opacity-70">({tab.count})</span>
                </button>
              ))}
              <span className="ml-auto text-[11px] text-slate-400">showing top 20</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50/50 text-slate-500 border-b border-slate-100 text-[11px]">
                  <tr>
                    <th className="py-2 px-3">Row</th>
                    <th className="py-2 px-3">Name</th>
                    <th className="py-2 px-3">Phone (E.164)</th>
                    <th className="py-2 px-3">Role / Company</th>
                    <th className="py-2 px-3">Location</th>
                    <th className="py-2 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((cand: any) => {
                    const isRejected = 'error' in cand;
                    return (
                      <tr key={`${cand.rowNumber}-${isRejected}`} className={`hover:bg-slate-50/60 ${isRejected ? 'bg-red-50/30' : ''}`}>
                        <td className="py-2 px-3 text-slate-400 font-mono text-[11px]">{cand.rowNumber}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">{cand.name || <span className="text-slate-300 italic">—</span>}</td>
                        <td className="py-2 px-3 font-mono text-slate-700">
                          {cand.phoneE164
                            ? <span className="text-emerald-700">{cand.phoneE164}</span>
                            : cand.phone
                              ? <span className="text-red-500">{cand.phone} <span className="font-normal">(invalid)</span></span>
                              : <span className="text-red-400 italic">missing</span>
                          }
                        </td>
                        <td className="py-2 px-3 text-slate-700">
                          {cand.role || <span className="text-slate-300">—</span>}
                          {cand.company ? <span className="text-slate-400"> · {cand.company}</span> : null}
                        </td>
                        <td className="py-2 px-3 text-slate-600">{cand.location || '—'}</td>
                        <td className="py-2 px-3">
                          {isRejected ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-100 text-red-700 text-[10px] font-bold">
                              <XCircle className="w-2.5 h-2.5" /> {cand.error}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 text-[10px] font-bold">
                              <CheckCircle2 className="w-2.5 h-2.5" /> Ready
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {previewRows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-xs text-slate-400">No rows in this category</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <div>
              {mapped.invalidRows.length > 0 && (
                <button
                  type="button"
                  onClick={handleDownloadInvalidCsv}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <Download className="w-3.5 h-3.5 text-red-500" />
                  <span>Download {mapped.invalidRows.length} Rejected Row{mapped.invalidRows.length === 1 ? '' : 's'} (.csv)</span>
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleExecuteImport()}
              disabled={importing || mapped.records.length === 0 || !mandatoryMapped}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {importing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Importing ({importProgress}%)...</span>
                </>
              ) : (
                <>
                  <Database className="w-4 h-4" />
                  <span>
                    {progress.current.rows > 0
                      ? `Resume Import (${mapped.records.length - progress.current.rows} left)`
                      : `Import ${mapped.records.length} Candidate${mapped.records.length === 1 ? '' : 's'}`}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* VIEW 3: Completion Summary */}
      {importResult && (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-sm space-y-6">
          <div className="text-center space-y-3">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto shadow-sm">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">Import Complete</h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Candidates from <span className="font-semibold text-slate-700">{sourceName}</span> are indexed and searchable.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 max-w-3xl mx-auto">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="text-2xl font-extrabold text-slate-900">{importResult.total}</div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase mt-0.5">Total Rows</div>
            </div>
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-100">
              <div className="text-2xl font-extrabold text-emerald-700">{importResult.created}</div>
              <div className="text-[11px] font-semibold text-emerald-600 uppercase mt-0.5">Created</div>
            </div>
            <div className="p-4 rounded-xl bg-blue-50 border border-blue-100">
              <div className="text-2xl font-extrabold text-blue-700">{importResult.updated}</div>
              <div className="text-[11px] font-semibold text-blue-600 uppercase mt-0.5">Updated</div>
            </div>
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-100">
              <div className="text-2xl font-extrabold text-amber-700">{importResult.duplicatePhoneCount}</div>
              <div className="text-[11px] font-semibold text-amber-600 uppercase mt-0.5">Duplicate Phones</div>
            </div>
            <div className="p-4 rounded-xl bg-red-50 border border-red-100">
              <div className="text-2xl font-extrabold text-red-700">{importResult.failed}</div>
              <div className="text-[11px] font-semibold text-red-500 uppercase mt-0.5">Rejected</div>
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {/* Download rejected CSV is kept available even after import */}
            {mapped && mapped.invalidRows.length > 0 && (
              <button
                type="button"
                onClick={handleDownloadInvalidCsv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
              >
                <Download className="w-3.5 h-3.5 text-red-500" />
                <span>Download {mapped.invalidRows.length} Rejected Rows (.csv)</span>
              </button>
            )}
            <Link
              href="/admin/candidates"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
            >
              <Users className="w-4 h-4" />
              <span>View Candidates</span>
            </Link>
            <Link
              href="/recruiter/search"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs"
            >
              <Search className="w-4 h-4 text-slate-400" />
              <span>Open Search</span>
            </Link>
            <button
              onClick={resetAll}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-slate-500 hover:text-slate-800 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>New Batch</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
