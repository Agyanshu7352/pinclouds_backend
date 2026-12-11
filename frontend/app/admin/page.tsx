'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  FileText, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  XCircle, 
  FileUp, 
  ArrowRight, 
  Search, 
  ExternalLink,
  FileSpreadsheet
} from 'lucide-react';
import type { AdminCvRow } from '@/lib/types/cv';
import { formatDate } from '@/lib/utils';

export default function AdminDashboardPage() {
  const [counts, setCounts] = useState({
    total: 0,
    completed: 0,
    queued: 0,
    needs_review: 0,
    failed: 0
  });
  const [recentCVs, setRecentCVs] = useState<AdminCvRow[]>([]);
  const [selectedCv, setSelectedCv] = useState<AdminCvRow | null>(null);
  const [loading, setLoading] = useState(true);

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    fetch('/api/admin/cvs?view=dashboard&limit=6', { signal: controller.signal, cache: 'no-store' })
      .then(res => { if (!res.ok) throw new Error('Dashboard unavailable'); return res.json(); })
      .then(data => {
        if (data.counts) setCounts(data.counts);
        if (data.cvs) setRecentCVs(data.cvs.slice(0, 6));
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  const metricCards = [
    {
      title: 'Total CVs',
      value: counts.total,
      icon: FileText,
      color: 'text-blue-600 bg-blue-50 border-blue-100',
      description: 'Stored in repository'
    },
    {
      title: 'Completed',
      value: counts.completed,
      icon: CheckCircle2,
      color: 'text-emerald-600 bg-emerald-50 border-emerald-100',
      description: 'Searchable by recruiters'
    },
    {
      title: 'Needs Review',
      value: counts.needs_review,
      icon: AlertTriangle,
      color: 'text-amber-600 bg-amber-50 border-amber-100',
      description: 'Low OCR or ambiguous text'
    },
    {
      title: 'Processing Queue',
      value: counts.queued,
      icon: Clock,
      color: 'text-indigo-600 bg-indigo-50 border-indigo-100',
      description: 'In pipeline'
    }
  ];

  return (
    <div className="space-y-8">
      <h1 className="text-3xl font-bold text-slate-900 mb-6">Admin Overview</h1>
      
      {failed && <div role="alert">CV statistics could not be loaded. <button type="button" className="underline" onClick={() => setAttempt(n => n + 1)}>Retry</button></div>}
      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {metricCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div key={idx} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{card.title}</span>
                <div className={`p-2 rounded-xl border ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
              </div>
              <div className="text-3xl font-extrabold text-slate-900 mt-2">
                {loading ? '...' : failed ? '—' : card.value}
              </div>
              <p className="text-xs text-slate-500 mt-1">{card.description}</p>
            </div>
          );
        })}
      </div>

      {/* Quick Ingestion & Import Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {/* CV File Batch Upload Card */}
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-6 sm:p-7 text-white flex flex-col justify-between shadow-sm border border-slate-800">
          <div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center mb-4 border border-blue-400/20">
              <FileUp className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold tracking-tight">Upload New CVs</h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Accepts single files or batches of up to 100 CVs in PDF, JPG, and PNG formats. Includes automatic text extraction &amp; OCR fallback.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between gap-4">
            <span className="text-[11px] text-slate-400 font-medium">PDF, JPG, PNG (Max 10MB)</span>
            <Link
              href="/admin/upload"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors flex-shrink-0 shadow-sm"
            >
              Batch Upload CVs
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* CSV / Excel Bulk Candidate Import Card */}
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-6 sm:p-7 text-white flex flex-col justify-between shadow-sm border border-slate-800">
          <div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-4 border border-emerald-400/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold tracking-tight">Import from CSV / Excel</h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Bulk import candidate profiles from spreadsheets. Features column mapping, deduplication rules, schema validation &amp; instant preview.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between gap-4">
            <span className="text-[11px] text-slate-400 font-medium">.xlsx, .xls, .csv (Max 50MB)</span>
            <Link
              href="/admin/import"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors flex-shrink-0 shadow-sm"
            >
              Import Spreadsheet
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Recent CV Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Recently Uploaded CVs</h3>
          <Link
            href="/admin/cvs"
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1"
          >
            View all records <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500">
                <th className="pb-3 font-semibold">Candidate / File</th>
                <th className="pb-3 font-semibold">Normalized Role</th>
                <th className="pb-3 font-semibold">Location</th>
                <th className="pb-3 font-semibold">Experience</th>
                <th className="pb-3 font-semibold">Status</th>
                <th className="pb-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentCVs.map((cv) => (
                <tr key={cv.id} className="hover:bg-slate-50/50">
                  <td className="py-3 font-medium text-slate-900">
                    <div>{cv.full_name || 'Unnamed Candidate'}</div>
                    <div className="text-xs text-slate-400 font-normal">{cv.original_file_name}</div>
                  </td>
                  <td className="py-3 text-slate-700">{cv.designation_normalized || 'Software Engineer'}</td>
                  <td className="py-3 text-slate-600">{cv.city ? `${cv.city}, ${cv.country}` : 'N/A'}</td>
                  <td className="py-3 text-slate-600">{cv.experience_years ? `${cv.experience_years} yrs` : 'N/A'}</td>
                  <td className="py-3">
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      cv.processing_status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : cv.processing_status === 'needs_review'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}>
                      {cv.processing_status.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => setSelectedCv(cv)}
                      className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium"
                    >
                      Review <ExternalLink className="w-3 h-3" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>


      {/* CV Detail Modal/Panel */}
      {selectedCv && (
        <div className="fixed inset-0 bg-slate-900 bg-opacity-75 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative">
            <button
              onClick={() => setSelectedCv(null)}
              className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"
            >
              <XCircle className="w-6 h-6" />
            </button>
            <h3 className="text-2xl font-bold text-slate-900 mb-4">CV Details: {selectedCv.full_name || 'Unnamed Candidate'}</h3>
            <div className="space-y-3 text-slate-700 text-sm">
              <p><strong>File Name:</strong> {selectedCv.original_file_name}</p>
              <p><strong>Normalized Role:</strong> {selectedCv.designation_normalized || 'N/A'}</p>
              <p><strong>Location:</strong> {selectedCv.city ? `${selectedCv.city}, ${selectedCv.country}` : 'N/A'}</p>
              <p><strong>Experience:</strong> {selectedCv.experience_years ? `${selectedCv.experience_years} years` : 'N/A'}</p>
              <p><strong>Status:</strong> <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      selectedCv.processing_status === 'completed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : selectedCv.processing_status === 'needs_review'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-slate-100 text-slate-700'
                    }`}>{selectedCv.processing_status.replace('_', ' ')}</span></p>
              <p><strong>Upload Date:</strong> {formatDate(selectedCv.created_at)}</p>
              {/* Add more CV details here as needed */}
            </div>
            <div className="mt-6 pt-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedCv(null)}
                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 hover:bg-slate-300 font-semibold text-sm transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

