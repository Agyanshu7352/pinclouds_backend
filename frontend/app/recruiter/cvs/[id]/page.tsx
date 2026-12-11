'use client';
import { use } from 'react';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Download, 
  FileText, 
  MapPin, 
  Briefcase, 
  Clock, 
  Tag, 
  Plus, 
  Trash2, 
  ShieldAlert, 
  CheckCircle2,
  Lock,
  Building2,
  Calendar,
  Send,
  Share2,
  ShieldCheck,
  MessageSquare,
  Sparkles
} from 'lucide-react';
import { toast } from 'sonner';
import { CVRecord, RecruiterNote } from '@/lib/types/cv';
import { formatDate } from '@/lib/utils';
import { ShareCVRequestModal } from '@/components/ShareCVRequestModal';
import { ClientDossierModal } from '@/components/recruiter/ClientDossierModal';
import { OutreachModal } from '@/components/recruiter/OutreachModal';

export default function RecruiterCVDetailPage({ params: pending }: { params: Promise<{ id: string }> }) {
  const params = use(pending);
  const [cv, setCv] = useState<CVRecord | null>(null);
  const [notes, setNotes] = useState<RecruiterNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showDossierModal, setShowDossierModal] = useState(false);
  const [showOutreachModal, setShowOutreachModal] = useState(false);

  // New note form state
  const [noteText, setNoteText] = useState('');
  const [noteTag, setNoteTag] = useState('Screening');
  const [addingNote, setAddingNote] = useState(false);

  const fetchCVAndNotes = (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    Promise.all([
      fetch(`/api/recruiter/cvs/${params.id}`).then(r => r.json()),
      fetch(`/api/recruiter/cvs/${params.id}/notes`).then(r => r.json())
    ])
      .then(([cvData, notesData]) => {
        if (cvData.cv) setCv(cvData.cv);
        if (notesData.notes) setNotes(notesData.notes);
      })
      .finally(() => {
        if (!silent) setLoading(false);
      });
  };

  useEffect(() => {
    fetchCVAndNotes();
  }, [params.id]);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await fetch(`/api/recruiter/cvs/${params.id}/download-url`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.downloadUrl) {
        throw new Error(data.error || 'Failed to get signed download URL');
      }
      window.location.href = data.downloadUrl;
    } catch (err: any) {
      toast.error(err.message || 'Error requesting controlled download URL');
    } finally {
      setDownloading(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim()) return;

    setAddingNote(true);
    try {
      const res = await fetch(`/api/recruiter/cvs/${params.id}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note_text: noteText.trim(),
          tags: [noteTag]
        })
      });
      const data = await res.json();
      if (data.note) {
        setNotes([data.note, ...notes]);
        setNoteText('');
      }
    } catch (err) {
      alert('Failed to add note');
    } finally {
      setAddingNote(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!confirm('Are you sure you want to delete this private note?')) return;
    try {
      await fetch(`/api/recruiter/notes/${noteId}`, { method: 'DELETE' });
      setNotes(notes.filter(n => n.id !== noteId));
    } catch (err) {
      alert('Failed to delete note');
    }
  };

  if (loading) {
    return <div className="py-20 text-center text-xs text-slate-400">Loading candidate profile...</div>;
  }

  if (!cv) {
    return <div className="py-20 text-center text-xs text-red-500">Candidate profile not found or deleted.</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Top back navigation and primary actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1">
        <Link
          href="/recruiter/search"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Candidate Search
        </Link>
        <div className="flex items-center gap-2 flex-wrap">
          {/* 1-Click Client Dossier Button */}
          <button
            type="button"
            onClick={() => setShowDossierModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs border border-blue-200 transition-colors shadow-2xs"
            title="Generate 1-Click Client Presentation Dossier"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
            <span>Client Dossier</span>
          </button>

          {/* AI Reach Out Button */}
          <button
            type="button"
            onClick={() => setShowOutreachModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs shadow-sm shadow-emerald-200 transition-all hover:shadow-md"
            title="1-Click Personalized WhatsApp, Email & LinkedIn Outreach"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>AI Reach Out</span>
          </button>

          {cv.has_cv === false ? (
            <div className="flex items-center gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 font-semibold text-xs">
                No CV File
              </span>
              <button
                onClick={() => setShowShareModal(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white font-bold text-xs shadow-sm shadow-indigo-200 transition-all hover:shadow-md"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send / Request CV</span>
              </button>
            </div>
          ) : (
            <button
              onClick={handleDownload}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-sm transition-all disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              {downloading ? 'Preparing Secure Link...' : 'Controlled Download'}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Candidate Overview & Skills */}
        <div className="space-y-6 md:col-span-2">
          
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-5 border-b border-slate-100">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">{cv.full_name || 'Candidate Profile'}</h2>
                <div className="text-sm font-semibold text-blue-600 mt-0.5">
                  {cv.designation_normalized || cv.designation_original || 'Software Engineer'}
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
                  {cv.experience_years ? `${cv.experience_years} Years Experience` : 'Experience Unspecified'}
                </span>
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
                  <span>AI Reach Out</span>
                </button>
              </div>
            </div>

            {cv.has_cv === false && (
              <div className="mt-4 p-4 rounded-2xl bg-gradient-to-r from-amber-50/90 via-emerald-50/40 to-blue-50/50 border border-amber-200/90 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div className="space-y-1">
                  <div className="font-bold text-amber-950 flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-amber-600" />
                    <span>Candidate Resume Document Not Attached</span>
                  </div>
                  <p className="text-slate-600 text-[11px] leading-relaxed">
                    Contact details are available for this profile {cv.phone ? `(${cv.phone})` : ''} {cv.email ? `(${cv.email})` : ''}. 
                    Send a personalized upload link via WhatsApp, Telegram, LinkedIn, or Instagram so they can submit their resume.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-2 whitespace-nowrap shadow-xs shadow-emerald-200 transition-colors flex-shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Request CV Link</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 text-xs sm:text-sm text-slate-600">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-slate-400" />
                <span>Location: <strong className="text-slate-900">{cv.city ? `${cv.city}, ${cv.country}` : 'India'}</strong></span>
              </div>
              {cv.current_company && (
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-slate-400" />
                  <span>Current: <strong className="text-slate-900">{cv.current_company}</strong></span>
                </div>
              )}
              {cv.salary && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-bold">CTC:</span>
                  <span>Salary: <strong className="text-slate-900">{cv.salary}</strong></span>
                </div>
              )}
              {cv.notice_period && (
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-slate-400" />
                  <span>Notice Period: <strong className="text-slate-900">{cv.notice_period}</strong></span>
                </div>
              )}
              {cv.email && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-bold">@</span>
                  <span>Email: <strong className="text-slate-900">{cv.email}</strong></span>
                </div>
              )}
              {cv.phone && (
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-bold">📞</span>
                  <span>Contact: <strong className="text-slate-900">{cv.phone}</strong></span>
                </div>
              )}
            </div>

            {cv.profile_url && (
              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                <span className="text-slate-500 font-medium">Original Portal Profile:</span>
                <a
                  href={cv.profile_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-600 hover:text-blue-800 font-semibold underline truncate max-w-[280px]"
                >
                  {cv.profile_url}
                </a>
              </div>
            )}

            {/* Skills Badges */}
            <div className="pt-6">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5">
                Verified Technical Skills
              </div>
              <div className="flex flex-wrap gap-2">
                {cv.skills.map((skill, idx) => (
                  <span
                    key={idx}
                    className="px-3 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-100 text-xs font-medium"
                  >
                    {skill}
                  </span>
                ))}
              </div>
            </div>

            {/* Education History if present */}
            {cv.education && cv.education.length > 0 && (
              <div className="pt-6 border-t border-slate-100 mt-6">
                <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2.5">
                  Education
                </div>
                <div className="space-y-2">
                  {cv.education.map((edu, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700">
                      <strong>{edu.degree}</strong> {edu.field && `in ${edu.field}`}
                      {edu.institution && <div className="text-slate-500 mt-0.5">{edu.institution} {edu.year && `(${edu.year})`}</div>}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CV Text Snippet View */}
          {cv.extracted_text && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                Extracted CV Highlights
              </h3>
              <div className="p-4 rounded-xl bg-slate-50 font-mono text-xs text-slate-700 max-h-56 overflow-y-auto leading-relaxed border border-slate-100">
                {cv.extracted_text}
              </div>
            </div>
          )}

        </div>

        {/* Right Col: Recruiter Private Notes Panel */}
        <div className="space-y-6 md:col-span-1">
          
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">Private Notes</h3>
              </div>
              <span className="text-[11px] text-slate-400">Company Scoped</span>
            </div>

            {/* Note form */}
            <form onSubmit={handleAddNote} className="space-y-3">
              <textarea
                rows={3}
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Add private feedback, screening impressions, salary expectations..."
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <div className="flex items-center justify-between gap-2">
                <select
                  value={noteTag}
                  onChange={(e) => setNoteTag(e.target.value)}
                  className="rounded-lg border border-slate-200 p-1.5 text-xs text-slate-700 bg-slate-50"
                >
                  <option value="Screening">Screening</option>
                  <option value="Shortlisted">Shortlisted</option>
                  <option value="Technical">Technical</option>
                  <option value="Follow-up">Follow-up</option>
                </select>

                <button
                  type="submit"
                  disabled={addingNote || !noteText.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save Note
                </button>
              </div>
            </form>

            <div className="text-[10px] text-slate-400 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
              🛡️ <strong>Reminder:</strong> Notes are private to your recruiting company. Please ensure comments remain objective and job-related.
            </div>

            {/* Existing notes list */}
            <div className="space-y-3 pt-2">
              {notes.length === 0 ? (
                <div className="text-center py-6 text-xs text-slate-400">
                  No private notes attached to this candidate yet.
                </div>
              ) : (
                notes.map((note) => (
                  <div key={note.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-700 font-semibold text-[10px]">
                        {note.tags?.[0] || 'Note'}
                      </span>
                      <button
                        onClick={() => handleDeleteNote(note.id)}
                        className="text-slate-400 hover:text-red-600"
                        title="Delete note"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-slate-800 leading-relaxed">{note.note_text}</p>
                    <div className="text-[10px] text-slate-400 flex items-center justify-between pt-1">
                      <span>{note.author_name || 'Recruiter'}</span>
                      <span>{formatDate(note.created_at)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

          </div>

        </div>

      </div>

      {/* Share CV Request Modal */}
      <ShareCVRequestModal
        isOpen={showShareModal}
        onClose={() => setShowShareModal(false)}
        candidate={cv}
        onCvRequested={() => {
          setCv((prev) => (prev ? { ...prev, cv_status: 'CV_REQUESTED' } : prev));
        }}
      />

      {/* Confidential Client Dossier Modal */}
      <ClientDossierModal
        isOpen={showDossierModal}
        candidate={cv}
        onClose={() => setShowDossierModal(false)}
      />

      {/* 1-Click Personalized WhatsApp, Email & LinkedIn Outreach Modal */}
      <OutreachModal
        isOpen={showOutreachModal}
        candidate={cv}
        onClose={() => setShowOutreachModal(false)}
      />

    </div>
  );
}

