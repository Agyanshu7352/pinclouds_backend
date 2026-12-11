'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import {
  UploadCloud, FileText, ExternalLink, Loader2, RotateCcw, XCircle,
} from 'lucide-react';
import type { IngestSingleCvOutcome } from '@/lib/ingestion/cvIngestor';
import { formatBytes } from '@/lib/utils';

type FileStatus = 'queued' | 'uploading' | 'completed' | 'needs_review' | 'duplicate' | 'failed';

interface FileItem {
  id: string;
  file: File;
  status: FileStatus;
  result?: IngestSingleCvOutcome;
  error?: string;
}

const CONCURRENCY = 4;
const MAX_FILE_SIZE = 10 * 1024 * 1024;

const STATUS_STYLES: Record<FileStatus, string> = {
  queued: 'bg-slate-100 text-slate-500',
  uploading: 'bg-blue-50 text-blue-600',
  completed: 'bg-emerald-50 text-emerald-700',
  needs_review: 'bg-amber-50 text-amber-700',
  duplicate: 'bg-slate-100 text-slate-700',
  failed: 'bg-red-50 text-red-700',
};

const STATUS_LABELS: Record<FileStatus, string> = {
  queued: 'Queued',
  uploading: 'Uploading',
  completed: 'Completed',
  needs_review: 'Needs Review',
  duplicate: 'Duplicate',
  failed: 'Failed',
};

