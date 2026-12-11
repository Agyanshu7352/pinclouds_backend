'use client';

import React, { useEffect, useState } from 'react';
import { 
  Sparkles, 
  Search, 
  ArrowRight, 
  X, 
  Loader2, 
  CheckCircle2, 
  Briefcase, 
  MapPin, 
  Clock, 
  Tag, 
  FileCheck2, 
  RotateCcw,
  Lightbulb,
  Zap
} from 'lucide-react';
import { CopilotSearchFilters } from '@/app/api/recruiter/search/copilot/route';

interface AiSearchCopilotBarProps {
  onApplyFilters: (filters: CopilotSearchFilters, explanation: string, originalPrompt: string) => void;
  onClearCopilot: () => void;
  activePrompt?: string | null;
  activeExplanation?: string | null;
  appliedFilters?: CopilotSearchFilters | null;
}

const QUICK_PROMPT_CHIPS = [
  {
    label: 'React in Kolkata (3-5 yrs)',
    query: 'React and Next.js developer in Kolkata with 3 to 5 years experience',
    icon: '⚡'
  },
  {
    label: 'Senior Python & AWS with CV',
    query: 'Senior Python engineer with AWS and CV available',
    icon: '🚀'
  },
  {
    label: 'DevOps & K8s in Bengaluru',
    query: 'DevOps engineer with Kubernetes and Docker in Bengaluru',
    icon: '☁️'
  },
  {
    label: 'Fintech Backend (Node/Go)',
    query: 'Backend developer with Fintech domain and Node.js or Golang',
    icon: '💼'
  },
  {
    label: 'Junior / Fresher Frontend',
    query: 'Fresher or junior frontend developer in Pune',
    icon: '🎯'
  }
];

