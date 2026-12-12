'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2, ChevronDown, ChevronUp, Edit2, ExternalLink,
  FileText, Info, Loader2, Phone, RotateCcw, Save, UploadCloud,
  Users, X, XCircle,
} from 'lucide-react';
import type { IngestSingleCvOutcome } from '@/lib/ingestion/cvIngestor';
import { formatBytes } from '@/lib/utils';

// ── Types ─────────────────────────────────────────────────────────────────────
type FileStatus = 'queued' | 'uploading' | 'completed' | 'needs_review' | 'duplicate' | 'failed';
type UploadStep = 'select' | 'uploading' | 'done';

interface FileItem {
  id: string;
  file: File;
  status: FileStatus;
  result?: IngestSingleCvOutcome;
  error?: string;
  editing?: boolean;
  editName?: string;
  editRole?: string;
  editPhone?: string;
  editSaving?: boolean;
  editError?: string;
}

// Serialisable version saved to sessionStorage (no File object)
interface SavedFileResult {
  id: string;
  name: string;
  size: number;
  status: FileStatus;
  result?: IngestSingleCvOutcome;
  error?: string;
}

interface BatchSession {
  savedAt: number;
  inProgress: boolean;
  results: SavedFileResult[];
}

const SESSION_KEY = 'pinclouds_cv_batch_v1';
const CONCURRENCY = 4;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

