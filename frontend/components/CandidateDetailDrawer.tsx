'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  X, 
  Briefcase, 
  GraduationCap, 
  ExternalLink, 
  Send, 
  Star, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft,
  ShieldCheck,
  MessageSquare,
  Mail,
  Phone,
  Pencil
} from 'lucide-react';
import { CVRecord, RecruiterNote } from '@/lib/types/cv';
import { formatDate } from '@/lib/utils';
import { ShareCVRequestModal } from './ShareCVRequestModal';
import { ClientDossierModal } from './recruiter/ClientDossierModal';
import { OutreachModal } from './recruiter/OutreachModal';


interface CandidateDetailDrawerProps {
  candidate: CVRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  hasNext?: boolean;
  hasPrev?: boolean;
  mode?: 'recruiter' | 'admin';
  onCandidateUpdated?: () => void;
}

interface DrawerNoteView {
  id: string;
  text: string;
  tag: string;
  author: string;
  time: string;
}

export function CandidateDetailDrawer({
  candidate,
  isOpen,
  onClose,
  onNext,
  onPrev,
  hasNext,
  hasPrev,
  mode = 'recruiter',
  onCandidateUpdated,
}: CandidateDetailDrawerProps) {
  const [hydratedCandidate, setHydratedCandidate] = useState<CVRecord | null>(null);
  const [quickNote, setQuickNote] = useState('');
  const [noteTag, setNoteTag] = useState('Screening');
  const [notes, setNotes] = useState<DrawerNoteView[]>([]);
  const [loadingNotes, setLoadingNotes] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [noteSavedToast, setNoteSavedToast] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showDossierModal, setShowDossierModal] = useState(false);
  const [showOutreachModal, setShowOutreachModal] = useState(false);

  const displayCandidate =
    hydratedCandidate && candidate && hydratedCandidate.id === candidate.id
      ? hydratedCandidate
      : candidate;

  // Close on Escape / navigate with Arrow keys
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && hasNext && onNext) onNext();
      if (e.key === 'ArrowLeft' && hasPrev && onPrev) onPrev();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose, onNext, onPrev, hasNext, hasPrev]);

  // Hydrate full candidate details and real persisted notes from Supabase
  useEffect(() => {
    if (!isOpen || !candidate?.id) {
      setHydratedCandidate(null);
      setNotes([]);
      setNoteError(null);
      return;
    }

    const controller = new AbortController();
    const detailEndpoint =
      mode === 'admin'
        ? `/api/admin/cvs/${candidate.id}`
        : `/api/recruiter/cvs/${candidate.id}`;

    setLoadingNotes(true);
    setNoteError(null);

    Promise.all([
      fetch(detailEndpoint, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch(`/api/recruiter/cvs/${candidate.id}/notes`, { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([detailData, notesData]) => {
        if (controller.signal.aborted) return;
        if (detailData?.cv) {
          setHydratedCandidate(detailData.cv);
        }
        if (Array.isArray(notesData?.notes)) {
          setNotes(
            (notesData.notes as RecruiterNote[]).map((n) => ({
              id: n.id,
              text: n.note_text,
              tag: n.tags?.[0] || 'Note',
              author: n.author_name || 'Team Member',
              time: formatDate(n.created_at),
            }))
          );
        } else {
          setNotes([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingNotes(false);
      });

    return () => controller.abort();
  }, [isOpen, candidate?.id, mode]);

  if (!isOpen || !displayCandidate) return null;

  const handleAddQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickNote.trim()) return;

    const noteContent = quickNote.trim();
    const optimisticId = 'optimistic-' + Date.now();
    const newNoteObj: DrawerNoteView = {
      id: optimisticId,
      text: noteContent,
      tag: noteTag,
      author: mode === 'admin' ? 'You (Admin)' : 'You (Recruiter)',
      time: 'Just now',
    };

    setNotes((prev) => [newNoteObj, ...prev]);
    setQuickNote('');
    setIsSavingNote(true);
    setNoteError(null);

    try {
      const res = await fetch(`/api/recruiter/cvs/${displayCandidate.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note_text: noteContent,
          tags: [noteTag],
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.note) {
        throw new Error(data?.error || 'Failed to save note');
      }
      const saved = data.note as RecruiterNote;
      setNotes((prev) =>
        prev.map((n) =>
          n.id === optimisticId
            ? {
                id: saved.id,
                text: saved.note_text,
                tag: saved.tags?.[0] || noteTag,
                author: saved.author_name || newNoteObj.author,
                time: formatDate(saved.created_at),
              }
            : n
        )
      );
      setNoteSavedToast(true);
      setTimeout(() => setNoteSavedToast(false), 2500);
    } catch (err: any) {
      setNotes((prev) => prev.filter((n) => n.id !== optimisticId));
      setQuickNote(noteContent);
      setNoteError(err?.message || 'Unable to save note');
    } finally {
      setIsSavingNote(false);
    }
  };

  const hasValidEmail =
    displayCandidate.email && displayCandidate.email.toLowerCase() !== 'hidden';
  const hasValidPhone =
    displayCandidate.phone && displayCandidate.phone.toLowerCase() !== 'hidden';

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      {/* Dimmed backdrop */}
      <div 
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity animate-fade-in"
        onClick={onClose}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-2xl bg-white shadow-2xl flex flex-col border-l border-slate-200">
          
          {/* Header */}
          <div className="p-6 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                displayCandidate.has_cv !== false 
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                  : 'bg-amber-50 text-amber-700 border border-amber-200'
              }`}>
                {displayCandidate.has_cv !== false ? 'CV Document Available' : 'Portal Profile (No CV)'}
              </span>
              {displayCandidate.has_cv === false && (
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition-colors"
                >
                  <Send className="w-3 h-3" />
                  <span>Request CV</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowDossierModal(true)}
                className="px-2.5 py-1 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold inline-flex items-center gap-1 border border-blue-200 transition-colors shadow-2xs"
                title="Generate 1-Click Client Presentation Dossier"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
                <span>Client Dossier</span>
              </button>
              <button
                type="button"
                onClick={() => setShowOutreachModal(true)}
                className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold inline-flex items-center gap-1 border border-emerald-200 transition-colors shadow-2xs"
                title="1-Click Personalized WhatsApp & Email Outreach"
              >
                <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
                <span>AI Outreach</span>
              </button>
              <span className="text-xs text-slate-400">ID: {displayCandidate.id.slice(0, 8)}</span>
            </div>


            <div className="flex items-center gap-1">
              {hasPrev && (
                <button
                  onClick={onPrev}
                  title="Previous candidate (Left arrow)"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {hasNext && (
                <button
                  onClick={onNext}
                  title="Next candidate (Right arrow)"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200 transition-colors"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
              <button
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors ml-2"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Drawer Body - Scrollable */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            
            {/* Candidate Title & Key Stats */}
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                {displayCandidate.full_name || 'Candidate Profile'}
              </h2>
              <div className="text-sm font-semibold text-blue-600 mt-1">
                {displayCandidate.designation_normalized || displayCandidate.designation_original || 'Software Engineer'}
              </div>

              <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <div className="text-[11px] text-slate-400 font-medium">Experience</div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5">
                    {displayCandidate.experience_years ? `${displayCandidate.experience_years} Years` : 'Not Specified'}
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <div className="text-[11px] text-slate-400 font-medium">Current Location</div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5 truncate">
                    {displayCandidate.city ? `${displayCandidate.city}, ${displayCandidate.country || 'India'}` : 'India'}
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 col-span-2 sm:col-span-1">
                  <div className="text-[11px] text-slate-400 font-medium">Current Company</div>
                  <div className="text-sm font-bold text-slate-800 mt-0.5 truncate">
                    {displayCandidate.current_company || 'Confidential'}
                  </div>
                </div>

                {(displayCandidate.salary || mode === 'admin') && (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div className="text-[11px] text-slate-400 font-medium">Salary (CTC)</div>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 truncate">
                      {displayCandidate.salary || 'N/A'}
                    </div>
                  </div>
                )}

                {(displayCandidate.notice_period || mode === 'admin') && (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div className="text-[11px] text-slate-400 font-medium">Notice Period</div>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 truncate">
                      {displayCandidate.notice_period || 'N/A'}
                    </div>
                  </div>
                )}

                {displayCandidate.original_file_name && (
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div className="text-[11px] text-slate-400 font-medium">Source File</div>
                    <div className="text-sm font-bold text-slate-800 mt-0.5 truncate" title={displayCandidate.original_file_name}>
                      {displayCandidate.original_file_name}
                    </div>
                  </div>
                )}
              </div>

              {(hasValidEmail || hasValidPhone || displayCandidate.profile_url) && (
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  {hasValidEmail && (
                    <a
                      href={`mailto:${displayCandidate.email}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-500" />
                      <span>{displayCandidate.email}</span>
                    </a>
                  )}
                  {hasValidPhone && (
                    <a
                      href={`tel:${displayCandidate.phone}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-medium"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-500" />
                      <span>{displayCandidate.phone}</span>
                    </a>
                  )}
                  {displayCandidate.profile_url && (
                    <a
                      href={displayCandidate.profile_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold border border-blue-100 max-w-full"
                    >
                      <Briefcase className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate max-w-[240px]">{displayCandidate.profile_url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  )}
                </div>
              )}
            </div>

            {/* Skills Badges */}
            <div className="space-y-2">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                Technical & Functional Skills ({displayCandidate.skills.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {displayCandidate.skills.map((skill, idx) => (
                  <span
                    key={idx}
                    className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium border border-blue-100"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {/* Education History */}
            {displayCandidate.education && displayCandidate.education.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <GraduationCap className="w-4 h-4 text-slate-400" /> Education
                </h3>
                <div className="space-y-2">
                  {displayCandidate.education.map((edu, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                      <div className="font-bold text-slate-900">{edu.degree || 'Degree'} {edu.field ? `in ${edu.field}` : ''}</div>
                      <div className="text-slate-500 mt-0.5">{edu.institution || 'University'} • {edu.year || 'Passing Year N/A'}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Private Recruiter Notes Section */}
            <div className="space-y-3 pt-4 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" /> Private Team Notes
                </h3>
                {noteSavedToast && (
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1 animate-fade-in">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Note Saved!
                  </span>
                )}
              </div>

              {/* Add Quick Note Form */}
              <form onSubmit={handleAddQuickNote} className="space-y-2">
                <textarea
                  rows={2}
                  placeholder="Add private evaluation notes (e.g. Cleared round 1, expected CTC 14 LPA)..."
                  value={quickNote}
                  onChange={(e) => setQuickNote(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {noteError && (
                  <p className="text-[11px] text-red-600 font-medium">{noteError}</p>
                )}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    {['Screening', 'Interview', 'Offer', 'Feedback'].map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setNoteTag(t)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors ${
                          noteTag === t 
                            ? 'bg-slate-900 text-white' 
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  <button
                    type="submit"
                    disabled={!quickNote.trim() || isSavingNote}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                  >
                    <Send className="w-3 h-3" /> Save Note
                  </button>
                </div>
              </form>

              {/* Notes Stream */}
              <div className="space-y-2 pt-2">
                {loadingNotes && notes.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-400">
                    Loading evaluation notes...
                  </div>
                ) : notes.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-400">
                    No team evaluation notes logged yet.
                  </div>
                ) : (
                  notes.map(n => (
                    <div key={n.id} className="p-3 rounded-xl bg-amber-50/50 border border-amber-200/60 text-xs space-y-1">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span className="font-semibold text-slate-700">{n.author}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-medium">{n.tag}</span>
                      </div>
                      <p className="text-slate-800 font-medium leading-relaxed">{n.text}</p>
                      <div className="text-[10px] text-slate-400">{n.time}</div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>

          {/* Drawer Footer Actions */}
          <div className="p-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3 flex-wrap">
              <Link
                href={`/recruiter/cvs/${displayCandidate.id}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-800"
              >
                Open Full CV Page <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              {mode === 'admin' && (
                <Link
                  href={`/admin/cvs/${displayCandidate.id}`}
                  className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 px-2.5 py-1 rounded-lg"
                >
                  <Pencil className="w-3 h-3" />
                  <span>Edit Record</span>
                </Link>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowOutreachModal(true)}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                title="Generate 1-Click WhatsApp & Email Outreach"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>AI Reach Out</span>
              </button>
              {displayCandidate.has_cv === false && (
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Upload Link</span>
                </button>
              )}
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Close (Esc)
              </button>
            </div>
          </div>

        </div>
      </div>

      {/* Share CV Request Modal */}
      <ShareCVRequestModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        candidate={displayCandidate}
        onCvRequested={onCandidateUpdated}
      />

      {/* Confidential Client Dossier Modal */}
      <ClientDossierModal
        isOpen={showDossierModal}
        onClose={() => setShowDossierModal(false)}
        candidate={displayCandidate}
      />

      {/* 1-Click Personalized WhatsApp & Email Outreach Modal */}
      <OutreachModal
        isOpen={showOutreachModal}
        onClose={() => setShowOutreachModal(false)}
        candidate={displayCandidate}
      />

    </div>
  );
}


