'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Search, ExternalLink, RefreshCw } from 'lucide-react';
import type { AdminCvRow } from '@/lib/types/cv';

export default function AdminCVsListPage() {
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitted, setSubmitted] = useState('');
  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitted(searchQuery.trim());
  };

  return (
    <div className="space-y-6">
      
      {/* Header & Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">CV Repository Records</h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Search, inspect normalized metadata, verify OCR failures, and manage records.
          </p>
        </div>

        {/* Filter Badges */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 p-1 rounded-xl">
          {[
            { label: 'All', value: '' },
            { label: 'Completed', value: 'completed' },
            { label: 'Needs Review', value: 'needs_review' },
            { label: 'Failed', value: 'failed' }
          ].map((tab) => (
            <button
              key={tab.value}
              onClick={() => setStatusFilter(tab.value)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                statusFilter === tab.value
                  ? 'bg-white text-blue-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search Input */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search by candidate name, designation, city, or skills..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <button
          type="submit"
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-sm transition-colors"
        >
          Search
        </button>
      </form>

      <RecordsTable key={JSON.stringify([statusFilter, submitted])} status={statusFilter} query={submitted} />
    </div>
  );
}

const rowHeight = 64;
const windowRows = 24;
type Cursor = { created_at: string; id: string };

function RecordsTable({ status, query }: { status: string; query: string }) {
  const [cvs, setCvs] = useState<AdminCvRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState('');
  const [first, setFirst] = useState(0);
  const cursor = useRef<Cursor | null>(null);
  const request = useRef<AbortController | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ view: 'list', limit: '25', status, query });
      if (cursor.current) {
        params.set('cursor_created_at', cursor.current.created_at);
        params.set('cursor_id', cursor.current.id);
      }
      const res = await fetch('/api/admin/cvs?' + params, { signal: controller.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 401 ? 'Sign in again to load CVs.' :
        res.status === 403 ? 'Administrator access is required.' : 'CV records could not be loaded.');
      const page = await res.json();
      if (controller.signal.aborted) return;
      cursor.current = page.next_cursor;
      setHasMore(Boolean(page.next_cursor));
      setCvs(previous => previous.concat(page.cvs));
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'CV records could not be loaded.');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, [status, query]);

  useEffect(() => {
    void load();
    return () => { request.current?.abort(); request.current = null; };
  }, [load]);

  useEffect(() => {
    if (!hasMore || loading || error || !sentinel.current || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void load();
    }, { root: viewport.current, rootMargin: '0px 0px 300px' });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [hasMore, loading, error, load]);

  return (
    <section aria-label="CV records">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading && cvs.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin" /> Loading CV records...
          </div>
        ) : !error && cvs.length === 0 ? (
          <div className="py-16 text-center text-slate-400 text-xs">
            No CV records found matching your filters.
          </div>
        ) : (
          <div ref={viewport} role="region" tabIndex={0} aria-label="Scrollable CV list" className="max-h-[min(65vh,640px)] overflow-auto"
            onScroll={e => setFirst(Math.max(0, Math.floor(e.currentTarget.scrollTop / rowHeight) - 5))}>
            <table className="min-w-[850px] w-full table-fixed text-left text-xs sm:text-sm">
              <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200/80 text-slate-500">
                <tr>
                  <th className="py-3 px-4 font-semibold">Candidate</th>
                  <th className="py-3 px-4 font-semibold">Role</th>
                  <th className="py-3 px-4 font-semibold">Location</th>
                  <th className="py-3 px-4 font-semibold">Experience</th>
                  <th className="py-3 px-4 font-semibold">Skills</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {first > 0 && <tr aria-hidden="true"><td colSpan={7} style={{ height: first * rowHeight }} /></tr>}
                {cvs.slice(first, first + windowRows).map((cv) => (
                  <tr key={cv.id} className="h-16 whitespace-nowrap [&>td]:truncate hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="truncate font-semibold text-slate-900">{cv.full_name || 'Unnamed Candidate'}</div>
                      <div className="text-[11px] text-slate-400 truncate max-w-xs">{cv.original_file_name}</div>
                    </td>
                    <td className="py-3 px-4 text-slate-800 font-medium">
                      {cv.designation_normalized || cv.designation_original || 'Software Engineer'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {cv.city ? `${cv.city}, ${cv.country}` : 'N/A'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {cv.experience_years ? `${cv.experience_years} yrs` : 'N/A'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex overflow-hidden gap-1">
                        {cv.skills.slice(0, 3).map((s, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                            {s}
                          </span>
                        ))}
                        {cv.skills.length > 3 && (
                          <span className="text-[10px] text-slate-400">+{cv.skills.length - 3}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                        cv.processing_status === 'completed'
                          ? 'bg-emerald-50 text-emerald-700'
                          : cv.processing_status === 'needs_review'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-slate-100 text-slate-700'
                      }`}>
                        {cv.processing_status.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link prefetch={false}
                        href={`/admin/cvs/${cv.id}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
                      >
                        Inspect & Edit <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
                {cvs.length > first + windowRows && <tr aria-hidden="true"><td colSpan={7} style={{ height: (cvs.length - first - windowRows) * rowHeight }} /></tr>}
              </tbody>
            </table>
            <div ref={sentinel} aria-hidden="true" className="h-px" />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between py-3 text-xs text-slate-600">
        <span role="status">{error || (loading && cvs.length > 0 ? 'Loading more CVs…' : cvs.length + ' records loaded')}</span>
        {(error || hasMore) && <button type="button" disabled={loading} onClick={() => void load()}
          className="rounded border px-3 py-2 font-medium disabled:opacity-50">{error ? 'Retry' : 'Load more'}</button>}
      </div>
    </section>
  );
}