function saveSession(session: BatchSession) {
  try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch {}
}
function loadSession(): BatchSession | null {
  try { return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null'); } catch { return null; }
}
function clearSession() {
  try { sessionStorage.removeItem(SESSION_KEY); } catch {}
}

// ── Toast ─────────────────────────────────────────────────────────────────────
interface ToastProps { message: string; type: 'success' | 'error'; onDismiss: () => void }
function Toast({ message, type, onDismiss }: ToastProps) {
  return (
    <div className={`fixed top-5 right-5 z-50 flex items-start gap-3 px-5 py-3.5 rounded-2xl shadow-xl text-sm font-semibold max-w-sm transition-all animate-in slide-in-from-right-5 ${
      type === 'success' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white'
    }`}>
      {type === 'success' ? <CheckCircle2 className="w-4 h-4 mt-0.5 flex-shrink-0" /> : <XCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />}
      <span className="flex-1">{message}</span>
      <button onClick={onDismiss} className="ml-2 opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
    </div>
  );
}

// ── Status helpers ─────────────────────────────────────────────────────────────
const STATUS_STYLES: Record<FileStatus, string> = {
  queued: 'bg-slate-100 text-slate-500',
  uploading: 'bg-blue-50 text-blue-600',
  completed: 'bg-emerald-50 text-emerald-700',
  needs_review: 'bg-amber-50 text-amber-700',
  duplicate: 'bg-slate-100 text-slate-700',
  failed: 'bg-red-50 text-red-700',
};
const STATUS_LABELS: Record<FileStatus, string> = {
  queued: 'Queued', uploading: 'Uploading…', completed: 'Created',
  needs_review: 'Needs Review', duplicate: 'Duplicate', failed: 'Failed',
};

function StatusBadge({ item }: { item: FileItem | SavedFileResult }) {
  const isUpdated = item.result?.dedupAction === 'version_updated';
  if (isUpdated) {
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
      Updated v{item.result?.versionNumber ?? 2}
    </span>;
  }
  return <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[item.status]}`}>
    {item.status === 'uploading' && <Loader2 className="w-3 h-3 animate-spin" />}
    {STATUS_LABELS[item.status]}
  </span>;
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function AdminUploadPage() {
  const [step, setStep] = useState<UploadStep>('select');
  const [fileItems, setFileItems] = useState<FileItem[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [resumeBanner, setResumeBanner] = useState(false);

  // Tracks results even if component unmounts mid-upload (closures survive unmount)
  const savedResultsRef = useRef<Map<string, SavedFileResult>>(new Map());
  const uploadingRef = useRef(false);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  // Restore session on mount
  useEffect(() => {
    const session = loadSession();
    if (!session) return;
    if (session.inProgress) {
      setResumeBanner(true);
    }
    if (session.results.length > 0) {
      // Restore completed results (no File objects, so show as summary only)
      const done = session.results.filter((r) => r.status !== 'queued' && r.status !== 'uploading');
      if (done.length > 0 && !session.inProgress) {
        // Restore done session as "done" step (read-only view, no File objects)
        setStep('done');
        // We store restored results in fileItems WITHOUT file objects — handled in table render
        setFileItems(done.map((r) => ({ id: r.id, file: null as unknown as File, status: r.status, result: r.result, error: r.error })));
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<FileItem>) => {
    setFileItems((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);

  const persistResult = useCallback((id: string, item: Partial<SavedFileResult>) => {
    const existing = savedResultsRef.current.get(id) ?? { id, name: '', size: 0, status: 'queued' as FileStatus };
    const updated = { ...existing, ...item };
    savedResultsRef.current.set(id, updated);
    saveSession({ savedAt: Date.now(), inProgress: uploadingRef.current, results: Array.from(savedResultsRef.current.values()) });
  }, []);

  const addFiles = (newFiles: File[]) => {
    setBatchError(null);
    let list = newFiles;
    if (list.length > 100) { setBatchError('Maximum 100 files per batch — first 100 kept.'); list = list.slice(0, 100); }
    const items: FileItem[] = list.map((file) => ({
      id: crypto.randomUUID(),
      file,
      status: file.size > MAX_FILE_SIZE ? 'failed' : 'queued',
      error: file.size > MAX_FILE_SIZE ? 'File exceeds 10 MiB limit' : undefined,
    }));
    setFileItems((prev) => [...prev, ...items]);
    items.forEach((item) => persistResult(item.id, { id: item.id, name: item.file.name, size: item.file.size, status: item.status, error: item.error }));
  };

  const uploadOne = useCallback(async (item: FileItem) => {
    updateItem(item.id, { status: 'uploading', error: undefined });
    persistResult(item.id, { status: 'uploading' });
    try {
      const form = new FormData();
      form.append('files', item.file);
      const res = await fetch('/api/admin/cvs/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        const errorMsg = data.error || `HTTP ${res.status}`;
        updateItem(item.id, { status: 'failed', error: errorMsg });
        persistResult(item.id, { status: 'failed', error: errorMsg });
        return;
      }
      const outcome: IngestSingleCvOutcome | undefined = Array.isArray(data.results) ? data.results[0] : data.result;
      if (!outcome) {
        updateItem(item.id, { status: 'failed', error: 'No result returned' });
        persistResult(item.id, { status: 'failed', error: 'No result returned' });
        return;
      }
      const finalStatus = outcome.status as FileStatus;
      updateItem(item.id, { status: finalStatus, result: outcome, error: outcome.error });
      persistResult(item.id, { status: finalStatus, result: outcome, error: outcome.error });
    } catch (err: any) {
      const msg = err.message || 'Network error';
      updateItem(item.id, { status: 'failed', error: msg });
      persistResult(item.id, { status: 'failed', error: msg });
    }
  }, [updateItem, persistResult]);

  const runPool = useCallback(async (items: FileItem[]) => {
    let idx = 0;
    const worker = async () => { while (true) { const i = idx++; if (i >= items.length) return; await uploadOne(items[i]); } };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  }, [uploadOne]);

  const handleStartUpload = async () => {
    const queued = fileItems.filter((f) => f.status === 'queued');
    if (queued.length === 0) return;
    setStep('uploading');
    setBatchError(null);
    uploadingRef.current = true;
    saveSession({ savedAt: Date.now(), inProgress: true, results: Array.from(savedResultsRef.current.values()) });
    try {
      await runPool(queued);
    } catch (err: any) {
      setBatchError(err.message || 'Unexpected error');
    } finally {
      uploadingRef.current = false;
      setStep('done');
      // Build toast message from final counts
      setFileItems((prev) => {
        const created = prev.filter((f) => f.status === 'completed').length;
        const updated = prev.filter((f) => f.result?.dedupAction === 'version_updated').length;
        const dups = prev.filter((f) => f.status === 'duplicate').length;
        const failed = prev.filter((f) => f.status === 'failed').length;
        const review = prev.filter((f) => f.status === 'needs_review').length;
        const parts: string[] = [];
        if (created - updated > 0) parts.push(`${created - updated} created`);
        if (updated > 0) parts.push(`${updated} updated`);
        if (dups > 0) parts.push(`${dups} duplicate${dups > 1 ? 's' : ''}`);
        if (review > 0) parts.push(`${review} needs review`);
        if (failed > 0) parts.push(`${failed} failed`);
        const msg = `${prev.length} CV${prev.length > 1 ? 's' : ''} processed — ${parts.join(', ')}`;
        setToast({ message: msg, type: failed > 0 ? 'error' : 'success' });
        saveSession({ savedAt: Date.now(), inProgress: false, results: Array.from(savedResultsRef.current.values()) });
        return prev;
      });
    }
  };

  const handleRetrySingle = async (item: FileItem) => {
    if (!item.file) return;
    updateItem(item.id, { status: 'queued', error: undefined, result: undefined });
    await uploadOne({ ...item, status: 'queued', error: undefined, result: undefined });
  };

  const handleRetryFailed = async () => {
    const failed = fileItems.filter((f) => f.status === 'failed' && f.file);
    if (!failed.length) return;
    failed.forEach((f) => updateItem(f.id, { status: 'queued', error: undefined, result: undefined }));
    uploadingRef.current = true;
    try {
      await runPool(failed.map((f) => ({ ...f, status: 'queued' as FileStatus, error: undefined, result: undefined })));
    } finally {
      uploadingRef.current = false;
    }
  };

  const handleSaveEdit = async (item: FileItem) => {
    if (!item.result?.cvId) return;
    updateItem(item.id, { editSaving: true, editError: undefined });
    try {
      const res = await fetch(`/api/admin/cvs/${item.result.cvId}/metadata`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: item.editName || undefined,
          designation_original: item.editRole || undefined,
          processing_status: item.status === 'needs_review' ? 'completed' : undefined,
        }),
      });
      if (!res.ok) { const d = await res.json(); throw new Error(d.error || `HTTP ${res.status}`); }
      updateItem(item.id, { editing: false, editSaving: false, status: 'completed', result: { ...item.result, candidateName: item.editName || item.result.candidateName } });
      setToast({ message: `${item.editName || item.result?.candidateName} — saved`, type: 'success' });
    } catch (err: any) {
      updateItem(item.id, { editSaving: false, editError: err.message });
    }
  };

  const handleNewBatch = () => {
    clearSession();
    savedResultsRef.current.clear();
    setFileItems([]);
    setStep('select');
    setBatchError(null);
    setResumeBanner(false);
  };

  const counts = {
    total: fileItems.length,
    queued: fileItems.filter((f) => f.status === 'queued').length,
    uploading: fileItems.filter((f) => f.status === 'uploading').length,
    completed: fileItems.filter((f) => f.status === 'completed').length,
    needsReview: fileItems.filter((f) => f.status === 'needs_review').length,
    duplicate: fileItems.filter((f) => f.status === 'duplicate').length,
    failed: fileItems.filter((f) => f.status === 'failed').length,
  };
  const doneCount = counts.completed + counts.needsReview + counts.duplicate + counts.failed;
  const progress = counts.total > 0 ? Math.round((doneCount * 100) / counts.total) : 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-400 mb-1">
            <Link href="/admin" className="hover:text-blue-600">Admin Console</Link>
            <span>/</span>
            <span className="text-slate-800">CV Upload</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Single &amp; Batch CV Upload</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Upload up to 100 candidate resumes · PDF, DOC, DOCX, JPG, PNG · AI extracts data automatically
          </p>
        </div>
        {step === 'done' && (
          <button onClick={handleNewBatch} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm self-start">
            <UploadCloud className="w-4 h-4" /> New Batch
          </button>
        )}
      </div>

      {/* Resume banner */}
      {resumeBanner && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 flex items-center gap-3 text-xs">
          <Info className="w-4 h-4 text-blue-500 flex-shrink-0" />
          <span className="text-blue-800 font-semibold flex-1">
            A batch was uploading when you last left this page. The uploads may have continued in the background.
          </span>
          <Link href="/admin/cvs" className="text-blue-600 font-bold underline underline-offset-2 whitespace-nowrap">
            View CV Processing →
          </Link>
          <button onClick={() => setResumeBanner(false)} className="text-blue-400 hover:text-blue-700 ml-1"><X className="w-4 h-4" /></button>
        </div>
      )}

      {batchError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start gap-2">
          <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" />
          <span className="flex-1">{batchError}</span>
          <button onClick={() => setBatchError(null)} className="text-red-400 hover:text-red-600">Dismiss</button>
        </div>
      )}

      {/* Step 1: Select files (drop zone — hidden when uploading/done) */}
      {step !== 'done' && (
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setIsDragOver(false); if (e.dataTransfer.files?.length) addFiles(Array.from(e.dataTransfer.files)); }}
          onClick={() => step === 'select' && document.getElementById('cv-file-input')?.click()}
          className={`bg-white border-2 border-dashed rounded-2xl p-10 text-center flex flex-col items-center gap-3 transition-all ${
            step === 'uploading' ? 'opacity-40 pointer-events-none cursor-not-allowed' : 'cursor-pointer'
          } ${isDragOver ? 'border-blue-500 bg-blue-50 scale-[1.01]' : 'border-slate-200 hover:border-blue-400 hover:bg-blue-50/20'}`}
        >
          <input
            id="cv-file-input"
            type="file"
            multiple
            accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
            className="sr-only"
            onChange={(e) => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = ''; }}
          />
          <div className={`w-14 h-14 rounded-2xl flex items-center justify-center ${isDragOver ? 'bg-blue-500 text-white' : 'bg-blue-100 text-blue-600'}`}>
            <UploadCloud className="w-7 h-7" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-800">{isDragOver ? 'Drop files to add' : fileItems.length > 0 ? 'Drop more files or click to add' : 'Drop resumes here or click to browse'}</p>
            <p className="text-xs text-slate-400 mt-1">PDF, DOC, DOCX, JPG, PNG · max 10 MiB each · up to 100 files</p>
          </div>
          {step === 'select' && fileItems.length === 0 && (
            <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-sm">
              Choose Files
            </span>
          )}
        </div>
      )}

      {/* File list */}
      {fileItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {/* Header */}
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-bold text-slate-900 text-sm">
                {step === 'select' && `${counts.total} file${counts.total !== 1 ? 's' : ''} selected`}
                {step === 'uploading' && `Uploading… ${doneCount}/${counts.total}`}
                {step === 'done' && 'Batch Complete'}
              </span>
              {step === 'uploading' && (
                <span className="ml-2 text-xs text-slate-400 font-medium">({counts.uploading} in progress)</span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {step === 'uploading' && (
                <span className="inline-flex items-center gap-1.5 text-xs text-blue-600 font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin" /> Processing…
                </span>
              )}
              {step === 'select' && (
                <>
                  <button onClick={() => { setFileItems([]); savedResultsRef.current.clear(); }} className="px-3 py-1.5 text-xs text-slate-500 hover:text-red-600 font-semibold">
                    Clear all
                  </button>
                  <button
                    onClick={() => void handleStartUpload()}
                    disabled={counts.queued === 0}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm disabled:opacity-50 transition-colors"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    Process {counts.queued} File{counts.queued !== 1 ? 's' : ''} →
                  </button>
                </>
              )}
              {step === 'done' && counts.failed > 0 && fileItems.some((f) => f.status === 'failed' && f.file) && (
                <button
                  onClick={() => void handleRetryFailed()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-bold"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Retry {counts.failed} Failed
                </button>
              )}
            </div>
          </div>

          {/* Progress bar */}
          {step === 'uploading' && (
            <div className="h-1.5 bg-slate-100">
              <div
                className="h-full bg-blue-500 transition-all duration-300 rounded-r-full"
                style={{ width: `${progress}%` }}
              />
            </div>
          )}

          {/* Summary pills (after upload starts) */}
          {step !== 'select' && (
            <div className="px-6 py-4 grid grid-cols-2 sm:grid-cols-4 gap-3 border-b border-slate-100">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100 text-center">
                <div className="text-xl font-extrabold text-emerald-700">{counts.completed}</div>
                <div className="text-[11px] font-semibold text-emerald-600">Created / Updated</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-100 text-center">
                <div className="text-xl font-extrabold text-amber-700">{counts.needsReview}</div>
                <div className="text-[11px] font-semibold text-amber-600">Needs Review</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-center">
                <div className="text-xl font-extrabold text-slate-700">{counts.duplicate}</div>
                <div className="text-[11px] font-semibold text-slate-500">Duplicate</div>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-100 text-center">
                <div className="text-xl font-extrabold text-red-700">{counts.failed}</div>
                <div className="text-[11px] font-semibold text-red-500">Failed</div>
              </div>
            </div>
          )}

          {/* Per-file table */}
          <div className="max-h-[520px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-100 text-slate-500 text-[11px]">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">File</th>
                  <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Size</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-3 font-semibold">Extracted Name</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {fileItems.map((item) => (
                  <React.Fragment key={item.id}>
                    <tr className={`hover:bg-slate-50/50 ${item.status === 'failed' ? 'bg-red-50/20' : item.status === 'needs_review' ? 'bg-amber-50/20' : ''}`}>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2 max-w-[180px] sm:max-w-xs">
                          <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                          <span className="truncate font-medium text-slate-800">{item.file?.name ?? '—'}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap hidden sm:table-cell">
                        {item.file ? formatBytes(item.file.size) : '—'}
                      </td>
                      <td className="py-2.5 px-3"><StatusBadge item={item} /></td>
                      <td className="py-2.5 px-3 text-slate-600 text-[11px] max-w-[160px] truncate">
                        {item.error
                          ? <span className="text-red-500">{item.error}</span>
                          : item.result?.candidateName
                            ? item.result.candidateName
                            : item.status === 'queued'
                              ? <span className="text-slate-300">—</span>
                              : item.status === 'uploading'
                                ? <span className="text-blue-400">Extracting…</span>
                                : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {/* View candidate link */}
                          {item.result?.cvId && (
                            <Link
                              href={`/admin/cvs/${item.result.cvId}`}
                              className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-semibold text-[11px]"
                            >
                              Inspect <ExternalLink className="w-3 h-3" />
                            </Link>
                          )}
                          {/* Edit button for completed / needs_review */}
                          {(item.status === 'completed' || item.status === 'needs_review') && item.result?.cvId && (
                            <button
                              onClick={() => updateItem(item.id, {
                                editing: !item.editing,
                                editName: item.result?.candidateName ?? '',
                                editRole: '',
                                editError: undefined,
                              })}
                              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 font-semibold text-[11px]"
                            >
                              <Edit2 className="w-3 h-3" />
                              {item.editing ? 'Cancel' : 'Edit'}
                              {item.editing ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          )}
                          {/* Retry for failed */}
                          {item.status === 'failed' && item.file && (
                            <button
                              onClick={() => void handleRetrySingle(item)}
                              className="inline-flex items-center gap-1 text-amber-700 hover:text-amber-900 font-semibold text-[11px]"
                            >
                              <RotateCcw className="w-3 h-3" /> Retry
                            </button>
                          )}
                          {/* Remove queued file */}
                          {item.status === 'queued' && step === 'select' && (
                            <button
                              onClick={() => { setFileItems((p) => p.filter((f) => f.id !== item.id)); savedResultsRef.current.delete(item.id); }}
                              className="text-slate-400 hover:text-red-600 text-[11px]"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Inline edit row */}
                    {item.editing && item.result?.cvId && (
                      <tr className="bg-slate-50 border-b border-slate-100">
                        <td colSpan={5} className="px-4 py-3">
                          <div className="flex flex-wrap items-end gap-3">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Candidate Name</label>
                              <input
                                value={item.editName ?? ''}
                                onChange={(e) => updateItem(item.id, { editName: e.target.value })}
                                className="w-52 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                placeholder="Full name"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Job Title / Role</label>
                              <input
                                value={item.editRole ?? ''}
                                onChange={(e) => updateItem(item.id, { editRole: e.target.value })}
                                className="w-44 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                placeholder="e.g. HR Manager"
                              />
                            </div>
                            {item.editError && (
                              <span className="text-xs text-red-600 font-semibold">{item.editError}</span>
                            )}
                            <button
                              onClick={() => void handleSaveEdit(item)}
                              disabled={item.editSaving}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
                            >
                              {item.editSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                              {item.editSaving ? 'Saving…' : 'Save Changes'}
                            </button>
                            {item.status === 'needs_review' && (
                              <span className="text-[11px] text-amber-700 font-semibold">Saving will mark as Completed.</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>

          {/* Footer actions when done */}
          {step === 'done' && (
            <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Link href="/admin/cvs" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600">
                  <FileText className="w-4 h-4" /> CV Processing
                </Link>
                <Link href="/admin/candidates" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600">
                  <Users className="w-4 h-4" /> All Candidates
                </Link>
              </div>
              <button
                onClick={handleNewBatch}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-sm"
              >
                <UploadCloud className="w-4 h-4" /> New Batch
              </button>
            </div>
          )}
        </div>
      )}

      {/* Duplicate / needs_review help callout */}
      {step === 'done' && (counts.duplicate > 0 || counts.needsReview > 0) && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3 text-xs">
          <Info className="w-4 h-4 text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-amber-800">
            {counts.duplicate > 0 && (
              <p><strong>{counts.duplicate} duplicate{counts.duplicate > 1 ? 's' : ''}</strong> — a CV for this candidate already exists. Use Inspect → to view the existing record.</p>
            )}
            {counts.needsReview > 0 && (
              <p className="mt-1"><strong>{counts.needsReview} needs review</strong> — low-text or image-only files. Click <strong>Edit</strong> to enter name &amp; role manually, then Save to mark as Complete.</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
