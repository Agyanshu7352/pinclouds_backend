'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  FileText,
  Send,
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
  Building,
  UserCheck,
  User,
  SlidersHorizontal,
  Plus
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { CVRecord, RecruiterNote } from '@/lib/types/cv';
import { CandidateDetailDrawer } from '@/components/CandidateDetailDrawer';
import { ShareCVRequestModal } from '@/components/ShareCVRequestModal';
import { ClientDossierModal } from '@/components/recruiter/ClientDossierModal';
import { OutreachModal } from '@/components/recruiter/OutreachModal';

type ActiveTab = 'finder' | 'my_notes' | 'outreach' | 'jd_launchpad';

export default function IndividualRecruiterDashboardPage() {
  const { user, loading: authLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<ActiveTab>('finder');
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

  // Client Presentation Dossier Modal
  const [dossierModalCandidate, setDossierModalCandidate] = useState<CVRecord | null>(null);
  const [isDossierModalOpen, setIsDossierModalOpen] = useState(false);

  // Outreach Modal
  const [outreachModalCandidate, setOutreachModalCandidate] = useState<CVRecord | null>(null);
  const [isOutreachModalOpen, setIsOutreachModalOpen] = useState(false);

  // Inline Note Modal
  const [noteModalCandidate, setNoteModalCandidate] = useState<CVRecord | null>(null);
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteTags, setNewNoteTags] = useState('Shortlisted');
  const [isSubmittingNote, setIsSubmittingNote] = useState(false);

  // Quick JD text for launchpad
  const [quickJdText, setQuickJdText] = useState('');

  // 1. Initial Load: Fetch Notes & Initial Candidates
  const loadInitialData = async () => {
    setLoading(true);
    try {
      const [notesRes, candidatesRes] = await Promise.all([
        fetch('/api/organization/notes?limit=50'),
        fetch('/api/recruiter/cvs/search?limit=12'),
      ]);

      if (notesRes.ok) {
        const nData = await notesRes.json();
        setNotes(nData.notes || []);
      }

      if (candidatesRes.ok) {
        const cData = await candidatesRes.json();
        setCandidates(cData.cvs || []);
        setCandidatesTotal(cData.total || 0);
      }
    } catch (err) {
      console.error('Failed to load recruiter workspace data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitialData();
  }, []);

  // 2. Fetch candidates when searching
  const fetchCandidates = async (query = '', cvStatus = 'ALL') => {
    setSearchLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('query', query.trim());
      if (cvStatus !== 'ALL') params.set('cvStatus', cvStatus);
      params.set('limit', '12');

      const res = await fetch(`/api/recruiter/cvs/search?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCandidates(data.cvs || []);
        setCandidatesTotal(data.total || 0);
      }
    } catch (err) {
      console.error('Failed to search candidates:', err);
    } finally {
      setSearchLoading(false);
    }
  };

  // Debounced search effect
  useEffect(() => {
    const timer = setTimeout(() => {
      if (searchQuery.trim() || filterCvStatus !== 'ALL') {
        fetchCandidates(searchQuery, filterCvStatus);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [searchQuery, filterCvStatus]);

  // Derived metrics
  const myNotes = useMemo(() => {
    if (!user) return notes;
    return notes.filter(
      (n) => n.author_user_id === user.id || n.author_email?.toLowerCase() === user.email?.toLowerCase()
    );
  }, [notes, user]);

  const outreachCandidates = useMemo(() => {
    return candidates.filter((c) => c.cv_status === 'WITHOUT_CV' || c.has_cv === false);
  }, [candidates]);

  // Handler: Submit Note
  const handleSubmitNote = async (e: React.FormEvent) => {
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
          setNotes([data.note, ...notes]);
        }
        setNoteModalCandidate(null);
        setNewNoteText('');
        setNewNoteTags('Shortlisted');
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || 'Failed to save note');
      }
    } catch (err: any) {
      alert(err.message || 'Error saving note');
    } finally {
      setIsSubmittingNote(false);
    }
  };

  const handleOpenNoteModal = (candidate: CVRecord) => {
    setNoteModalCandidate(candidate);
    setNewNoteText('');
    setNewNoteTags('Shortlisted');
  };

  const handleOpenRequestModal = (candidate: CVRecord) => {
    setRequestModalCandidate(candidate);
    setIsRequestModalOpen(true);
  };

  const popularSkills = ['React', 'Python', 'Node.js', 'Next.js', 'DevOps', 'Product Manager', 'Data Engineer'];

  return (
    <div className="space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      
      {/* ── 1. Hero Workspace Banner ─────────────────────────────────────── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 sm:p-8 text-white shadow-xl">
        <div className="absolute top-0 right-0 -translate-y-12 translate-x-12 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 right-32 translate-y-12 w-64 h-64 bg-indigo-500/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/20 text-blue-200 text-xs font-semibold backdrop-blur-md border border-blue-400/20">
              <Sparkles className="w-3.5 h-3.5 text-blue-300" />
              Independent Talent Workstation
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome, {user?.displayName || 'Recruiter'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Your autonomous hiring command center. Search across 100,000+ verified talent profiles, log private evaluation notes, match job specifications, and request direct CV uploads.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
            <Link
              href="/recruiter/search"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md shadow-blue-500/25 transition-all group"
            >
              <Search className="w-4 h-4 text-blue-200 group-hover:scale-110 transition-transform" />
              <span>Full Search Engine</span>
            </Link>

            <Link
              href="/recruiter/jd-search"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs backdrop-blur-md border border-white/15 transition-all"
            >
              <Sparkles className="w-4 h-4 text-amber-300" />
              <span>AI JD Matchmaker</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── 2. KPI Metrics Bar ───────────────────────────────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Metric 1 */}
        <div
          onClick={() => setActiveTab('finder')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'finder' ? 'border-blue-500 ring-2 ring-blue-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Candidate Pool</span>
            <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <Search className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">
              {candidatesTotal > 0 ? candidatesTotal.toLocaleString() : '100,000+'}
            </span>
            <span className="text-xs text-slate-500 font-semibold">profiles</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Live database</span>
            <span className="font-bold text-blue-600">Search &rarr;</span>
          </div>
        </div>

        {/* Metric 2 */}
        <div
          onClick={() => setActiveTab('my_notes')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'my_notes' ? 'border-indigo-500 ring-2 ring-indigo-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Evaluations & Notes</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">{myNotes.length}</span>
            <span className="text-xs text-slate-500 font-semibold">evaluated</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Private remarks</span>
            <span className="font-bold text-indigo-600">Review &rarr;</span>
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
            <span className="text-xs text-slate-500 font-semibold">requests pending</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">1-click WhatsApp/link</span>
            <span className="font-bold text-amber-600">Dispatch &rarr;</span>
          </div>
        </div>

        {/* Metric 4 */}
        <div
          onClick={() => setActiveTab('jd_launchpad')}
          className={`cursor-pointer bg-white rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs hover:shadow-md ${
            activeTab === 'jd_launchpad' ? 'border-purple-500 ring-2 ring-purple-500/10' : 'border-slate-200/80 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">AI JD Matcher</span>
            <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <Sparkles className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-slate-900">AI Assist</span>
            <span className="text-xs text-slate-500 font-semibold">Semantic Match</span>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Paste Job Specs</span>
            <span className="font-bold text-purple-600">Launch &rarr;</span>
          </div>
        </div>
      </div>

      {/* ── 3. Dual-Panel Navigation & Main Content ───────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* ── Left Navigation / Option Panel (4 cols) ────────────────────── */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-100 bg-slate-50/70">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Workspace Modules
              </span>
            </div>

            <div className="p-2 space-y-1">
              {/* Option 1: Quick Finder */}
              <button
                onClick={() => setActiveTab('finder')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'finder'
                    ? 'bg-blue-50 text-blue-900 border border-blue-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'finder' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Search className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">Quick Talent Finder</div>
                    <div className="text-[11px] text-slate-500 truncate">Instant search & sourcing</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>

              {/* Option 2: My Evaluated Candidates */}
              <button
                onClick={() => setActiveTab('my_notes')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'my_notes'
                    ? 'bg-indigo-50 text-indigo-900 border border-indigo-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'my_notes' ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">My Evaluated Candidates</div>
                    <div className="text-[11px] text-slate-500 truncate">Private notes & shortlists</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 shrink-0">
                  {myNotes.length}
                </span>
              </button>

              {/* Option 3: CV Outreach */}
              <button
                onClick={() => setActiveTab('outreach')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'outreach'
                    ? 'bg-amber-50 text-amber-900 border border-amber-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'outreach' ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">CV Outreach Stream</div>
                    <div className="text-[11px] text-slate-500 truncate">Candidate upload links</div>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 shrink-0">
                  {outreachCandidates.length}
                </span>
              </button>

              {/* Option 4: JD Matchmaker */}
              <button
                onClick={() => setActiveTab('jd_launchpad')}
                className={`w-full text-left p-3 rounded-xl transition-all flex items-center justify-between ${
                  activeTab === 'jd_launchpad'
                    ? 'bg-purple-50 text-purple-900 border border-purple-200/70 shadow-2xs'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      activeTab === 'jd_launchpad' ? 'bg-purple-600 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs truncate">AI JD Matchmaker</div>
                    <div className="text-[11px] text-slate-500 truncate">Paste JD and auto-match</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
              </button>
            </div>
          </div>

          {/* Dedicated Deep Link Card */}
          <div className="bg-gradient-to-br from-slate-900 to-indigo-950 rounded-2xl p-5 text-white shadow-sm space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
              <ShieldCheck className="w-4 h-4" />
              <span>Deep Sourcing Search Engine</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Need advanced 20+ facet filtering with salary, notice period, graduation year, state/region, and bulk CSV export?
            </p>
            <Link
              href="/recruiter/search"
              className="inline-flex items-center justify-between w-full px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition-colors shadow-sm"
            >
              <span>Launch Full Search Engine</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* ── Right Content / Detail Panel (8 cols) ─────────────────────── */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* ════ TAB 1: QUICK CANDIDATE FINDER ════ */}
          {activeTab === 'finder' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5">
              
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Search className="w-4 h-4 text-blue-600" />
                    <span>Quick Candidate Finder</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Search candidate profiles across skills, job titles, and experience in real-time.
                  </p>
                </div>
                <div className="text-xs font-semibold text-slate-500">
                  Total Available: <strong className="text-slate-900">{candidatesTotal.toLocaleString()}</strong>
                </div>
              </div>

              {/* Search & Filter Controls */}
              <div className="space-y-3">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    placeholder="Search candidate by skill (e.g. React, Python), title, or location..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-24 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
                  />
                  {searchLoading && (
                    <RefreshCw className="w-4 h-4 text-blue-600 animate-spin absolute right-3.5 top-3.5" />
                  )}
                </div>

                {/* Popular Skill Pills */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] font-bold text-slate-400 mr-1">Popular:</span>
                  {popularSkills.map((skill) => (
                    <button
                      key={skill}
                      onClick={() => setSearchQuery(skill)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                        searchQuery.toLowerCase() === skill.toLowerCase()
                          ? 'bg-blue-600 text-white shadow-2xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {skill}
                    </button>
                  ))}
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="text-xs text-slate-400 hover:text-slate-600 underline ml-2"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Candidate Grid */}
              {loading || searchLoading ? (
                <div className="py-20 text-center text-xs text-slate-400 bg-slate-50/50 rounded-2xl border border-slate-100">
                  <RefreshCw className="w-6 h-6 animate-spin text-blue-600 mx-auto mb-2" />
                  Searching talent database...
                </div>
              ) : candidates.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400 bg-slate-50/50 rounded-2xl border border-slate-100 space-y-2">
                  <AlertCircle className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="font-bold text-slate-700">No candidates found for &quot;{searchQuery}&quot;</p>
                  <p className="text-slate-400">Try broadening your search term or search by a single primary skill.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {candidates.map((candidate) => {
                    const hasNote = notes.some((n) => n.cv_id === candidate.id);
                    const isMissingCv = candidate.cv_status === 'WITHOUT_CV' || candidate.has_cv === false;

                    return (
                      <div
                        key={candidate.id}
                        className="bg-white rounded-2xl border border-slate-200/80 p-4 hover:border-blue-300 hover:shadow-md transition-all flex flex-col justify-between space-y-3 group"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h4 className="font-extrabold text-sm text-slate-900 group-hover:text-blue-600 transition-colors truncate">
                                {candidate.full_name}
                              </h4>
                              <p className="text-xs text-slate-600 font-medium truncate mt-0.5">
                                {candidate.designation_original || candidate.designation_normalized || 'Experienced Professional'}
                              </p>
                            </div>

                            <span
                              className={`shrink-0 inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isMissingCv
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {isMissingCv ? (
                                <>
                                  <FileX2 className="w-3 h-3" /> Needs CV
                                </>
                              ) : (
                                <>
                                  <FileCheck2 className="w-3 h-3" /> CV Available
                                </>
                              )}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
                            <span className="flex items-center gap-1">
                              <Briefcase className="w-3 h-3 text-slate-400" />
                              {candidate.experience_years ? `${candidate.experience_years} yrs` : 'Experienced'}
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-400" />
                              {candidate.city || candidate.country || 'India'}
                            </span>
                          </div>

                          {candidate.skills && candidate.skills.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1">
                              {candidate.skills.slice(0, 3).map((s, idx) => (
                                <span
                                  key={idx}
                                  className="text-[10px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium"
                                >
                                  {s}
                                </span>
                              ))}
                              {candidate.skills.length > 3 && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-slate-50 text-slate-400">
                                  +{candidate.skills.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Action buttons */}
                        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 text-xs">
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setSelectedCandidate(candidate)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-blue-600 hover:bg-blue-50 font-bold text-[11px] transition-colors"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Profile</span>
                            </button>

                            <button
                              onClick={() => {
                                setDossierModalCandidate(candidate);
                                setIsDossierModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-slate-700 hover:bg-slate-100 font-bold text-[11px] transition-colors border border-slate-200"
                              title="Generate 1-Click Client Presentation Dossier"
                            >
                              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                              <span>Dossier</span>
                            </button>

                            <button
                              onClick={() => {
                                setOutreachModalCandidate(candidate);
                                setIsOutreachModalOpen(true);
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-emerald-700 bg-emerald-50 hover:bg-emerald-100 font-bold text-[11px] transition-colors border border-emerald-200"
                              title="1-Click WhatsApp, Email & LinkedIn Outreach"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Reach Out</span>
                            </button>
                          </div>


                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleOpenNoteModal(candidate)}
                              className={`p-1.5 rounded-lg text-[11px] font-semibold transition-colors flex items-center gap-1 ${
                                hasNote
                                  ? 'bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                                  : 'text-slate-500 hover:bg-slate-100'
                              }`}
                              title="Write or view private note"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>{hasNote ? 'Note Logged' : 'Add Note'}</span>
                            </button>

                            {isMissingCv && (
                              <button
                                onClick={() => handleOpenRequestModal(candidate)}
                                className="p-1.5 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100 text-[11px] font-bold transition-colors"
                                title="Request CV upload link"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 2: MY EVALUATED CANDIDATES ════ */}
          {activeTab === 'my_notes' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    <span>My Evaluated Candidates</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Your personal notes, screening logs, and evaluation tags.
                  </p>
                </div>
                <div className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1 rounded-full">
                  Total Notes: {myNotes.length}
                </div>
              </div>

              {myNotes.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400 bg-slate-50/50 rounded-2xl border border-slate-100 space-y-2">
                  <FileText className="w-8 h-8 text-slate-300 mx-auto" />
                  <p className="font-bold text-slate-700">No notes written yet</p>
                  <p className="text-slate-400">Search for candidates in the Quick Finder and click &quot;Add Note&quot; to log your screening remarks.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {myNotes.map((note) => (
                    <div
                      key={note.id}
                      className="p-4 rounded-xl border border-slate-200/80 bg-white hover:border-slate-300 transition-all space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="font-bold text-xs text-slate-900">
                            Candidate ID: <span className="font-mono text-indigo-700">{note.cv_id}</span>
                          </h4>
                          <span className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Clock className="w-3 h-3" />
                            {new Date(note.created_at).toLocaleDateString(undefined, {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {note.tags && note.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {note.tags.map((tag, idx) => (
                              <span
                                key={idx}
                                className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200"
                              >
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <p className="text-xs text-slate-700 bg-slate-50/80 p-3 rounded-lg leading-relaxed whitespace-pre-wrap">
                        {note.note_text}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 3: CV OUTREACH STREAM ════ */}
          {activeTab === 'outreach' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Send className="w-4 h-4 text-amber-600" />
                    <span>CV Outreach & Upload Collection</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Profiles without CV documents. Send direct self-upload links via WhatsApp, Telegram, or email.
                  </p>
                </div>
                <div className="text-xs font-bold text-amber-800 bg-amber-50 px-3 py-1 rounded-full border border-amber-200">
                  {outreachCandidates.length} Candidates Pending
                </div>
              </div>

              {outreachCandidates.length === 0 ? (
                <div className="py-16 text-center text-xs text-slate-400 bg-slate-50/50 rounded-2xl border border-slate-100 space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                  <p className="font-bold text-slate-700">All current candidates have uploaded CVs</p>
                  <p className="text-slate-400">When you discover candidates without CVs, they will appear here for 1-click sharing.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {outreachCandidates.map((candidate) => (
                    <div
                      key={candidate.id}
                      className="p-4 rounded-xl border border-slate-200/80 bg-white hover:border-amber-300 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="font-bold text-xs text-slate-900 truncate">
                            {candidate.full_name}
                          </h4>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                            Needs CV
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 truncate mt-0.5">
                          {candidate.designation_original || 'Professional'} • {candidate.city || 'India'}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            setOutreachModalCandidate(candidate);
                            setIsOutreachModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs shadow-xs transition-colors"
                          title="1-Click WhatsApp, Email & LinkedIn Outreach"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>AI Reach Out</span>
                        </button>

                        <button
                          onClick={() => handleOpenRequestModal(candidate)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs transition-colors"
                          title="Send CV Upload Request Link"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Upload Link</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ════ TAB 4: AI JD MATCHMAKER LAUNCHPAD ════ */}
          {activeTab === 'jd_launchpad' && (
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs p-5 sm:p-6 space-y-5">
              <div className="pb-4 border-b border-slate-100">
                <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-purple-600" />
                  <span>AI Job Description Matchmaker Launchpad</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Paste your client&apos;s Job Description. Our semantic matching engine will rank 100,000+ candidates based on core requirements, tech stack, and experience.
                </p>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Paste Job Description / Requirements
                  </label>
                  <textarea
                    rows={5}
                    value={quickJdText}
                    onChange={(e) => setQuickJdText(e.target.value)}
                    placeholder="e.g. Looking for a Senior Full Stack Engineer with 4+ years in React, Node.js, PostgreSQL, and AWS..."
                    className="w-full p-3.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                  />
                </div>

                <div className="flex items-center justify-between gap-3 pt-2">
                  <span className="text-xs text-slate-400">
                    AI analyzes skills, seniority, and matching criteria automatically.
                  </span>

                  <Link
                    href={`/recruiter/jd-search${quickJdText.trim() ? `?jd=${encodeURIComponent(quickJdText.trim())}` : ''}`}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs shadow-sm transition-all"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Run AI Semantic Match</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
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
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-indigo-600" />
                <h4 className="font-extrabold text-sm text-slate-900">Add Private Note</h4>
              </div>
              <button
                onClick={() => setNoteModalCandidate(null)}
                className="text-slate-400 hover:text-slate-600 text-xs font-bold"
              >
                ✕
              </button>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-800">{noteModalCandidate.full_name}</p>
              <p className="text-[11px] text-slate-500">
                {noteModalCandidate.designation_original || 'Candidate'}
              </p>
            </div>

            <form onSubmit={handleSubmitNote} className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Evaluation Tag
                </label>
                <select
                  value={newNoteTags}
                  onChange={(e) => setNewNoteTags(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white"
                >
                  <option value="Shortlisted">⭐ Shortlisted</option>
                  <option value="Screened">✅ Screened - Passed</option>
                  <option value="Interviewing">💬 Interviewing</option>
                  <option value="Offered">🎉 Offered</option>
                  <option value="On Hold">⏸️ On Hold</option>
                  <option value="Rejected">❌ Rejected</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Private Screening Remarks
                </label>
                <textarea
                  rows={4}
                  required
                  placeholder="e.g. Great communication skills. Strong in React hooks and system design. Available within 15 days..."
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setNoteModalCandidate(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingNote}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-50 transition-colors"
                >
                  {isSubmittingNote ? 'Saving...' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Confidential Client Presentation Dossier Modal ─────────────────── */}
      <ClientDossierModal
        isOpen={isDossierModalOpen}
        candidate={dossierModalCandidate}
        onClose={() => {
          setIsDossierModalOpen(false);
          setDossierModalCandidate(null);
        }}
      />

      {/* ── 1-Click Personalized WhatsApp & Email Outreach Modal ─────────── */}
      <OutreachModal
        isOpen={isOutreachModalOpen}
        candidate={outreachModalCandidate}
        onClose={() => {
          setIsOutreachModalOpen(false);
          setOutreachModalCandidate(null);
        }}
      />

    </div>
  );
}


