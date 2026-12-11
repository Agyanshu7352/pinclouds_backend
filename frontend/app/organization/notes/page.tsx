'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  FileText,
  Search,
  Filter,
  Plus,
  Trash2,
  Edit3,
  Copy,
  Check,
  ExternalLink,
  Clock,
  User,
  Building,
  Tag,
  XCircle,
  AlertCircle,
  RefreshCw,
  Briefcase,
  MapPin,
  Lock,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { RecruiterNote, CVRecord, OrganizationMember } from '@/lib/types/cv';

const POPULAR_TAGS = [
  'Screening',
  'Shortlisted',
  'Technical',
  'Follow-up',
  'Offered',
  'Rejected',
  'Salary Discussion',
  'HR Specialist'
];

export default function OrganizationNotesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [notes, setNotes] = useState<RecruiterNote[]>([]);
  const [candidates, setCandidates] = useState<CVRecord[]>([]);
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [authorFilter, setAuthorFilter] = useState<'ALL' | 'ME' | 'EMPLOYEES' | string>('ALL');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  // Copy feedback state
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals state
  const [isNewModalOpen, setIsNewModalOpen] = useState(searchParams.get('action') === 'new');
  const [editingNote, setEditingNote] = useState<RecruiterNote | null>(null);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);

  // Form states for New Note
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [newNoteText, setNewNoteText] = useState('');
  const [newNoteTags, setNewNoteTags] = useState<string[]>(['Screening']);
  const [formSaving, setFormSaving] = useState(false);

  // Form states for Edit Note
  const [editText, setEditText] = useState('');
  const [editTags, setEditTags] = useState<string[]>([]);
  const [editSaving, setEditSaving] = useState(false);

  const isOrgAdmin =
    user?.role === 'company_admin' ||
    user?.memberships?.some((m) => m.role === 'ORG_ADMIN');

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [notesRes, candidatesRes] = await Promise.all([
        fetch('/api/organization/notes'),
        fetch('/api/recruiter/cvs/search?limit=100'),
      ]);

      if (notesRes.ok) {
        const nData = await notesRes.json();
        setNotes(nData.notes || []);
      }

      if (candidatesRes.ok) {
        const cData = await candidatesRes.json();
        setCandidates(cData.cvs || []);
      }

      if (isOrgAdmin) {
        try {
          const membersRes = await fetch('/api/organization/members');
          if (membersRes.ok) {
            const mData = await membersRes.json();
            setMembers(mData.members || []);
          }
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load organization notes');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Filter notes
  const filteredNotes = notes.filter((n) => {
    const isByMe = n.author_user_id === user?.id || n.author_role === 'ORG_ADMIN';

    // Author filter
    if (authorFilter === 'ME' && !isByMe) return false;
    if (authorFilter === 'EMPLOYEES' && isByMe) return false;
    if (authorFilter !== 'ALL' && authorFilter !== 'ME' && authorFilter !== 'EMPLOYEES') {
      if (n.author_user_id !== authorFilter && !n.author_name?.includes(authorFilter)) {
        return false;
      }
    }

    // Tag filter
    if (selectedTag !== 'ALL') {
      if (!n.tags || !n.tags.includes(selectedTag)) return false;
    }

    // Search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchText = n.note_text.toLowerCase().includes(q);
      const matchCandidate = n.candidate_name?.toLowerCase().includes(q);
      const matchAuthor = n.author_name?.toLowerCase().includes(q);
      const matchTag = n.tags?.some((t) => t.toLowerCase().includes(q));
      if (!matchText && !matchCandidate && !matchAuthor && !matchTag) return false;
    }

    return true;
  });

  const handleCopyNote = (noteId: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(noteId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCandidateId || !newNoteText.trim()) return;

    setFormSaving(true);
    try {
      const res = await fetch('/api/organization/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cv_id: selectedCandidateId,
          note_text: newNoteText.trim(),
          tags: newNoteTags,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save note');
      }

      setNotes([data.note, ...notes]);
      setIsNewModalOpen(false);
      setSelectedCandidateId('');
      setNewNoteText('');
      setNewNoteTags(['Screening']);
    } catch (err: any) {
      alert(err.message || 'Error creating note');
    } finally {
      setFormSaving(false);
    }
  };

  const handleOpenEdit = (note: RecruiterNote) => {
    setEditingNote(note);
    setEditText(note.note_text);
    setEditTags(note.tags || []);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingNote || !editText.trim()) return;

    setEditSaving(true);
    try {
      const res = await fetch(`/api/organization/notes/${editingNote.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          note_text: editText.trim(),
          tags: editTags,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update note');
      }

      setNotes(notes.map((n) => (n.id === editingNote.id ? data.note : n)));
      setEditingNote(null);
    } catch (err: any) {
      alert(err.message || 'Error updating note');
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    try {
      const res = await fetch(`/api/organization/notes/${noteId}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setNotes(notes.filter((n) => n.id !== noteId));
        setDeletingNoteId(null);
      } else {
        alert('Failed to delete note');
      }
    } catch (err) {
      alert('Network error deleting note');
    }
  };

  const toggleTagInList = (list: string[], tag: string, setter: (tags: string[]) => void) => {
    if (list.includes(tag)) {
      setter(list.filter((t) => t !== tag));
    } else {
      setter([...list, tag]);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header and Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            Private Notes Management Suite
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            View, audit, edit, or delete confidential evaluation notes written by employees or yourself.
          </p>
        </div>

        <button
          onClick={() => setIsNewModalOpen(true)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm shadow-indigo-200 transition-colors self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>Write Private Note</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-4">
        
        {/* Top search & author segment */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          
          {/* Keyword Search */}
          <div className="md:col-span-2 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search across notes text, candidate names, recruiter tags..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          {/* Author Selector */}
          <div className="relative">
            <select
              value={authorFilter}
              onChange={(e) => setAuthorFilter(e.target.value)}
              className="w-full py-2.5 px-3 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              <option value="ALL">👥 All Authors (Team & Me)</option>
              <option value="ME">👤 Written by Me (Organizer)</option>
              <option value="EMPLOYEES">👔 Written by Employees</option>
              {members.map((m) => (
                <option key={m.id} value={m.display_name}>
                  {m.display_name} ({m.employee_id})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tag Filter Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <span className="text-xs text-slate-400 font-bold mr-1 flex items-center gap-1">
            <Tag className="w-3 h-3" /> Tag:
          </span>
          <button
            onClick={() => setSelectedTag('ALL')}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
              selectedTag === 'ALL'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Tags
          </button>
          {POPULAR_TAGS.map((tag) => (
            <button
              key={tag}
              onClick={() => setSelectedTag(tag === selectedTag ? 'ALL' : tag)}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                selectedTag === tag
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tag}
            </button>
          ))}
          {(searchQuery || authorFilter !== 'ALL' || selectedTag !== 'ALL') && (
            <button
              onClick={() => {
                setSearchQuery('');
                setAuthorFilter('ALL');
                setSelectedTag('ALL');
              }}
              className="text-xs text-red-600 hover:underline ml-auto font-bold"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Results Header */}
      <div className="flex items-center justify-between px-1 text-xs">
        <span className="font-bold text-slate-600">
          Showing <strong className="text-slate-900">{filteredNotes.length}</strong> of {notes.length} company notes
        </span>
        <button
          onClick={loadData}
          className="inline-flex items-center gap-1 text-slate-500 hover:text-indigo-600 font-semibold"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          Refresh Notes
        </button>
      </div>

      {/* Notes List Cards */}
      {loading ? (
        <div className="py-24 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200 p-8">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
          Loading company private notes...
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <FileText className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No notes found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {notes.length === 0
              ? 'No private notes have been written yet. Click below to write your first evaluation note.'
              : 'No notes match the current filters. Try resetting the tag or author search.'}
          </p>
          <button
            onClick={() => setIsNewModalOpen(true)}
            className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Write Note
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredNotes.map((note) => {
            const isByMe = note.author_user_id === user?.id || note.author_role === 'ORG_ADMIN';

            return (
              <div
                key={note.id}
                className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:border-indigo-300 transition-all space-y-3"
              >
                {/* Note Header: Candidate Info & Author */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`/recruiter/cvs/${note.cv_id}`}
                        className="font-extrabold text-slate-900 text-base hover:text-indigo-600 inline-flex items-center gap-1.5"
                      >
                        <span>{note.candidate_name || 'Candidate Profile'}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      </Link>
                      {note.candidate_role && (
                        <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-md">
                          {note.candidate_role}
                        </span>
                      )}
                    </div>
                    {note.candidate_company && (
                      <p className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                        <span className="flex items-center gap-1">
                          <Briefcase className="w-3 h-3 text-slate-400" />
                          {note.candidate_company}
                        </span>
                        {note.candidate_city && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" />
                            {note.candidate_city}
                          </span>
                        )}
                      </p>
                    )}
                  </div>

                  {/* Author Pill & Timestamp */}
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-bold border flex items-center gap-1.5 ${
                        isByMe
                          ? 'bg-purple-50 text-purple-700 border-purple-200'
                          : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                      }`}
                    >
                      <User className="w-3 h-3" />
                      {isByMe ? 'You (Organizer)' : note.author_name || 'Employee Recruiter'}
                    </span>
                    <span className="text-xs text-slate-400 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {new Date(note.created_at).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </span>
                  </div>
                </div>

                {/* Note Body Text */}
                <div className="p-4 rounded-xl bg-slate-50/70 border border-slate-100 text-slate-800 text-xs sm:text-sm font-normal leading-relaxed whitespace-pre-wrap font-sans">
                  {note.note_text}
                </div>

                {/* Footer: Tags & Management Controls */}
                <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-xs">
                  {/* Tags */}
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {note.tags && note.tags.length > 0 ? (
                      note.tags.map((t, idx) => (
                        <span
                          key={idx}
                          className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200"
                        >
                          #{t}
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 text-xs italic">No tags</span>
                    )}
                  </div>

                  {/* Actions: Copy, Edit, Delete */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleCopyNote(note.id, note.note_text)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 font-semibold text-xs transition-colors"
                      title="Copy note text"
                    >
                      {copiedId === note.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>

                    <button
                      onClick={() => handleOpenEdit(note)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs transition-colors"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Edit</span>
                    </button>

                    <button
                      onClick={() => setDeletingNoteId(note.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-red-50 text-red-600 font-semibold text-xs transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                      <span>Delete</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODAL: Write New Note */}
      {isNewModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setIsNewModalOpen(false)}
              className="absolute top-5 right-5 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Write Private Candidate Note
                </h3>
                <p className="text-xs text-slate-500">
                  Confidential note visible only to your organization members.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateNote} className="space-y-4">
              {/* Candidate Picker */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Select Candidate <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={selectedCandidateId}
                  onChange={(e) => setSelectedCandidateId(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                >
                  <option value="">-- Choose Candidate --</option>
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name} ({c.designation_normalized || c.designation_original || 'Role N/A'}) {c.current_company ? `• ${c.current_company}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tag Selector */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Evaluation Tags
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_TAGS.map((t) => {
                    const isSelected = newNoteTags.includes(t);
                    return (
                      <button
                        type="button"
                        key={t}
                        onClick={() => toggleTagInList(newNoteTags, t, setNewNoteTags)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                          isSelected
                            ? 'bg-indigo-600 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {isSelected && '✓ '}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Note Content */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Private Note Feedback & Remarks <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder="Record impressions on interview, compensation expectations, screening observations, notice period..."
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsNewModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formSaving || !selectedCandidateId || !newNoteText.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {formSaving ? 'Saving...' : 'Save Private Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Edit Note */}
      {editingNote && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setEditingNote(null)}
              className="absolute top-5 right-5 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Edit Note for {editingNote.candidate_name || 'Candidate'}
                </h3>
                <p className="text-xs text-slate-500">
                  Originally written by {editingNote.author_name || 'Team member'}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Tags */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Update Tags
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_TAGS.map((t) => {
                    const isSelected = editTags.includes(t);
                    return (
                      <button
                        type="button"
                        key={t}
                        onClick={() => toggleTagInList(editTags, t, setEditTags)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
                          isSelected
                            ? 'bg-blue-600 text-white shadow-2xs'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {isSelected && '✓ '}
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Note Content */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Note Content <span className="text-red-500">*</span>
                </label>
                <textarea
                  required
                  rows={5}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  className="w-full p-3 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingNote(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving || !editText.trim()}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {editSaving ? 'Updating...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE DIALOG */}
      {deletingNoteId && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl max-w-sm w-full text-center space-y-4 animate-in fade-in zoom-in-95 duration-100">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="font-extrabold text-slate-900 text-base">Delete Private Note?</h4>
              <p className="text-xs text-slate-500 mt-1">
                Are you sure you want to permanently delete this internal note? This action cannot be undone.
              </p>
            </div>
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                onClick={() => setDeletingNoteId(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteNote(deletingNoteId)}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs"
              >
                Yes, Delete Note
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

