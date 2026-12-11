'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Sparkles,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Eye,
  MessageSquare,
} from 'lucide-react';
import { CVRecord } from '@/lib/types/cv';

interface JdMatcherPanelProps {
  mode?: 'recruiter' | 'admin';
  onQuickInspect?: (cv: CVRecord) => void;
  onReachOut?: (cv: CVRecord) => void;
}

const SAMPLE_JD = `Lead DevOps Engineer (Kubernetes & AWS)
Looking for an experienced engineer to manage our cloud infrastructure:
- 6+ years of DevOps or Cloud engineering experience
- Advanced hands-on skills in Kubernetes, Docker, Terraform, and CI/CD
- Strong proficiency with AWS or GCP cloud architectures
- Scripting knowledge in Python or Bash`;

export function JdMatcherPanel({
  mode = 'recruiter',
  onQuickInspect,
  onReachOut,
}: JdMatcherPanelProps) {
  const [jdText, setJdText] = useState('');
  const [designationFilter, setDesignationFilter] = useState('');
  const [minExp, setMinExp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<any[] | null>(null);

  const handleMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jdText.trim() || jdText.trim().length < 20) {
      setError('Please paste a job description with at least 20 characters.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/recruiter/jd-search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jdText,
          designationFilter: designationFilter || undefined,
          minExp: minExp || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to match candidates');

      setCandidates(data.candidates || []);
    } catch (err: any) {
      setError(err.message || 'Error running JD-to-database match');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleMatch} className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-bold mb-1 border border-blue-100">
              <Sparkles className="w-3 h-3" /> Automated JD Ranking
            </div>
            <h3 className="text-base font-extrabold text-slate-900">JD-to-Database Matching</h3>
          </div>
          <button
            type="button"
            onClick={() => setJdText(SAMPLE_JD)}
            className="text-xs text-blue-600 hover:underline font-semibold"
          >
            Load Sample DevOps JD
          </button>
        </div>

        <textarea
          rows={5}
          value={jdText}
          onChange={(e) => setJdText(e.target.value)}
          placeholder="Paste job qualifications, required tech stack, and responsibilities..."
          className="w-full rounded-xl border border-slate-300 p-3.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono leading-relaxed"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Optional Designation Constraint
            </label>
            <input
              type="text"
              value={designationFilter}
              onChange={(e) => setDesignationFilter(e.target.value)}
              placeholder="e.g. DevOps Engineer"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Optional Minimum Experience (Years)
            </label>
            <input
              type="number"
              step="0.5"
              value={minExp}
              onChange={(e) => setMinExp(e.target.value)}
              placeholder="e.g. 5"
              className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-50"
          >
            {loading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                Matching Repository CVs...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-blue-200" />
                Search & Rank Candidates
              </>
            )}
          </button>
        </div>
      </form>

      {candidates && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">
              Ranked Candidate Matches ({candidates.length})
            </h3>
            <span className="text-xs text-slate-400">Sorted by match score</span>
          </div>

          {candidates.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-2xl border border-slate-200">
              No matching candidate profiles met the specified constraints.
            </div>
          ) : (
            candidates.map((match, idx) => (
              <div
                key={match.cv.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4 hover:border-blue-300 transition-all"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold text-xs flex items-center justify-center">
                        #{idx + 1}
                      </span>
                      <h4 className="font-bold text-slate-900 text-base">
                        {match.cv.full_name || 'Candidate'}
                      </h4>
                    </div>
                    <div className="text-xs text-slate-600 mt-1 flex flex-wrap gap-2">
                      <span className="font-semibold text-blue-600">{match.cv.designation_normalized}</span>
                      <span>•</span>
                      <span>{match.cv.experience_years ? `${match.cv.experience_years} yrs exp` : 'N/A'}</span>
                      <span>•</span>
                      <span>{match.cv.city ? `${match.cv.city}, ${match.cv.country}` : 'India'}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <div
                      className={`px-3 py-1 rounded-xl font-bold text-xs ${
                        match.matchScore >= 80
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : match.matchScore >= 60
                          ? 'bg-blue-50 text-blue-700 border border-blue-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      }`}
                    >
                      {match.matchScore}% Match
                    </div>
                    {onQuickInspect && (
                      <button
                        type="button"
                        onClick={() => onQuickInspect(match.cv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold border border-blue-200"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    )}
                    {onReachOut && (
                      <button
                        type="button"
                        onClick={() => onReachOut(match.cv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold border border-emerald-200"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Reach Out</span>
                      </button>
                    )}
                    <Link
                      href={mode === 'admin' ? `/admin/cvs/${match.cv.id}` : `/recruiter/cvs/${match.cv.id}`}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-blue-700 px-2 py-1"
                    >
                      <span>{mode === 'admin' ? 'Edit Record' : 'View Profile'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-700 mb-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Matched Skills ({match.matchedSkills.length})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {match.matchedSkills.map((s: string, i: number) => (
                        <span
                          key={i}
                          className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[11px] font-medium border border-emerald-100"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-slate-700 mb-1 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" /> Experience Assessment
                    </div>
                    <p className="text-slate-600 text-[11px] leading-relaxed">
                      {match.experienceAssessment}
                    </p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
