'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  Search,
  MapPin,
  Briefcase,
  Clock,
  SlidersHorizontal,
  Tag,
  Check,
  Eye,
  Users,
  ChevronDown,
  RotateCcw,
  X,
  Sparkles,
  FileText,
  Filter,
  Plus,
  MessageSquare,
  ShieldCheck,
  Send,
  RefreshCw,
  FileUp,
  FileSpreadsheet,
  Pencil,
  Layers,
} from 'lucide-react';
import { CVRecord } from '@/lib/types/cv';
import { useDebouncedSearch } from '@/hooks/useDebouncedSearch';
import { CandidateDetailDrawer } from '@/components/CandidateDetailDrawer';
import { CandidateSkeletonGrid } from '@/components/CandidateSkeletonGrid';
import { AiSearchCopilotBar } from '@/components/recruiter/AiSearchCopilotBar';
import { CopilotSearchFilters } from '@/app/api/recruiter/search/copilot/route';
import { OutreachModal } from '@/components/recruiter/OutreachModal';
import { ClientDossierModal } from '@/components/recruiter/ClientDossierModal';
import { ShareCVRequestModal } from '@/components/ShareCVRequestModal';
import { JdMatcherPanel } from '@/components/search/JdMatcherPanel';

interface CandidateSearchWorkspaceProps {
  mode: 'recruiter' | 'admin';
}

const POPULAR_SKILLS = [
  'React',
  'Next.js',
  'TypeScript',
  'Node.js',
  'Python',
  'FastAPI',
  'Kubernetes',
  'Docker',
  'AWS',
  'PostgreSQL',
  'Java',
  'SQL',
];

