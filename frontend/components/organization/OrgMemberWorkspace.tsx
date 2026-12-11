'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  FileText,
  Users,
  Send,
  Building2,
  Sparkles,
  ArrowRight,
  ExternalLink,
  CheckCircle2,
  Clock,
  Phone,
  Mail,
  Tag,
  Eye,
  Filter,
  RefreshCw,
  ChevronRight,
  AlertCircle,
  Briefcase,
  MapPin,
  FileCheck2,
  FileX2,
  MessageSquare,
  ShieldCheck,
  UserCheck
} from 'lucide-react';
import { User } from '@/components/AuthProvider';
import { CVRecord, RecruiterNote } from '@/lib/types/cv';
import { CandidateDetailDrawer } from '@/components/CandidateDetailDrawer';
import { ShareCVRequestModal } from '@/components/ShareCVRequestModal';

type WorkspaceTab = 'search' | 'my_notes' | 'team_notes' | 'outreach';

interface OrgMemberWorkspaceProps {
  user: User;
}

export function OrgMemberWorkspace({ user }: OrgMemberWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('search');
  const [loading, setLoading] = useState(true);

  // Data states
  const [candidates, setCandidates] = useState<CVRecord[]>([]);
  const [candidatesTotal, setCandidatesTotal] = useState(0);
  const [notes, setNotes] = useState<RecruiterNote[]>([]);
  
  // Search state inside quick finder
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCvStatus, setFilterCvStatus] = useState<'ALL' | 'WITH_CV' | 'WITHOUT_CV'>('ALL');
  const [searchLoading, setSearchLoading] = useState(false);

  // Modals & Drawers
  const [selectedCandidate, setSelectedCandidate] = useState<CVRecord | null>(null);
  const [requestModalCandidate, setRequestModalCandidate] = useState<CVRecord | null>(null);
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);

  // Inline Note Modal
  const [noteModalCandidate, setNoteModalCandidate] = useState<CVRecord | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteTags, setNewNoteTags] = useState('Screened');
  const [isSubmittingNote, setIsSubmittingNote] = useState(false);

  const orgName = user.activeOrganization?.name || 'Pinclouds Enterprise';

  // 1. Initial Load: Fetch Notes
  const loadInitialData = async () => {
    setLoading(true);
    try {
      const notesRes = await fetch('/api/organization/notes?limit=50');

      if (notesRes.ok) {
        const nData = await notesRes.json();
        setNotes(nData.notes || []);
      }
    } catch (err) {
      console.error('Failed to load member workspace data:', err);
    } finally {
      setLoading(false);
    }
  };

  // 2. Fetch Candidates for Quick Talent Sourcing
  const fetchCandidates = async (term: string = '', cvFilter: string = 'ALL') => {
    setSearchLoading(true);
    try {
      const params = new URLSearchParams();
      if (term.trim()) params.set('q', term.trim());
      if (cvFilter === 'WITH_CV') params.set('hasCv', 'true');
      if (cvFilter === 'WITHOUT_CV') params.set('hasCv', 'false');
      params.set('limit', '12');

      const res = await fetch(`/api/recruiter/cvs/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCandidates(data.cvs || []);
        setCandidatesTotal(data.total || (data.cvs || []).length);
      }
    } catch (err) {
      console.error('Failed to fetch candidates for member workspace:', err);
    } finally {
      setSearchLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
    fetchCandidates();
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchCandidates(searchQuery, filterCvStatus);
  };

  const handleCvFilterChange = (status: 'ALL' | 'WITH_CV' | 'WITHOUT_CV') => {
    setFilterCvStatus(status);
    fetchCandidates(searchQuery, status);
  };

  // Categorize Notes into "My Notes" vs "Team Notes"
  const myNotes = useMemo(() => {
    return notes.filter(
      (n) =>
        n.author_user_id === user.id ||
        (n.author_name && user.displayName && n.author_name.toLowerCase() === user.displayName.toLowerCase())
    );
  }, [notes, user]);

  const teamNotes = useMemo(() => {
    return notes.filter(
      (n) =>
        n.author_user_id !== user.id &&
        !(n.author_name && user.displayName && n.author_name.toLowerCase() === user.displayName.toLowerCase())
    );
  }, [notes, user]);

  // Candidates who need CV outreach or have pending requests
  const outreachCandidates = useMemo(() => {
    return candidates.filter((c) => !c.has_cv || c.cv_status === 'CV_REQUESTED');
  }, [candidates]);

  // Submit Note Handler
  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteModalCandidate || !newNoteText.trim()) return;

    setIsSubmittingNote(true);
    try {
      const tagsArray = newNoteTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch('/api/organization/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cv_id: noteModalCandidate.id,
          note_text: newNoteText.trim(),
          tags: tagsArray.length > 0 ? tagsArray : ['Screened'],
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.note) {
          // Prepend new note with candidate details
          const enrichedNote: RecruiterNote = {
            ...data.note,
            candidate_name: noteModalCandidate.full_name || 'Candidate',
            candidate_role: noteModalCandidate.designation_normalized || noteModalCandidate.designation_original || 'Role',
            candidate_city: noteModalCandidate.city || undefined,
          };
          setNotes((prev) => [enrichedNote, ...prev]);
        }
        setNoteModalCandidate(null);
        setNewNoteText('');
        setNewNoteTags('Screened');
      }
    } catch (err) {
      console.error('Failed to save note:', err);
    } finally {
      setIsSubmittingNote(false);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      
      {/* ── 1. Top Header Welcome Banner ─────────────────────────────────── */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-7 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-10 -translate-y-10 w-80 h-80 bg-blue-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-32 bottom-0 translate-y-10 w-64 h-64 bg-indigo-500/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="max-w-2xl space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-semibold backdrop-blur-md border border-blue-400/25">
              <Building2 className="w-3.5 h-3.5 text-blue-300" />
              <span>{orgName}</span>
              <span className="text-blue-400">•</span>
              <span className="text-white font-bold">Team Recruiter Workspace</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome back, {user.displayName || 'Recruiter'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Your active sourcing command center. Discover qualified profiles, log private evaluation remarks, track candidate CV requests, and collaborate with your hiring team.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => setActiveTab('search')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-bold text-xs shadow-md transition-all active:scale-95"
            >
              <Search className="w-4 h-4 text-blue-600" />
              <span>Quick Talent Sourcing</span>
            </button>

            <Link
              href="/recruiter/search"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600/80 hover:bg-blue-600 text-white font-bold text-xs border border-blue-400/30 shadow-md transition-all active:scale-95"
            >
              <span>Full Search Engine</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* ── 2. KPI Metrics Bar ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4">
        {/* Metric 1 */}
        <div
          onClick={() => setActiveTab('my_notes')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'my_notes' ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">My Evaluations</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">{myNotes.length}</span>
            <span className="text-xs text-slate-500 font-semibold">notes logged</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">By you</span>
            <span className="font-bold text-blue-600">View &rarr;</span>
          </div>
        </div>

        {/* Metric 2 */}
        <div
          onClick={() => setActiveTab('team_notes')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'team_notes' ? 'border-indigo-500 ring-2 ring-indigo-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Team Knowledgebase</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">{teamNotes.length}</span>
            <span className="text-xs text-slate-500 font-semibold">shared remarks</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">From teammates</span>
            <span className="font-bold text-indigo-600">View &rarr;</span>
          </div>
        </div>

        {/* Metric 3 */}
        <div
          onClick={() => setActiveTab('outreach')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'outreach' ? 'border-amber-500 ring-2 ring-amber-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">CV Outreach</span>
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
              <Send className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">{outreachCandidates.length}</span>
            <span className="text-xs text-slate-500 font-semibold">need CV upload</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Direct link sharing</span>
            <span className="font-bold text-amber-600">Manage &rarr;</span>
          </div>
        </div>
      </div>

      {/* ── 3. Dual-Panel (Left Options, Right Details) Workspace ────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ── Left Navigation / Option Panel (4 cols) ────────────────────── */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/50">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>Workspace Modules</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">Select a category to view active stream</p>
            </div>

            <div className="p-2 space-y-1">
              {/* Option 1: Quick Talent Sourcing */}
              <button
                onClick={() => setActiveTab('search')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'search'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'search' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">Quick Talent Sourcing</div>
                    <div className="text-[11px] text-slate-500 truncate">Live candidate filter & preview</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 shrink-0">
                  {candidatesTotal}
                </span>
              </button>

              {/* Option 2: My Screening Notes */}
              <button
                onClick={() => setActiveTab('my_notes')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'my_notes'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'my_notes' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">My Candidate Notes</div>
                    <div className="text-[11px] text-slate-500 truncate">Notes authored by you</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0">
                  {myNotes.length}
                </span>
              </button>

              {/* Option 3: Team Knowledgebase */}
              <button
                onClick={() => setActiveTab('team_notes')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'team_notes'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'team_notes' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">Team Knowledgebase</div>
                    <div className="text-[11px] text-slate-500 truncate">Remarks from coworkers</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0">
                  {teamNotes.length}
                </span>
              </button>

              {/* Option 4: CV Outreach Tracker */}
              <button
                onClick={() => setActiveTab('outreach')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'outreach'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'outreach' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">CV Request Outreach</div>
                    <div className="text-[11px] text-slate-500 truncate">Profiles needing CV upload</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                  {outreachCandidates.length}
                </span>
              </button>

            </div>
          </div>

          {/* Quick Deep Link Card */}
          <div className="bg-gradient-to-br from-slate-900 to-indigo-950 rounded-2xl p-4 text-white shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Full Candidate Search Engine</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Need advanced filtering for 100k+ CVs with salary, education, notice period, and bulk export?
            </p>
            <Link
              href="/recruiter/search"
              className="inline-flex items-center justify-between w-full px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors"
            >
              <span>Open Discovery Engine</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* ── Right Stream / Details Panel (8 cols) ────────────────────── */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* ════ TAB 1: QUICK TALENT SOURCING ════ */}
          {activeTab === 'search' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Search className="w-4 h-4 text-blue-600" />
                    <span>Quick Talent Sourcing</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Search candidate profiles across skills, role, or city.
                  </p>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl text-xs">
                  <button
                    onClick={() => handleCvFilterChange('ALL')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                      filterCvStatus === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    All ({candidatesTotal})
                  </button>
                  <button
                    onClick={() => handleCvFilterChange('WITH_CV')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                      filterCvStatus === 'WITH_CV' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    With CV
                  </button>
                  <button
                    onClick={() => handleCvFilterChange('WITHOUT_CV')}
                    className={`px-2.5 py-1 rounded-lg font-semibold transition-all ${
                      filterCvStatus === 'WITHOUT_CV' ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Without CV
                  </button>
                </div>
              </div>

              {/* Inline Search Bar */}
              <form onSubmit={handleSearchSubmit} className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by candidate name, role, skill (e.g. React, Java, Sales, Bangalore)..."
                  className="w-full pl-10 pr-24 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
                <button
                  type="submit"
                  disabled={searchLoading}
                  className="absolute right-1.5 top-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {searchLoading ? 'Searching...' : 'Search'}
                </button>
              </form>

              {/* Candidate Cards Grid */}
              {searchLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-3 text-slate-400">
                  <div className="w-7 h-7 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <span className="text-xs font-medium">Finding candidates...</span>
                </div>
              ) : candidates.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl p-6">
                  <Search className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">No candidates found</p>
                  <p className="text-xs text-slate-500 mt-1">Try searching with a broader title or skill.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {candidates.map((c) => (
                    <div
                      key={c.id}
                      className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-4 hover:border-blue-300 hover:bg-white transition-all space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="font-extrabold text-xs text-slate-900 truncate">
                              {c.full_name || 'Confidential Candidate'}
                            </h4>
                            <p className="text-[11px] text-slate-600 font-medium truncate">
                              {c.designation_normalized || c.designation_original || 'Role Unspecified'}
                            </p>
                          </div>
                          
                          {/* CV Status Badge */}
                          {c.has_cv ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                              <FileCheck2 className="w-3 h-3 text-emerald-600" />
                              With CV
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold shrink-0">
                              <FileX2 className="w-3 h-3 text-amber-600" />
                              Needs CV
                            </span>
                          )}
                        </div>

                        {/* Details chips */}
                        <div className="flex items-center gap-3 text-[11px] text-slate-500">
                          {c.experience_years !== null && c.experience_years !== undefined && (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-slate-400" />
                              {c.experience_years} yrs exp
                            </span>
                          )}
                          {c.city && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              {c.city}
                            </span>
                          )}
                        </div>

                        {/* Skills preview */}
                        {c.skills && c.skills.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {c.skills.slice(0, 3).map((s, idx) => (
                              <span
                                key={idx}
                                className="px-1.5 py-0.5 bg-white border border-slate-200 text-slate-600 rounded text-[10px]"
                              >
                                {s}
                              </span>
                            ))}
                            {c.skills.length > 3 && (
                              <span className="text-[10px] text-slate-400 self-center">
                                +{c.skills.length - 3}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Card Action Buttons */}
                      <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setSelectedCandidate(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                        >
                          <Eye className="w-3 h-3 text-slate-500" />
                          <span>View Profile</span>
                        </button>

                        <div className="flex items-center gap-1.5">
                          {/* Note Button */}
                          <button
                            onClick={() => {
                              setNoteModalCandidate(c);
                              setNewNoteText('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition-colors inline-flex items-center gap-1"
                            title="Add internal evaluation note"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Note</span>
                          </button>

                          {/* Request CV button if no CV */}
                          {!c.has_cv && (
                            <button
                              onClick={() => {
                                setRequestModalCandidate(c);
                                setIsRequestModalOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold transition-colors inline-flex items-center gap-1 shadow-2xs"
                            >
                              <Send className="w-3 h-3" />
                              <span>Request CV</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 2: MY SCREENING NOTES ════ */}
          {activeTab === 'my_notes' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-600" />
                    <span>My Screening Notes</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Evaluations and interview remarks logged by you.
                  </p>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {myNotes.length} Notes
                </span>
              </div>

              {myNotes.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl p-6">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">No notes written by you yet</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    Search candidates in Quick Talent Sourcing and click "Note" to log your remarks.
                  </p>
                  <button
                    onClick={() => setActiveTab('search')}
                    className="mt-3 px-3.5 py-1.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-colors"
                  >
                    Start Sourcing Candidates
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {myNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-2 hover:bg-white hover:border-blue-200 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-xs text-slate-900">
                            {note.candidate_name || `Candidate #${note.cv_id.slice(-6)}`}
                          </span>
                          {note.candidate_role && (
                            <span className="text-[11px] text-slate-500">• {note.candidate_role}</span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {new Date(note.created_at).toLocaleDateString()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-100 font-mono leading-relaxed">
                        "{note.note_text}"
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                        <div className="flex flex-wrap gap-1">
                          {(note.tags || []).map((t, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded-md text-[10px] font-semibold border border-blue-100"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        <Link
                          href={`/recruiter/cvs/${note.cv_id}`}
                          className="font-bold text-blue-600 hover:underline inline-flex items-center gap-1 text-[11px]"
                        >
                          <span>Candidate Page</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 3: TEAM KNOWLEDGEBASE ════ */}
          {activeTab === 'team_notes' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-600" />
                    <span>Team Knowledgebase</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Evaluations logged by colleagues in {orgName}. Avoid duplicate reach-outs.
                  </p>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {teamNotes.length} Remarks
                </span>
              </div>

              {teamNotes.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl p-6">
                  <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">No colleague remarks found</p>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    When other recruiters in {orgName} add evaluation notes to candidates, they will appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {teamNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 space-y-2 hover:bg-white hover:border-indigo-200 transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-xs text-slate-900">
                            {note.candidate_name || `Candidate #${note.cv_id.slice(-6)}`}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 text-[10px] font-semibold">
                            By {note.author_name || 'Teammate'}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">
                          {new Date(note.created_at).toLocaleDateString()}
                        </span>
                      </div>

                      <p className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-slate-100 font-mono leading-relaxed">
                        "{note.note_text}"
                      </p>

                      <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
                        <div className="flex flex-wrap gap-1">
                          {(note.tags || []).map((t, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded-md text-[10px] font-semibold"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        <Link
                          href={`/recruiter/cvs/${note.cv_id}`}
                          className="font-bold text-indigo-600 hover:underline inline-flex items-center gap-1 text-[11px]"
                        >
                          <span>Review Profile</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 4: CV REQUEST OUTREACH ════ */}
          {activeTab === 'outreach' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5 animate-in fade-in duration-150">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Send className="w-4 h-4 text-amber-600" />
                    <span>CV Request Outreach</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Candidates who do not have a CV yet. Share an upload link directly via WhatsApp or Email.
                  </p>
                </div>
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                  {outreachCandidates.length} Candidates
                </span>
              </div>

              {outreachCandidates.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-slate-200 rounded-2xl p-6">
                  <Send className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-xs font-bold text-slate-700">All loaded candidates already have CVs!</p>
                  <p className="text-xs text-slate-500 mt-1">
                    When you encounter candidates marked "Needs CV", click "Request CV" to initiate outreach.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {outreachCandidates.map((c) => (
                    <div
                      key={c.id}
                      className="p-4 rounded-xl bg-slate-50/70 border border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-white hover:border-amber-300 transition-all"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-extrabold text-xs text-slate-900 truncate">
                            {c.full_name || 'Candidate without CV'}
                          </h4>
                          <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold">
                            Missing CV
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {c.designation_normalized || c.designation_original || 'Role'} • {c.city || 'Location unverified'}
                        </p>
                        {(c.email || c.phone) && (
                          <div className="flex items-center gap-3 text-[10px] text-slate-600 pt-0.5">
                            {c.email && <span className="inline-flex items-center gap-1"><Mail className="w-3 h-3 text-slate-400" />{c.email}</span>}
                            {c.phone && <span className="inline-flex items-center gap-1"><Phone className="w-3 h-3 text-slate-400" />{c.phone}</span>}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            setRequestModalCandidate(c);
                            setIsRequestModalOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-2xs transition-all active:scale-95 inline-flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Share Upload Link</span>
                        </button>
                        <Link
                          href={`/recruiter/cvs/${c.id}`}
                          className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 transition-colors"
                          title="View Candidate Page"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}



        </div>
      </div>

      {/* ── Slide-over Candidate Detail Drawer ───────────────────────────── */}
      {selectedCandidate && (
        <CandidateDetailDrawer
          candidate={selectedCandidate}
          isOpen={Boolean(selectedCandidate)}
          onClose={() => setSelectedCandidate(null)}
        />
      )}

      {/* ── Share CV Request Modal (WhatsApp / Telegram / Email) ────────── */}
      {isRequestModalOpen && (
        <ShareCVRequestModal
          isOpen={isRequestModalOpen}
          candidate={requestModalCandidate}
          onClose={() => {
            setIsRequestModalOpen(false);
            setRequestModalCandidate(null);
          }}
          onCvRequested={() => {
            if (!requestModalCandidate) return;
            const targetId = requestModalCandidate.id;
            setCandidates((prev) =>
              prev.map((c) => (c.id === targetId ? { ...c, cv_status: 'CV_REQUESTED' } : c))
            );
          }}
        />
      )}

      {/* ── Inline Add Note Modal ────────────────────────────────────────── */}
      {noteModalCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>Add Evaluation Note</span>
              </h3>
              <button
                onClick={() => setNoteModalCandidate(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            <div className="text-xs text-slate-600">
              Candidate:{' '}
              <span className="font-bold text-slate-900">
                {noteModalCandidate.full_name || 'Candidate'}
              </span>{' '}
              ({noteModalCandidate.designation_normalized || noteModalCandidate.designation_original || 'Role'})
            </div>

            <form onSubmit={handleCreateNote} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Evaluation Feedback / Remarks
                </label>
                <textarea
                  required
                  rows={4}
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="e.g. Strong React skills, communicated well in technical screening, expecting 18 LPA..."
                  className="w-full text-xs p-3 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Tag / Stage
                </label>
                <input
                  type="text"
                  value={newNoteTags}
                  onChange={(e) => setNewNoteTags(e.target.value)}
                  placeholder="e.g. Screened, Tech Interview, Shortlisted"
                  className="w-full text-xs p-2.5 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNoteModalCandidate(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNote || !newNoteText.trim()}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-md disabled:opacity-50"
                >
                  {isSubmittingNote ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
