'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FileUp,
  RefreshCw,
  Users,
  UserX,
  XCircle,
} from 'lucide-react';
import type { AdminCvRow } from '@/lib/types/cv';
import { formatDate } from '@/lib/utils';

interface DashCounts {
  total: number;
  with_cv: number;
  without_cv: number;
  completed: number;
  queued: number;
  needs_review: number;
  failed: number;
}

export default function AdminDashboardPage() {
  const [counts, setCounts] = useState<DashCounts>({
    total: 0, with_cv: 0, without_cv: 0,
    completed: 0, queued: 0, needs_review: 0, failed: 0,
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
      .then((res) => { if (!res.ok) throw new Error('Dashboard unavailable'); return res.json(); })
      .then((data) => {
        if (data.counts) setCounts(data.counts);
        if (data.cvs) setRecentCVs(data.cvs.slice(0, 6));
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  const val = (n: number) => loading ? '…' : failed ? '—' : n.toLocaleString();

  const topCards = [
    {
      title: 'Total Candidates',
      value: val(counts.total),
      sub: 'All (with & without CV)',
      icon: Users,
      color: 'bg-blue-50 border-blue-100 text-blue-600',
      href: '/admin/candidates',
    },
    {
      title: 'With CV',
      value: val(counts.with_cv),
      sub: 'Have an uploaded resume',
      icon: FileText,
      color: 'bg-emerald-50 border-emerald-100 text-emerald-600',
      href: '/admin/cvs',
    },
    {
      title: 'Without CV',
      value: val(counts.without_cv),
      sub: 'From spreadsheet import only',
      icon: UserX,
      color: 'bg-slate-100 border-slate-200 text-slate-500',
      href: '/admin/candidates',
    },
    {
      title: 'Needs Review',
      value: val(counts.needs_review),
      sub: 'Low OCR or ambiguous text',
      icon: AlertTriangle,
      color: 'bg-amber-50 border-amber-100 text-amber-600',
      href: '/admin/cvs?status=needs_review',
    },
    {
      title: 'Failed / Rejected',
      value: val(counts.failed),
      sub: 'Processing or upload errors',
      icon: XCircle,
      color: 'bg-red-50 border-red-100 text-red-500',
      href: '/admin/cvs?status=failed',
    },
  ];

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">Admin Overview</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">Candidate pipeline health at a glance</p>
        </div>
        <button
          type="button"
          onClick={() => setAttempt((n) => n + 1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-50"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {failed && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
          <XCircle className="w-4 h-4 flex-shrink-0" />
          <span>Statistics could not be loaded.</span>
          <button type="button" className="ml-auto underline font-semibold" onClick={() => setAttempt((n) => n + 1)}>Retry</button>
        </div>
      )}

      {/* Top 5 stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {topCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link key={card.title} href={card.href} className="group bg-white rounded-2xl border border-slate-200 p-5 shadow-sm hover:shadow-md hover:border-blue-200 transition-all">
              <div className="flex items-center justify-between mb-3">
                <div className={`w-9 h-9 rounded-xl border flex items-center justify-center ${card.color}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <ArrowRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-500 transition-colors" />
              </div>
              <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-none">{card.value}</div>
              <div className="text-[11px] font-bold text-slate-600 mt-1 leading-tight">{card.title}</div>
              <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">{card.sub}</div>
            </Link>
          );
        })}
      </div>

      {/* Secondary info row */}
      <div className="grid grid-cols-2 gap-4 max-w-sm">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            <span className="text-xs font-bold text-slate-700">Searchable</span>
          </div>
          <div className="text-2xl font-extrabold text-emerald-700">{val(counts.completed)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Indexed for recruiter search</div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Clock className="w-4 h-4 text-indigo-500" />
            <span className="text-xs font-bold text-slate-700">In Pipeline</span>
          </div>
          <div className="text-2xl font-extrabold text-indigo-700">{val(counts.queued)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Processing queue</div>
        </div>
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-6 sm:p-7 text-white flex flex-col justify-between shadow-sm border border-slate-800">
          <div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 text-blue-400 flex items-center justify-center mb-4 border border-blue-400/20">
              <FileUp className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold tracking-tight">Upload CVs</h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Select files → Process → Review results. PDF, DOC, DOCX, JPG, PNG. Up to 100 files per batch. AI extracts candidate data automatically.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between gap-4">
            <span className="text-[11px] text-slate-400 font-medium">PDF, JPG, PNG · Max 10 MB</span>
            <Link href="/admin/upload" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs transition-colors flex-shrink-0 shadow-sm">
              Upload CVs <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-800 p-6 sm:p-7 text-white flex flex-col justify-between shadow-sm border border-slate-800">
          <div>
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-4 border border-emerald-400/20">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold tracking-tight">Import from Excel / CSV</h2>
            <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
              Bulk import from spreadsheets. Phone Number is the primary key — column auto-mapping, dedup, preview &amp; batch import with no fake defaults.
            </p>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-700/60 flex items-center justify-between gap-4">
            <span className="text-[11px] text-slate-400 font-medium">.xlsx, .xls, .csv · Max 50 MB</span>
            <Link href="/admin/import" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition-colors flex-shrink-0 shadow-sm">
              Import Spreadsheet <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Recent CV Records Table */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-base font-bold text-slate-900">Recently Uploaded</h3>
          <Link href="/admin/cvs" className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1">
            View all <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        {loading ? (
          <div className="text-xs text-slate-400 py-6 text-center">Loading…</div>
        ) : recentCVs.length === 0 ? (
          <div className="text-xs text-slate-400 py-6 text-center">No candidates uploaded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 text-[11px]">
                  <th className="pb-3 font-semibold">Candidate</th>
                  <th className="pb-3 font-semibold hidden sm:table-cell">Role</th>
                  <th className="pb-3 font-semibold hidden md:table-cell">Location</th>
                  <th className="pb-3 font-semibold hidden md:table-cell">Exp.</th>
                  <th className="pb-3 font-semibold">Status</th>
                  <th className="pb-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentCVs.map((cv) => (
                  <tr key={cv.id} className="hover:bg-slate-50/50">
                    <td className="py-3 font-semibold text-slate-900">
                      <div>{cv.full_name || 'Unnamed Candidate'}</div>
                      <div className="text-[10px] text-slate-400 font-normal truncate max-w-[140px]">{cv.original_file_name}</div>
                    </td>
                    <td className="py-3 text-slate-600 hidden sm:table-cell">{cv.designation_normalized || '—'}</td>
                    <td className="py-3 text-slate-500 hidden md:table-cell">{cv.city ? `${cv.city}` : '—'}</td>
                    <td className="py-3 text-slate-500 hidden md:table-cell">{cv.experience_years ? `${cv.experience_years}y` : '—'}</td>
                    <td className="py-3">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                        cv.processing_status === 'completed' ? 'bg-emerald-50 text-emerald-700' :
                        cv.processing_status === 'needs_review' ? 'bg-amber-50 text-amber-700' :
                        cv.processing_status === 'failed' ? 'bg-red-50 text-red-600' :
                        'bg-slate-100 text-slate-600'
                      }`}>
                        {cv.processing_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        onClick={() => setSelectedCv(cv)}
                        className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-semibold"
                      >
                        Review <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CV Detail Modal */}
      {selectedCv && (
        <div className="fixed inset-0 bg-slate-900/75 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto relative">
            <button onClick={() => setSelectedCv(null)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700">
              <XCircle className="w-6 h-6" />
            </button>
            <h3 className="text-xl font-extrabold text-slate-900 mb-4">{selectedCv.full_name || 'Unnamed Candidate'}</h3>
            <div className="space-y-2.5 text-slate-700 text-sm">
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">File</span><br />{selectedCv.original_file_name}</p>
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">Role</span><br />{selectedCv.designation_normalized || '—'}</p>
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">Location</span><br />{selectedCv.city ? `${selectedCv.city}, ${selectedCv.country}` : '—'}</p>
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">Experience</span><br />{selectedCv.experience_years ? `${selectedCv.experience_years} yrs` : '—'}</p>
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">Uploaded</span><br />{formatDate(selectedCv.created_at)}</p>
              <p><span className="font-semibold text-slate-500 text-xs uppercase tracking-wide">Status</span><br />
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold capitalize mt-1 ${
                  selectedCv.processing_status === 'completed' ? 'bg-emerald-50 text-emerald-700' :
                  selectedCv.processing_status === 'needs_review' ? 'bg-amber-50 text-amber-700' :
                  'bg-slate-100 text-slate-700'
                }`}>{selectedCv.processing_status.replace('_', ' ')}</span>
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-slate-100 flex justify-between items-center">
              <Link href={`/admin/cvs/${selectedCv.id}`} className="inline-flex items-center gap-1.5 text-xs text-blue-600 font-semibold hover:underline">
                Full Detail Page <ExternalLink className="w-3 h-3" />
              </Link>
              <button onClick={() => setSelectedCv(null)} className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold text-sm transition-colors">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