export function CandidateSearchWorkspace({ mode }: CandidateSearchWorkspaceProps) {
  const isAdmin = mode === 'admin';
  const [adminView, setAdminView] = useState<'search' | 'jd_match'>('search');

  const [cvs, setCvs] = useState<CVRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [nextCursor, setNextCursor] = useState<{ created_at: string; id: string } | null>(null);
  const [hasMore, setHasMore] = useState(false);

  // Reactive debounced search with cancellation
  const { searchTerm, setSearchTerm, debouncedTerm, isDebouncing, getAbortSignal } = useDebouncedSearch(300);

  // Structured Filters
  const [designation, setDesignation] = useState('');
  const [city, setCity] = useState('');
  const [minExp, setMinExp] = useState('');
  const [maxExp, setMaxExp] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [customSkillInput, setCustomSkillInput] = useState('');
  const [cvStatusFilter, setCvStatusFilter] = useState<'ALL' | 'WITH_CV' | 'WITHOUT_CV'>('ALL');

  // AI Copilot State
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotExplanation, setCopilotExplanation] = useState('');
  const [copilotFilters, setCopilotFilters] = useState<CopilotSearchFilters | null>(null);

  // Mobile Filter Drawer Toggle
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  // Slide-over candidate detail drawer
  const [selectedCandidate, setSelectedCandidate] = useState<CVRecord | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(-1);

  // Quick action modals directly available from cards
  const [outreachCandidate, setOutreachCandidate] = useState<CVRecord | null>(null);
  const [isOutreachOpen, setIsOutreachOpen] = useState(false);

  const [dossierCandidate, setDossierCandidate] = useState<CVRecord | null>(null);
  const [isDossierOpen, setIsDossierOpen] = useState(false);

  const [shareRequestCandidate, setShareRequestCandidate] = useState<CVRecord | null>(null);
  const [isShareRequestOpen, setIsShareRequestOpen] = useState(false);

  const nextCursorRef = useRef(nextCursor);
  nextCursorRef.current = nextCursor;

  const activeFilterCount = [
    Boolean(searchTerm.trim()),
    Boolean(designation.trim()),
    Boolean(city.trim()),
    Boolean(minExp || maxExp),
    Boolean(selectedSkills.length > 0),
    cvStatusFilter !== 'ALL',
  ].filter(Boolean).length;

  const executeSearch = useCallback(
    (resetList: boolean = true) => {
      setSearchError(null);
      if (resetList) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }

      const signal = getAbortSignal();
      const params = new URLSearchParams();

      if (debouncedTerm) params.set('query', debouncedTerm);
      if (designation) params.set('designation', designation);
      if (city) params.set('city', city);
      if (minExp) params.set('minExp', minExp);
      if (maxExp) params.set('maxExp', maxExp);
      if (selectedSkills.length > 0) params.set('skills', selectedSkills.join(','));

      if (cvStatusFilter === 'WITH_CV') params.set('hasCv', 'true');
      if (cvStatusFilter === 'WITHOUT_CV') params.set('hasCv', 'false');

      const cursor = nextCursorRef.current;
      if (!resetList && cursor) {
        params.set('cursor_created_at', cursor.created_at);
        params.set('cursor_id', cursor.id);
      }
      params.set('limit', '20');

      fetch(`/api/recruiter/cvs/search?${params.toString()}`, { signal })
        .then(async (res) => {
          const text = await res.text();
          let data: any = null;
          if (text) {
            try {
              data = JSON.parse(text);
            } catch {
              data = null;
            }
          }
          if (!res.ok) {
            throw new Error(data?.error || `Search request failed (${res.status})`);
          }
          if (!data || typeof data !== 'object') {
            throw new Error('Search returned an invalid response');
          }
          return data;
        })
        .then((data) => {
          if (data.cvs) {
            if (resetList) {
              setCvs(data.cvs);
            } else {
              setCvs((prev) => [...prev, ...data.cvs]);
            }
            setTotal(data.total ?? data.cvs.length);
            setNextCursor(data.next_cursor || null);
            setHasMore(Boolean(data.has_more));
          }
        })
        .catch((err) => {
          if (err?.name !== 'AbortError') {
            const msg = err instanceof Error ? err.message : 'Unable to load candidates right now.';
            console.error('Search request failed:', msg);
            setSearchError(msg);
          }
        })
        .finally(() => {
          setLoading(false);
          setLoadingMore(false);
        });
    },
    [debouncedTerm, designation, city, minExp, maxExp, selectedSkills, cvStatusFilter, getAbortSignal]
  );

  useEffect(() => {
    executeSearch(true);
  }, [debouncedTerm, designation, city, minExp, maxExp, selectedSkills, cvStatusFilter]);

  const toggleSkill = (skill: string) => {
    setSelectedSkills((prev) =>
      prev.includes(skill) ? prev.filter((s) => s !== skill) : [...prev, skill]
    );
  };

  const handleAddCustomSkill = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customSkillInput.trim();
    if (trimmed && !selectedSkills.includes(trimmed)) {
      setSelectedSkills((prev) => [...prev, trimmed]);
      setCustomSkillInput('');
    }
  };

  const handleResetFilters = useCallback(() => {
    setSearchTerm('');
    setDesignation('');
    setCity('');
    setMinExp('');
    setMaxExp('');
    setSelectedSkills([]);
    setCustomSkillInput('');
    setCvStatusFilter('ALL');
    setCopilotPrompt('');
    setCopilotExplanation('');
    setCopilotFilters(null);
  }, [setSearchTerm]);

  const handleApplyCopilotFilters = useCallback(
    (filters: CopilotSearchFilters, explanation: string, rawPrompt: string) => {
      setCopilotPrompt(rawPrompt);
      setCopilotExplanation(explanation);
      setCopilotFilters(filters);

      setDesignation(filters.designation || '');
      setCity(filters.city || '');
      setMinExp(filters.minExp !== null && filters.minExp !== undefined ? String(filters.minExp) : '');
      setMaxExp(filters.maxExp !== null && filters.maxExp !== undefined ? String(filters.maxExp) : '');
      setSelectedSkills(filters.skills || []);

      if (filters.hasCv === true) {
        setCvStatusFilter('WITH_CV');
      } else if (filters.hasCv === false) {
        setCvStatusFilter('WITHOUT_CV');
      } else {
        setCvStatusFilter('ALL');
      }

      setSearchTerm(filters.query || '');
    },
    [setSearchTerm]
  );

  const handleClearCopilot = useCallback(() => {
    handleResetFilters();
  }, [handleResetFilters]);

  const triggerCopilotPrompt = useCallback(
    (urlPrompt: string) => {
      if (!urlPrompt.trim()) return;
      setAdminView('search');
      setCopilotPrompt(urlPrompt);
      fetch('/api/recruiter/search/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: urlPrompt }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data.success && data.filters) {
            handleApplyCopilotFilters(data.filters, data.explanation, urlPrompt);
          }
        })
        .catch((err) => console.error('Initial Copilot query error:', err));
    },
    [handleApplyCopilotFilters]
  );

  // Sync URL query params (?copilot= / ?q=) and Admin topbar search events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    const urlPrompt = urlParams.get('copilot') || urlParams.get('q');
    if (urlPrompt) {
      triggerCopilotPrompt(urlPrompt);
    }

    const handleTopSearch = (evt: Event) => {
      const detail = (evt as CustomEvent<string>).detail;
      if (typeof detail === 'string' && detail.trim()) {
        triggerCopilotPrompt(detail.trim());
      }
    };
    window.addEventListener('pinclouds-admin-search', handleTopSearch);
    return () => window.removeEventListener('pinclouds-admin-search', handleTopSearch);
  }, [triggerCopilotPrompt]);

  const openDrawer = (candidate: CVRecord, index: number) => {
    setSelectedCandidate(candidate);
    setSelectedIndex(index);
  };

  const handleNextCandidate = () => {
    if (selectedIndex >= 0 && selectedIndex < cvs.length - 1) {
      const nextIdx = selectedIndex + 1;
      setSelectedCandidate(cvs[nextIdx]);
      setSelectedIndex(nextIdx);
    }
  };

  const handlePrevCandidate = () => {
    if (selectedIndex > 0) {
      const prevIdx = selectedIndex - 1;
      setSelectedCandidate(cvs[prevIdx]);
      setSelectedIndex(prevIdx);
    }
  };

  return (
    <div className="space-y-5">
      {/* Admin Console Header & Quick Tools */}
      {isAdmin && (
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Candidates Repository
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              AI-powered talent search, JD matching, outreach, client dossiers, and CV version management.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80">
              <button
                type="button"
                onClick={() => setAdminView('search')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  adminView === 'search'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Candidate Search</span>
              </button>
              <button
                type="button"
                onClick={() => setAdminView('jd_match')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  adminView === 'jd_match'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>JD Matcher</span>
              </button>
            </div>

            <Link
              href="/admin/cvs"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 shadow-2xs transition-colors"
            >
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <span>CV Queue</span>
            </Link>
            <Link
              href="/admin/upload"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>Upload CVs</span>
            </Link>
            <Link
              href="/admin/import"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Spreadsheet Import</span>
            </Link>
          </div>
        </div>
      )}

      {/* Embedded JD-to-Database Matcher Mode for Admin */}
      {isAdmin && adminView === 'jd_match' ? (
        <JdMatcherPanel
          mode="admin"
          onQuickInspect={(cv) => {
            setSelectedCandidate(cv);
            setSelectedIndex(-1);
          }}
          onReachOut={(cv) => {
            setOutreachCandidate(cv);
            setIsOutreachOpen(true);
          }}
        />
      ) : (
        <div className="space-y-4">
          {/* AI Talent Search Copilot */}
          <AiSearchCopilotBar
            onApplyFilters={handleApplyCopilotFilters}
            onClearCopilot={handleClearCopilot}
            activePrompt={copilotPrompt}
            activeExplanation={copilotExplanation}
            appliedFilters={copilotFilters}
          />

          {/* Mobile Filters Toggle Bar */}
          <div className="lg:hidden flex items-center justify-between bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-2xl p-3.5 shadow-2xs">
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-bold text-slate-800">Filter Repository</span>
              {activeFilterCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white shadow-2xs">
                  {activeFilterCount} active
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {activeFilterCount > 0 && (
                <button
                  onClick={handleResetFilters}
                  className="text-[11px] font-bold text-red-600 hover:text-red-700 mr-1"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowMobileFilters((prev) => !prev)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white shadow-2xs hover:bg-blue-700 flex items-center gap-1.5 transition-colors"
              >
                <Filter className="w-3.5 h-3.5" />
                <span>{showMobileFilters ? 'Hide Filters' : 'Show Filters'}</span>
              </button>
            </div>
          </div>

          {/* Dual-Pane Layout: Left Filters + Right Results */}
          <div className="flex flex-col lg:flex-row gap-6 items-start">
            {/* LEFT PANEL: Filters Sidebar */}
            <aside
              className={`w-full lg:w-80 xl:w-92 flex-shrink-0 lg:sticky lg:top-20 space-y-4 ${
                showMobileFilters ? 'block' : 'hidden lg:block'
              }`}
            >
              <div className="bg-gradient-to-b from-blue-50/95 via-sky-50/50 to-slate-50/90 border border-blue-200/90 rounded-2xl p-5 shadow-xs space-y-5">
                {/* Filter Header */}
                <div className="flex items-center justify-between pb-3.5 border-b border-blue-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold shadow-xs shadow-blue-200">
                      <SlidersHorizontal className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-sm font-extrabold text-slate-900">Search Filters</h2>
                      <p className="text-[10px] text-blue-700/70 font-semibold">Refine talent query</p>
                    </div>
                  </div>

                  {activeFilterCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 hover:text-red-700 transition-colors bg-white px-2 py-0.5 rounded-lg border border-red-200 shadow-2xs"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset All</span>
                    </button>
                  )}
                </div>

                {/* Keyword Search Field */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                      <Search className="w-3 h-3 text-blue-600" />
                      <span>Keyword / Full-text</span>
                    </label>
                    {isDebouncing && (
                      <span className="text-[10px] font-bold text-blue-600 animate-pulse">Searching...</span>
                    )}
                  </div>

                  <div className="relative">
                    <input
                      type="text"
                      placeholder="Skills, name, company, tools..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs transition-all hover:border-blue-300"
                    />
                    {searchTerm && (
                      <button
                        type="button"
                        onClick={() => setSearchTerm('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500">Searches live resumes, bio, summary & titles</p>
                </div>

                {/* Role / Designation */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Briefcase className="w-3 h-3 text-blue-600" />
                    <span>Designation / Role</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="e.g. Frontend Engineer, DevOps"
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs transition-all hover:border-blue-300"
                    />
                    {designation && (
                      <button
                        type="button"
                        onClick={() => setDesignation('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* City / Location */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="w-3 h-3 text-blue-600" />
                    <span>Location / City</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder="e.g. Kolkata, Bengaluru, Remote"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full pl-3 pr-8 py-2 rounded-xl bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs transition-all hover:border-blue-300"
                    />
                    {city && (
                      <button
                        type="button"
                        onClick={() => setCity('')}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 p-0.5 rounded"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Experience Range */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-blue-600" />
                    <span>Experience Range (Years)</span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="Min (0)"
                      value={minExp}
                      onChange={(e) => setMinExp(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs hover:border-blue-300"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      placeholder="Max (20)"
                      value={maxExp}
                      onChange={(e) => setMaxExp(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs hover:border-blue-300"
                    />
                  </div>
                </div>

                {/* CV Document Status */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                    <FileText className="w-3 h-3 text-blue-600" />
                    <span>Document Status</span>
                  </label>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-blue-100/70 border border-blue-200/80 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCvStatusFilter('ALL')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                        cvStatusFilter === 'ALL'
                          ? 'bg-blue-600 text-white shadow-2xs font-extrabold'
                          : 'text-blue-900/80 hover:text-blue-950 hover:bg-white/60'
                      }`}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setCvStatusFilter('WITH_CV')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                        cvStatusFilter === 'WITH_CV'
                          ? 'bg-emerald-600 text-white shadow-2xs font-extrabold'
                          : 'text-emerald-800 hover:text-emerald-950 hover:bg-white/60'
                      }`}
                    >
                      With CV
                    </button>
                    <button
                      type="button"
                      onClick={() => setCvStatusFilter('WITHOUT_CV')}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                        cvStatusFilter === 'WITHOUT_CV'
                          ? 'bg-amber-600 text-white shadow-2xs font-extrabold'
                          : 'text-amber-800 hover:text-amber-950 hover:bg-white/60'
                      }`}
                    >
                      Portals
                    </button>
                  </div>
                </div>

                {/* Required Skills */}
                <div className="space-y-2 pt-2 border-t border-blue-100">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                      <Tag className="w-3 h-3 text-blue-600" />
                      <span>Skills Filter</span>
                    </label>
                    {selectedSkills.length > 0 && (
                      <span className="text-[10px] font-extrabold bg-blue-100 text-blue-800 px-2 py-0.5 rounded-full border border-blue-200">
                        {selectedSkills.length} selected
                      </span>
                    )}
                  </div>

                  <form onSubmit={handleAddCustomSkill} className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="Add skill tag..."
                      value={customSkillInput}
                      onChange={(e) => setCustomSkillInput(e.target.value)}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-white border border-blue-200/90 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500 hover:border-blue-300"
                    />
                    <button
                      type="submit"
                      disabled={!customSkillInput.trim()}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold disabled:opacity-40 transition-colors shadow-2xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </form>

                  {selectedSkills.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {selectedSkills.map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-600 text-white shadow-2xs"
                        >
                          <span>{skill}</span>
                          <button
                            type="button"
                            onClick={() => toggleSkill(skill)}
                            className="text-blue-200 hover:text-white"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="pt-1">
                    <span className="text-[10px] font-bold text-blue-700/80 block mb-1.5">
                      Quick Picks:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {POPULAR_SKILLS.map((skill) => {
                        const isSelected = selectedSkills.includes(skill);
                        return (
                          <button
                            key={skill}
                            type="button"
                            onClick={() => toggleSkill(skill)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all flex items-center gap-1 ${
                              isSelected
                                ? 'bg-blue-600 text-white shadow-2xs font-bold'
                                : 'bg-white text-slate-700 border border-blue-200/80 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-900'
                            }`}
                          >
                            {isSelected && <Check className="w-2.5 h-2.5" />}
                            {skill}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Tips / Engine Info Card */}
              <div className="bg-gradient-to-br from-blue-900 via-indigo-900 to-slate-950 rounded-2xl p-4.5 text-white shadow-sm border border-blue-800/40 space-y-1.5">
                <div className="flex items-center gap-2 text-blue-300 text-xs font-bold">
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                  <span>Real-time Candidate Search</span>
                </div>
                <p className="text-[11px] text-blue-100/80 leading-relaxed">
                  Fast indexed search across 100k+ CVs with keyset cursor pagination for zero lag performance.
                </p>
              </div>
            </aside>

            {/* RIGHT PANEL: Search Results & Candidates Feed */}
            <main className="flex-1 w-full min-w-0 space-y-4">
              {/* Results Summary & Active Filter Removal Bar */}
              <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                      <Users className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        Found <span className="text-blue-600 font-extrabold">{total}</span> candidate profile{total === 1 ? '' : 's'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Displaying matching profiles from repository
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {cvStatusFilter === 'WITH_CV' && (
                      <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-full font-bold border border-emerald-200">
                        With CV File
                      </span>
                    )}
                    {cvStatusFilter === 'WITHOUT_CV' && (
                      <span className="text-[11px] text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full font-bold border border-amber-200">
                        Portal Data (No CV)
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => executeSearch(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-blue-600 px-2 py-1 rounded-lg hover:bg-slate-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                </div>

                {/* Active Filters Inline Removable Tags */}
                {activeFilterCount > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-400 mr-1">Active:</span>

                    {searchTerm && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">
                        Query: &quot;{searchTerm}&quot;
                        <button onClick={() => setSearchTerm('')}>
                          <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                        </button>
                      </span>
                    )}

                    {designation && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">
                        Role: {designation}
                        <button onClick={() => setDesignation('')}>
                          <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                        </button>
                      </span>
                    )}

                    {city && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">
                        City: {city}
                        <button onClick={() => setCity('')}>
                          <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                        </button>
                      </span>
                    )}

                    {(minExp || maxExp) && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">
                        Exp: {minExp || 0}-{maxExp || '∞'} yrs
                        <button
                          onClick={() => {
                            setMinExp('');
                            setMaxExp('');
                          }}
                        >
                          <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                        </button>
                      </span>
                    )}

                    {cvStatusFilter !== 'ALL' && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700">
                        {cvStatusFilter === 'WITH_CV' ? 'Has CV' : 'No CV'}
                        <button onClick={() => setCvStatusFilter('ALL')}>
                          <X className="w-3 h-3 text-slate-400 hover:text-slate-700" />
                        </button>
                      </span>
                    )}

                    {selectedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                      >
                        {skill}
                        <button onClick={() => toggleSkill(skill)}>
                          <X className="w-3 h-3 text-blue-400 hover:text-blue-700" />
                        </button>
                      </span>
                    ))}

                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="text-xs text-red-600 hover:text-red-700 font-bold ml-1 hover:underline"
                    >
                      Clear all
                    </button>
                  </div>
                )}
              </div>

              {/* Candidates Feed */}
              {searchError && !loading ? (
                <div className="py-12 text-center bg-white rounded-2xl border border-red-200 p-8 space-y-3">
                  <h3 className="text-base font-bold text-red-700">Failed to load candidates</h3>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">{searchError}</p>
                  <button
                    type="button"
                    onClick={() => executeSearch(true)}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Retry Search</span>
                  </button>
                </div>
              ) : loading ? (
                <CandidateSkeletonGrid count={6} />
              ) : cvs.length === 0 ? (
                <div className="py-20 text-center bg-white rounded-2xl border border-slate-200 p-8 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 mx-auto flex items-center justify-center">
                    <Search className="w-6 h-6" />
                  </div>
                  <h3 className="text-base font-bold text-slate-800">No candidates match your filters</h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                    Try relaxing your search terms, removing city/experience restrictions, or toggling off specific skills.
                  </p>
                  {activeFilterCount > 0 && (
                    <button
                      onClick={handleResetFilters}
                      className="px-4 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-xl text-xs font-bold transition-colors inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset All Filters</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {cvs.map((cv, index) => (
                      <div
                        key={cv.id}
                        onClick={() => openDrawer(cv, index)}
                        className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:border-blue-400 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
                      >
                        <div>
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <h3 className="font-extrabold text-slate-900 text-base group-hover:text-blue-600 transition-colors truncate">
                                {cv.full_name || 'Candidate'}
                              </h3>
                              <div className="text-xs text-blue-600 font-semibold mt-0.5 truncate">
                                {cv.designation_normalized || cv.designation_original || 'Software Engineer'}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                  cv.has_cv !== false
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                                }`}
                              >
                                {cv.has_cv !== false ? 'Has CV' : 'No CV'}
                              </span>
                              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
                                {cv.experience_years ? `${cv.experience_years} yrs` : 'Exp N/A'}
                              </span>
                            </div>
                          </div>

                          {/* Location & Company */}
                          <div className="mt-3 flex flex-wrap gap-y-1 gap-x-4 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                              <span className="truncate">
                                {cv.city ? `${cv.city}, ${cv.country || 'India'}` : 'India'}
                              </span>
                            </span>
                            {cv.current_company && (
                              <span className="flex items-center gap-1">
                                <Briefcase className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                <span className="truncate">{cv.current_company}</span>
                              </span>
                            )}
                          </div>

                          {/* Skills Tags */}
                          <div className="mt-3.5 flex flex-wrap gap-1.5">
                            {cv.skills.slice(0, 5).map((skill, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-semibold border border-blue-100"
                              >
                                {skill}
                              </span>
                            ))}
                            {cv.skills.length > 5 && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[11px] font-medium">
                                +{cv.skills.length - 5} more
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Card Footer Actions */}
                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span
                            className="text-[11px] text-slate-400 truncate max-w-[140px]"
                            title={cv.original_file_name || ''}
                          >
                            {cv.original_file_name || 'candidate_profile'}
                          </span>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {cv.has_cv === false && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setShareRequestCandidate(cv);
                                  setIsShareRequestOpen(true);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 px-2 py-1 rounded-lg border border-amber-200 transition-colors"
                                title="Send CV Upload Request Link"
                              >
                                <Send className="w-3 h-3 text-amber-600" />
                                <span>Request CV</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDossierCandidate(cv);
                                setIsDossierOpen(true);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 px-2 py-1 rounded-lg border border-slate-200 transition-colors"
                              title="Generate 1-Click Client Presentation Dossier"
                            >
                              <ShieldCheck className="w-3 h-3 text-blue-600" />
                              <span>Dossier</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOutreachCandidate(cv);
                                setIsOutreachOpen(true);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1 rounded-lg border border-emerald-200 transition-colors shadow-2xs"
                              title="1-Click WhatsApp & Email Outreach"
                            >
                              <MessageSquare className="w-3 h-3 text-emerald-600" />
                              <span>Reach Out</span>
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openDrawer(cv, index);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 group-hover:text-blue-800 transition-colors px-1.5 py-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Quick Inspect</span>
                            </button>

                            {isAdmin && (
                              <Link
                                href={`/admin/cvs/${cv.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-900 px-1.5 py-1 rounded-md hover:bg-slate-100"
                                title="Edit Metadata / Reprocess Record"
                              >
                                <Pencil className="w-3 h-3" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Keyset Cursor Load More Button */}
                  {hasMore && (
                    <div className="pt-4 text-center">
                      <button
                        type="button"
                        onClick={() => executeSearch(false)}
                        disabled={loadingMore}
                        className="px-6 py-2.5 bg-white border border-slate-300 hover:border-slate-400 text-slate-800 text-xs sm:text-sm font-semibold rounded-xl shadow-2xs hover:bg-slate-50 transition-all inline-flex items-center gap-2 disabled:opacity-50"
                      >
                        {loadingMore ? 'Loading next candidates...' : 'Load More Candidates'}
                        <ChevronDown className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </main>
          </div>
        </div>
      )}

      {/* Slide-over Profile Drawer */}
      <CandidateDetailDrawer
        candidate={selectedCandidate}
        isOpen={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        onNext={handleNextCandidate}
        onPrev={handlePrevCandidate}
        hasNext={selectedIndex >= 0 && selectedIndex < cvs.length - 1}
        hasPrev={selectedIndex > 0}
        mode={mode}
        onCandidateUpdated={() => executeSearch(true)}
      />

      {/* 1-Click Outreach Modal */}
      <OutreachModal
        isOpen={isOutreachOpen}
        candidate={outreachCandidate}
        onClose={() => {
          setIsOutreachOpen(false);
          setOutreachCandidate(null);
        }}
      />

      {/* Confidential Client Presentation Dossier Modal */}
      <ClientDossierModal
        isOpen={isDossierOpen}
        candidate={dossierCandidate}
        onClose={() => {
          setIsDossierOpen(false);
          setDossierCandidate(null);
        }}
      />

      {/* Send Upload Link (CV Request) Modal */}
      <ShareCVRequestModal
        isOpen={isShareRequestOpen}
        candidate={shareRequestCandidate}
        onClose={() => {
          setIsShareRequestOpen(false);
          setShareRequestCandidate(null);
        }}
        onCvRequested={() => executeSearch(true)}
      />
    </div>
  );
}