export function AiSearchCopilotBar({
  onApplyFilters,
  onClearCopilot,
  activePrompt,
  activeExplanation,
  appliedFilters
}: AiSearchCopilotBarProps) {
  const [query, setQuery] = useState(activePrompt || '');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setQuery(activePrompt || '');
  }, [activePrompt]);

  const handleRunCopilot = async (promptToRun?: string) => {
    const text = (promptToRun !== undefined ? promptToRun : query).trim();
    if (!text) return;

    setLoading(true);
    setErrorMsg(null);
    setQuery(text);

    try {
      const res = await fetch('/api/recruiter/search/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: text })
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Copilot search parsing failed');
      }

      const data = await res.json();
      if (data.success && data.filters) {
        onApplyFilters(data.filters, data.explanation || '', text);
      } else {
        throw new Error('Invalid response from Copilot');
      }
    } catch (err: any) {
      console.error('Copilot request failed:', err);
      setErrorMsg(err.message || 'Failed to process natural language search');
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleRunCopilot();
    }
  };

  const handleClear = () => {
    setQuery('');
    setErrorMsg(null);
    onClearCopilot();
  };

  const hasActiveCopilot = Boolean(activeExplanation || (appliedFilters && Object.values(appliedFilters).some(v => v !== null && v !== undefined && (Array.isArray(v) ? v.length > 0 : true))));

  return (
    <div className="w-full bg-gradient-to-r from-indigo-900/5 via-blue-900/5 to-purple-900/5 rounded-2xl border border-indigo-200/80 shadow-xs p-4 sm:p-5 transition-all">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-indigo-100/80">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-indigo-600 via-blue-600 to-violet-600 text-white flex items-center justify-center shadow-xs shadow-indigo-200">
            <Sparkles className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900 tracking-tight">AI Talent Copilot</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700 border border-indigo-200">
                Groq 120B Fast LLM
              </span>
            </div>
            <p className="text-[11px] text-slate-500 font-medium">
              Search candidate repository in plain English or Hinglish
            </p>
          </div>
        </div>

        {hasActiveCopilot && (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-xs font-bold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 transition-all shadow-2xs hover:text-red-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Copilot</span>
          </button>
        )}
      </div>

      {/* Main Search Bar Form */}
      <div className="relative flex flex-col sm:flex-row items-stretch gap-2">
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-indigo-500">
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </div>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="e.g. 'React dev in Kolkata with 3-5 yrs exp in Fintech', 'Senior Python AWS engineer with CV'..."
            disabled={loading}
            className="w-full pl-10 pr-10 py-3 rounded-xl bg-white border border-indigo-200/90 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all shadow-2xs disabled:bg-slate-50"
          />
          {query && !loading && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => handleRunCopilot()}
          disabled={loading || !query.trim()}
          className="px-5 py-3 rounded-xl font-bold text-xs sm:text-sm text-white bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:from-blue-700 hover:to-violet-700 active:scale-[0.99] disabled:opacity-50 disabled:pointer-events-none transition-all shadow-xs shadow-indigo-200 flex items-center justify-center gap-2 flex-shrink-0"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Analyzing...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>Search with Copilot</span>
              <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
            </>
          )}
        </button>
      </div>

      {/* Error Notice */}
      {errorMsg && (
        <div className="mt-2 text-xs text-red-600 font-semibold flex items-center gap-1.5">
          <X className="w-3.5 h-3.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Preset Quick Chips */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-slate-500 flex items-center gap-1 mr-1">
          <Zap className="w-3 h-3 text-amber-500" />
          <span>Try:</span>
        </span>
        {QUICK_PROMPT_CHIPS.map((chip, idx) => (
          <button
            key={idx}
            type="button"
            onClick={() => handleRunCopilot(chip.query)}
            disabled={loading}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/90 hover:bg-white text-slate-700 hover:text-indigo-700 border border-indigo-100 hover:border-indigo-300 shadow-2xs transition-all active:scale-95"
          >
            <span>{chip.icon}</span>
            <span>{chip.label}</span>
          </button>
        ))}
      </div>

      {/* Active AI Query Interpretation & Applied Filter Tags */}
      {hasActiveCopilot && (
        <div className="mt-4 pt-3.5 border-t border-indigo-100/90 bg-white/80 rounded-xl p-3 border border-indigo-100 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span className="text-xs font-bold text-slate-900">
                {activeExplanation || 'AI criteria applied to candidate repository:'}
              </span>
            </div>
            <span className="text-[10px] font-semibold text-slate-400">
              Filters populated in sidebar below
            </span>
          </div>

          {/* Extracted Parameter Badges */}
          {appliedFilters && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {appliedFilters.designation && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  <Briefcase className="w-3 h-3 text-indigo-500" />
                  <span>Role: {appliedFilters.designation}</span>
                </span>
              )}

              {appliedFilters.city && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  <MapPin className="w-3 h-3 text-blue-500" />
                  <span>City: {appliedFilters.city}</span>
                </span>
              )}

              {(appliedFilters.minExp !== null || appliedFilters.maxExp !== null) && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
                  <Clock className="w-3 h-3 text-violet-500" />
                  <span>Exp: {appliedFilters.minExp ?? 0}–{appliedFilters.maxExp ?? '∞'} yrs</span>
                </span>
              )}

              {appliedFilters.skills && appliedFilters.skills.length > 0 && (
                appliedFilters.skills.map(s => (
                  <span key={s} className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    <Tag className="w-3 h-3 text-emerald-500" />
                    <span>Skill: {s}</span>
                  </span>
                ))
              )}

              {appliedFilters.hasCv !== null && appliedFilters.hasCv !== undefined && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-cyan-50 text-cyan-700 border border-cyan-200">
                  <FileCheck2 className="w-3 h-3 text-cyan-500" />
                  <span>{appliedFilters.hasCv ? 'With CV Only' : 'Without CV'}</span>
                </span>
              )}

              {appliedFilters.query && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <Search className="w-3 h-3 text-amber-500" />
                  <span>Keyword: {appliedFilters.query}</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

