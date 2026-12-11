'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Copy,
  Check,
  Sparkles,
  ShieldCheck,
  Briefcase,
  MapPin,
  Clock,
  Award,
  Layers,
  GraduationCap,
  ExternalLink,
  ChevronRight,
  RefreshCw,
  Share2,
  Lock
} from 'lucide-react';
import { CVRecord } from '@/lib/types/cv';
import { ClientDossierData } from '@/app/api/recruiter/candidates/[id]/dossier/route';

interface ClientDossierModalProps {
  candidate: CVRecord | null;
  isOpen: boolean;
  onClose: () => void;
}

export function ClientDossierModal({ candidate, isOpen, onClose }: ClientDossierModalProps) {
  const [dossier, setDossier] = useState<ClientDossierData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [anonymizationMode, setAnonymizationMode] = useState<'ID' | 'FIRST_NAME'>('ID');
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const fetchDossier = async (mode: 'ID' | 'FIRST_NAME') => {
    if (!candidate) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/recruiter/candidates/${candidate.id}/dossier`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anonymizationMode: mode }),
      });
      const data = await res.json();
      if (res.ok && data.dossier) {
        setDossier(data.dossier);
      } else {
        setError(data.error || 'Failed to generate client dossier');
      }
    } catch (err: any) {
      setError(err.message || 'Network error while generating dossier');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && candidate) {
      fetchDossier(anonymizationMode);
    } else {
      setDossier(null);
    }
  }, [isOpen, candidate?.id]);

  const handleModeChange = (mode: 'ID' | 'FIRST_NAME') => {
    setAnonymizationMode(mode);
    fetchDossier(mode);
  };

  const handlePrint = () => {
    window.print();
  };

  const handleCopyPitch = () => {
    if (!dossier) return;
    const textToCopy = `📋 CONFIDENTIAL CANDIDATE DOSSIER — ${dossier.anonymizedName}
Target Role: ${dossier.designation} (${dossier.experienceYears || '3+'} Years Exp)
Location: ${dossier.city || 'Metro Area'}, ${dossier.country || 'India'}

✨ EXECUTIVE PROFILE:
${dossier.executiveSummary}

🎯 TOP COMPETENCIES:
${dossier.coreCompetencies.map(c => `• ${c}`).join('\n')}

🚀 PROVEN ACCOMPLISHMENTS:
${dossier.keyAccomplishments.map(a => `• ${a}`).join('\n')}

💻 CORE TECH STACK:
${(dossier.categorizedSkills.core || []).join(', ')}

---
Prepared by Pinclouds Talent Intelligence for Client Evaluation. Direct candidate poaching protected under terms.`;

    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleCopyShareLink = () => {
    const url = `${window.location.origin}/dossier/${candidate?.id || ''}?preview=confidential`;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  if (!isOpen || !candidate) return null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:p-0 print:bg-white print:static">
      <div 
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden print:max-h-none print:shadow-none print:border-none print:rounded-none"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header - Screen only */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-slate-900 text-white flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-wider uppercase text-blue-400">Client Presentation Dossier</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30">
                  <Lock className="w-2.5 h-2.5" /> PII Redacted
                </span>
              </div>
              <h3 className="text-base font-bold text-white leading-tight">
                {candidate.full_name || 'Candidate'} — Confidential Profile
              </h3>
            </div>
          </div>

          {/* Anonymization Mode Switcher & Close */}
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center bg-slate-800 p-1 rounded-xl border border-slate-700 text-xs">
              <button
                onClick={() => handleModeChange('ID')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                  anonymizationMode === 'ID'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Anonymous ID
              </button>
              <button
                onClick={() => handleModeChange('FIRST_NAME')}
                className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                  anonymizationMode === 'FIRST_NAME'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                First Name Only
              </button>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Area - Scrollable on Screen, Full on Print */}
        <div className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6 print:overflow-visible print:p-0">
          
          {loading ? (
            <div className="py-20 flex flex-col items-center justify-center text-center space-y-4">
              <div className="relative">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center animate-pulse">
                  <Sparkles className="w-7 h-7 text-blue-600 animate-spin" />
                </div>
              </div>
              <div>
                <h4 className="text-base font-bold text-slate-900">Synthesizing Executive Client Dossier...</h4>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Groq AI is redacting contact information, analyzing project impact, and formatting executive accomplishments.
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-center">
              <p className="font-bold text-sm">Failed to generate dossier</p>
              <p className="text-xs mt-1 text-rose-600">{error}</p>
              <button
                onClick={() => fetchDossier(anonymizationMode)}
                className="mt-4 px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl hover:bg-rose-700 transition-colors inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Generation</span>
              </button>
            </div>
          ) : dossier ? (
            <div className="space-y-6 print:space-y-4">
              
              {/* Agency Brand Header (Appears in Print & Screen) */}
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-lg shadow-sm">
                    P
                  </div>
                  <div>
                    <div className="text-xs font-black tracking-widest uppercase text-blue-600">Pinclouds Talent Network</div>
                    <div className="text-lg font-extrabold text-slate-900 tracking-tight">EXECUTIVE CANDIDATE DOSSIER</div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-[11px] font-bold border border-slate-200">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                    <span>VERIFIED PROFILE</span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 font-medium">Ref: {dossier.anonymizedId}</div>
                </div>
              </div>

              {/* Candidate Headline Box */}
              <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 rounded-2xl p-6 text-white shadow-lg print:shadow-none print:text-slate-900 print:bg-slate-50 print:border print:border-slate-300">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold tracking-wider text-blue-400 print:text-blue-600 uppercase">
                      Candidate Profile
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-black mt-1 tracking-tight text-white print:text-slate-900">
                      {dossier.anonymizedName}
                    </h2>
                    <p className="text-sm font-medium text-slate-300 print:text-slate-700 mt-1 max-w-xl">
                      {dossier.headline}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 shrink-0 print:border-l print:border-slate-300 print:pl-4">
                    <div className="bg-white/10 print:bg-white rounded-xl p-3 border border-white/10 print:border-slate-200">
                      <div className="text-[10px] text-slate-300 print:text-slate-500 uppercase font-bold tracking-wider">Experience</div>
                      <div className="text-sm font-bold text-white print:text-slate-900 mt-0.5">
                        {dossier.experienceYears ? `${dossier.experienceYears} Years` : '3+ Years'}
                      </div>
                    </div>
                    <div className="bg-white/10 print:bg-white rounded-xl p-3 border border-white/10 print:border-slate-200">
                      <div className="text-[10px] text-slate-300 print:text-slate-500 uppercase font-bold tracking-wider">Location</div>
                      <div className="text-sm font-bold text-white print:text-slate-900 mt-0.5 truncate max-w-[120px]">
                        {dossier.city || 'Metro Area'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Target Fit Roles */}
                {dossier.idealFitRoles && dossier.idealFitRoles.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-white/10 print:border-slate-200 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-slate-400 print:text-slate-600 mr-1">Target Roles:</span>
                    {dossier.idealFitRoles.map((role, idx) => (
                      <span key={idx} className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/20 text-blue-300 border border-blue-400/30 print:bg-blue-50 print:text-blue-700 print:border-blue-200">
                        {role}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Executive Summary Card */}
              <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-5 relative">
                <div className="flex items-center gap-2 text-blue-900 font-bold text-xs uppercase tracking-wider mb-2">
                  <Sparkles className="w-4 h-4 text-blue-600" />
                  <span>Executive Placement Brief</span>
                </div>
                <p className="text-sm text-slate-800 leading-relaxed font-medium">
                  "{dossier.executiveSummary}"
                </p>
              </div>

              {/* Two Column Layout: Core Competencies & Domain */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                
                {/* Core Competencies */}
                <div className="border border-slate-200 rounded-2xl p-5 bg-white shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                    <Award className="w-4 h-4 text-amber-500" />
                    <span>Top Capabilities</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {dossier.coreCompetencies.map((comp, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 text-slate-800 border border-slate-200">
                        {comp}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Domain & Industry Exposure */}
                <div className="border border-slate-200 rounded-2xl p-5 bg-white shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                    <Layers className="w-4 h-4 text-indigo-500" />
                    <span>Domain & Industry Exposure</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(dossier.domainExperience || ['Software Engineering', 'Product Development']).map((dom, idx) => (
                      <span key={idx} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {dom}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Key Deliverables & Verified Impact */}
              <div className="border border-slate-200 rounded-2xl p-5 bg-white shadow-xs">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                  <Briefcase className="w-4 h-4 text-emerald-600" />
                  <span>Demonstrated Technical Accomplishments & Projects</span>
                </div>
                <div className="space-y-2.5">
                  {dossier.keyAccomplishments.map((acc, idx) => (
                    <div key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
                      <div className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5 font-black text-[10px]">
                        ✓
                      </div>
                      <span className="font-medium">{acc}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Categorized Skills Breakdown */}
              <div className="border border-slate-200 rounded-2xl p-5 bg-white shadow-xs">
                <div className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                  Technical Stack Breakdown
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Core Tech & DBs</div>
                    <div className="flex flex-wrap gap-1">
                      {(dossier.categorizedSkills.core || []).map((s, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-white text-slate-800 font-semibold border border-slate-200 text-[11px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Frameworks & Cloud</div>
                    <div className="flex flex-wrap gap-1">
                      {(dossier.categorizedSkills.frameworksAndTools || []).map((s, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-white text-slate-800 font-semibold border border-slate-200 text-[11px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-100">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Practices & Methodologies</div>
                    <div className="flex flex-wrap gap-1">
                      {(dossier.categorizedSkills.practices || []).map((s, idx) => (
                        <span key={idx} className="px-2 py-0.5 rounded bg-white text-slate-800 font-semibold border border-slate-200 text-[11px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Education & Qualifications */}
              {dossier.education && dossier.education.length > 0 && (
                <div className="border border-slate-200 rounded-2xl p-5 bg-white shadow-xs">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider mb-3">
                    <GraduationCap className="w-4 h-4 text-purple-600" />
                    <span>Education & Academic Credentials</span>
                  </div>
                  <div className="space-y-2">
                    {dossier.education.map((edu, idx) => (
                      <div key={idx} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                        <div>
                          <span className="font-bold text-slate-900">{edu.degree || 'Degree Qualification'}</span>
                          {edu.institution && (
                            <span className="text-slate-500 ml-1.5">at {edu.institution}</span>
                          )}
                        </div>
                        {edu.year && (
                          <span className="text-slate-400 font-medium">{edu.year}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Confidentiality Notice / Placement Shield Footer */}
              <div className="p-4 rounded-xl bg-slate-100 border border-slate-200 text-[11px] text-slate-500 leading-relaxed text-center">
                <span className="font-bold text-slate-700">Confidentiality Guarantee: </span>
                {dossier.agencyBranding.confidentialityNotice}
              </div>

            </div>
          ) : null}

        </div>

        {/* Action Bar (Footer) - Screen Only */}
        <div className="p-4 sm:p-5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              disabled={loading || !dossier}
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print / Save as PDF</span>
            </button>

            <button
              onClick={handleCopyPitch}
              disabled={loading || !dossier}
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-300" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Pitch Copied!' : 'Copy Client Pitch'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchDossier(anonymizationMode)}
              disabled={loading}
              className="p-2.5 rounded-xl text-slate-500 hover:bg-slate-200 transition-colors"
              title="Regenerate with AI"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}