function StatusBadge({ item }: { item: FileItem }) {
  const isUpdated = item.result?.dedupAction === 'version_updated';
  if (isUpdated) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700">
        Updated v{item.result?.versionNumber ?? 2}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${STATUS_STYLES[item.status]}`}>
      {item.status === 'uploading' && <Loader2 className="w-3 h-3 animate-spin" />}
      {STATUS_LABELS[item.status]}
    </span>
  );
}

function noteFor(item: FileItem): React.ReactNode {
  if (item.error) return <span className="text-red-600">{item.error}</span>;
  if (item.result?.candidateName) return item.result.candidateName;
  if (item.status === 'queued') return <span className="text-slate-400">Waiting…</span>;
  if (item.status === 'uploading') return <span className="text-blue-500">Processing…</span>;
  if (item.status === 'completed') return <span className="text-emerald-700">Parsed and indexed</span>;
  return null;
}

export default function AdminUploadPage() {
  const [fileItems, setFileItems] = useState<FileItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [started, setStarted] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  const updateItem = useCallback((id: string, patch: Partial<FileItem>) => {
    setFileItems(prev => prev.map(f => f.id === id ? { ...f, ...patch } : f));
  }, []);

  const addFiles = (newFiles: File[]) => {
    setBatchError(null);
    let list = newFiles;
    if (list.length > 100) {
      setBatchError('Maximum 100 files per batch — first 100 kept.');
      list = list.slice(0, 100);
    }
    const items: FileItem[] = list.map(file => ({
      id: crypto.randomUUID(),
      file,
      status: file.size > MAX_FILE_SIZE ? 'failed' : 'queued',
      error: file.size > MAX_FILE_SIZE ? 'File exceeds 10 MiB limit' : undefined,
    }));
    setFileItems(prev => [...prev, ...items]);
  };

  const uploadOne = useCallback(async (item: FileItem) => {
    updateItem(item.id, { status: 'uploading', error: undefined });
    try {
      const form = new FormData();
      form.append('files', item.file);
      const res = await fetch('/api/admin/cvs/upload', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) {
        updateItem(item.id, { status: 'failed', error: data.error || `HTTP ${res.status}` });
        return;
      }
      const outcome: IngestSingleCvOutcome | undefined = Array.isArray(data.results)
        ? data.results[0]
        : data.result;
      if (!outcome) {
        updateItem(item.id, { status: 'failed', error: 'No result returned' });
        return;
      }
      updateItem(item.id, { status: outcome.status as FileStatus, result: outcome, error: outcome.error });
    } catch (err: any) {
      updateItem(item.id, { status: 'failed', error: err.message || 'Network error' });
    }
  }, [updateItem]);

  const runPool = useCallback(async (items: FileItem[]) => {
    let idx = 0;
    const worker = async () => {
      while (true) {
        const i = idx++;
        if (i >= items.length) return;
        await uploadOne(items[i]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, items.length) }, worker));
  }, [uploadOne]);

  const handleStartUpload = async () => {
    const queued = fileItems.filter(f => f.status === 'queued');
    if (queued.length === 0) return;
    setUploading(true);
    setStarted(true);
    setBatchError(null);
    try {
      await runPool(queued);
    } catch (err: any) {
      setBatchError(err.message || 'Unexpected error');
    } finally {
      setUploading(false);
    }
  };

  const handleRetryFailed = async () => {
    const failed = fileItems.filter(f => f.status === 'failed');
    if (failed.length === 0) return;
    failed.forEach(f => updateItem(f.id, { status: 'queued', error: undefined, result: undefined }));
    setUploading(true);
    try {
      await runPool(failed.map(f => ({ ...f, status: 'queued' as FileStatus, error: undefined, result: undefined })));
    } finally {
      setUploading(false);
    }
  };

  const handleRetrySingle = async (item: FileItem) => {
    updateItem(item.id, { status: 'queued', error: undefined, result: undefined });
    setUploading(true);
    try {
      await uploadOne({ ...item, status: 'queued', error: undefined, result: undefined });
    } finally {
      setUploading(false);
    }
  };

  const handleRemove = (id: string) => {
    setFileItems(prev => prev.filter(f => f.id !== id));
  };

  const handleClear = () => {
    setFileItems([]);
    setStarted(false);
    setBatchError(null);
  };

  const counts = {
    total: fileItems.length,
    queued: fileItems.filter(f => f.status === 'queued').length,
    uploading: fileItems.filter(f => f.status === 'uploading').length,
    completed: fileItems.filter(f => f.status === 'completed').length,
    needsReview: fileItems.filter(f => f.status === 'needs_review').length,
    duplicate: fileItems.filter(f => f.status === 'duplicate').length,
    failed: fileItems.filter(f => f.status === 'failed').length,
  };
  const done = counts.total > 0 && counts.queued === 0 && counts.uploading === 0;

  return (
    <div className="space-y-8 max-w-5xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Single &amp; Batch CV Upload</h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Upload up to 100 candidate resumes per batch. PDF and Word files are parsed automatically.
          Images and low-text documents are flagged for review.
          {' '}Up to {CONCURRENCY} files are processed in parallel.
        </p>
      </div>

      {batchError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm flex items-start gap-2">
          <XCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" />
          <span>{batchError}</span>
        </div>
      )}

      {/* Drop zone — always visible unless actively uploading */}
      {!uploading && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); addFiles(Array.from(e.dataTransfer.files)); }}
          className="bg-white rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-500 transition-colors p-8 text-center cursor-pointer"
          onClick={() => document.getElementById('cv-file-input')?.click()}
        >
          <UploadCloud className="mx-auto h-12 w-12 text-slate-400 mb-3" />
          <h3 className="text-sm font-semibold text-slate-900">
            {started ? 'Add more files to this batch' : 'Drag and drop resumes here'}
          </h3>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            PDF, DOC, DOCX, JPG, PNG — max 10 MiB each, up to 100 files
          </p>
          <label className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm cursor-pointer shadow-sm transition-colors">
            <span>Choose Files</span>
            <input
              id="cv-file-input"
              type="file"
              multiple
              accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
              onChange={(e) => { if (e.target.files) addFiles(Array.from(e.target.files)); e.target.value = ''; }}
              className="sr-only"
            />
          </label>
        </div>
      )}

      {/* File list */}
      {fileItems.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
          {/* Header bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <span className="font-bold text-slate-900 text-sm">
                {!started
                  ? `${counts.total} file${counts.total !== 1 ? 's' : ''} selected`
                  : done
                  ? 'Batch Complete'
                  : 'Processing…'}
              </span>
              {started && (
                <span className="text-xs text-slate-500 ml-2">
                  {counts.completed + counts.needsReview + counts.duplicate}/{counts.total} done
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {uploading && (
                <span className="inline-flex items-center gap-1.5 text-xs text-blue-600 font-semibold">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {counts.uploading} uploading…
                </span>
              )}

              {!started && !uploading && (
                <>
                  <button onClick={handleClear} className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900">
                    Clear all
                  </button>
                  <button
                    onClick={handleStartUpload}
                    disabled={counts.queued === 0}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50 transition-colors"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    Start Upload ({counts.queued})
                  </button>
                </>
              )}

              {done && (
                <>
                  {counts.failed > 0 && (
                    <button
                      onClick={handleRetryFailed}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold transition-colors hover:bg-amber-100"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Retry {counts.failed} Failed
                    </button>
                  )}
                  <button
                    onClick={handleClear}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                  >
                    New Batch
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Summary pills (visible once started) */}
          {started && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                <div className="text-[11px] font-semibold text-emerald-800">Completed</div>
                <div className="text-2xl font-bold text-emerald-700">{counts.completed}</div>
              </div>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
                <div className="text-[11px] font-semibold text-amber-800">Needs Review</div>
                <div className="text-2xl font-bold text-amber-700">{counts.needsReview}</div>
              </div>
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                <div className="text-[11px] font-semibold text-slate-800">Duplicates</div>
                <div className="text-2xl font-bold text-slate-700">{counts.duplicate}</div>
              </div>
              <div className="p-3 rounded-xl bg-red-50 border border-red-100">
                <div className="text-[11px] font-semibold text-red-800">Failed</div>
                <div className="text-2xl font-bold text-red-700">{counts.failed}</div>
              </div>
            </div>
          )}

          {/* Per-file table */}
          <div className="max-h-[480px] overflow-y-auto rounded-xl border border-slate-100">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white z-10 border-b border-slate-100">
                <tr className="text-slate-500">
                  <th className="py-2 px-3 font-semibold">File</th>
                  <th className="py-2 px-3 font-semibold">Size</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                  <th className="py-2 px-3 font-semibold">Notes</th>
                  <th className="py-2 px-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {fileItems.map((item) => (
                  <tr key={item.id} className={item.status === 'failed' ? 'bg-red-50/20' : ''}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2 max-w-[200px] sm:max-w-xs">
                        <FileText className="w-4 h-4 text-blue-500 flex-shrink-0" />
                        <span className="truncate font-medium text-slate-800">{item.file.name}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-400 whitespace-nowrap">
                      {formatBytes(item.file.size)}
                    </td>
                    <td className="py-2.5 px-3">
                      <StatusBadge item={item} />
                    </td>
                    <td className="py-2.5 px-3 text-slate-500 text-[11px] max-w-[180px] truncate">
                      {noteFor(item)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        {item.result?.cvId && (
                          <Link
                            href={`/admin/cvs/${item.result.cvId}`}
                            className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-800 font-medium text-[11px]"
                          >
                            Inspect <ExternalLink className="w-3 h-3" />
                          </Link>
                        )}
                        {item.status === 'failed' && !uploading && (
                          <button
                            onClick={() => handleRetrySingle(item)}
                            className="inline-flex items-center gap-1 text-xs text-amber-700 hover:text-amber-900 font-semibold"
                          >
                            <RotateCcw className="w-3 h-3" /> Retry
                          </button>
                        )}
                        {item.status === 'queued' && !started && (
                          <button
                            onClick={() => handleRemove(item.id)}
                            className="text-xs text-slate-400 hover:text-red-600"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
