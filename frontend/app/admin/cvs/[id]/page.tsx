'use client';
import { use } from 'react';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { 
  ArrowLeft, 
  Save, 
  RotateCcw, 
  Trash2, 
  CheckCircle2, 
  AlertTriangle, 
  FileText, 
  ExternalLink,
  Info
} from 'lucide-react';
import { toast } from 'sonner';
import { CVRecord } from '@/lib/types/cv';
import { formatBytes, formatDate } from '@/lib/utils';

export default function AdminCVDetailPage({ params: pending }: { params: Promise<{ id: string }> }) {
  const params = use(pending);
  const router = useRouter();
  const [cv, setCv] = useState<CVRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form states for editable metadata
  const [fullName, setFullName] = useState('');
  const [designationOriginal, setDesignationOriginal] = useState('');
  const [designationNormalized, setDesignationNormalized] = useState('');
  const [city, setCity] = useState('');
  const [country, setCountry] = useState('India');
  const [experienceYears, setExperienceYears] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [currentCompany, setCurrentCompany] = useState('');
  const [processingStatus, setProcessingStatus] = useState('completed');

  const fetchCV = () => {
    setLoading(true);
    fetch(`/api/admin/cvs/${params.id}`)
      .then(res => res.json())
      .then(data => {
        if (data.cv) {
          const c = data.cv as CVRecord;
          setCv(c);
          setFullName(c.full_name || '');
          setDesignationOriginal(c.designation_original || '');
          setDesignationNormalized(c.designation_normalized || '');
          setCity(c.city || '');
          setCountry(c.country || 'India');
          setExperienceYears(c.experience_years ? String(c.experience_years) : '');
          setSkillsText(c.skills?.join(', ') || '');
          setCurrentCompany(c.current_company || '');
          setProcessingStatus(c.processing_status || 'completed');
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchCV();
  }, [params.id]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const skillsArray = skillsText
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

      const res = await fetch(`/api/admin/cvs/${params.id}/metadata`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          designation_original: designationOriginal,
          designation_normalized: designationNormalized,
          city: city,
          country: country,
          experience_years: experienceYears,
          skills: skillsArray,
          current_company: currentCompany,
          processing_status: processingStatus
        })
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update metadata');

      setMessage({ type: 'success', text: 'CV metadata updated successfully!' });
      fetchCV();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Error saving metadata' });
    } finally {
      setSaving(false);
    }
  };

  const handleRetry = async () => {
    if (!confirm('Re-run automated extraction and normalization for this CV?')) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/cvs/${params.id}/retry`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Retry failed');
      setMessage({ type: 'success', text: 'Processing retried successfully.' });
      fetchCV();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Retry failed' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!confirm('Are you sure you want to delete this CV record from the repository?')) return;
    try {
      const res = await fetch(`/api/admin/cvs/${params.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      router.push('/admin/cvs');
    } catch (err: any) {
      toast.error(err.message || 'Error deleting CV');
    }
  };

  const handleDownloadOriginal = async () => {
    if (!cv) return;
    try {
      const res = await fetch(`/api/recruiter/cvs/${cv.id}/download-url`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.downloadUrl) {
        throw new Error(data.error || 'Failed to generate R2 download URL');
      }
      window.location.href = data.downloadUrl;
    } catch (err: any) {
      toast.error(err.message || 'Error downloading original CV from R2');
    }
  };

  if (loading) {
    return (
      <div className="py-20 text-center text-xs text-slate-400">
        Loading CV record...
      </div>
    );
  }

  if (!cv) {
    return (
      <div className="py-20 text-center text-xs text-red-500">
        CV record not found.
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* Top action bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <Link
          href="/admin/cvs"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Back to CV Repository
        </Link>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRetry}
            disabled={saving}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Retry Processing
          </button>
          <button
            type="button"
            onClick={handleDelete}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" /> Delete
          </button>
        </div>
      </div>

      {message && (
        <div className={`p-4 rounded-xl text-xs sm:text-sm flex items-center gap-2 ${
          message.type === 'success' ? 'bg-emerald-50 border border-emerald-200 text-emerald-800' : 'bg-red-50 border border-red-200 text-red-800'
        }`}>
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
          <span>{message.text}</span>
        </div>
      )}

      {/* Grid: Document Info & Metadata Editor */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Left Column: File Details & Confidence Scores */}
        <div className="space-y-6 md:col-span-1">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Document Summary</h3>
            
            <div>
              <div className="text-xs text-slate-500">File Name</div>
              <div className="text-xs font-semibold text-slate-900 break-all">{cv.original_file_name}</div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div>
                <span className="text-slate-500">Size:</span>
                <div className="font-medium text-slate-800">{formatBytes(cv.file_size_bytes)}</div>
              </div>
              <div>
                <span className="text-slate-500">Uploaded:</span>
                <div className="font-medium text-slate-800">{formatDate(cv.created_at)}</div>
              </div>
            </div>

            <div>
              <span className="text-xs text-slate-500">Source:</span>
              <div className="text-xs font-medium text-slate-800 capitalize">{cv.source?.replace('_', ' ')}</div>
            </div>

            {cv.has_cv !== false && cv.file_storage_path ? (
              <div className="pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleDownloadOriginal}
                  className="inline-flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-800 font-semibold"
                >
                  <FileText className="w-3.5 h-3.5" /> Download Original File (R2)
                </button>
              </div>
            ) : (
              <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-400">
                No binary CV object attached
              </div>
            )}
          </div>

          {/* Confidence indicators */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
            <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Parser Confidence</h3>
            <div className="space-y-2">
              {cv.parser_confidence && Object.entries(cv.parser_confidence).map(([key, val]) => (
                <div key={key} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 capitalize">{key.replace('_', ' ')}</span>
                  <span className={`font-semibold px-2 py-0.5 rounded ${
                    val >= 0.9 ? 'bg-emerald-50 text-emerald-700' : val >= 0.75 ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                  }`}>
                    {Math.round(val * 100)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Editable Metadata Form */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm md:col-span-2">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">Inspect & Correct Metadata</h2>
              <p className="text-xs text-slate-500">Correct any misread fields to keep recruiter searches accurate.</p>
            </div>
            <span className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
              processingStatus === 'completed'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}>
              Status: {processingStatus.replace('_', ' ')}
            </span>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Current Company</label>
                <input
                  type="text"
                  value={currentCompany}
                  onChange={(e) => setCurrentCompany(e.target.value)}
                  placeholder="e.g. Acme Corp"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Original Designation</label>
                <input
                  type="text"
                  value={designationOriginal}
                  onChange={(e) => setDesignationOriginal(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Normalized Title (Search Facet)</label>
                <input
                  type="text"
                  value={designationNormalized}
                  onChange={(e) => setDesignationNormalized(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Kolkata, Bengaluru"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Country</label>
                <input
                  type="text"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Experience (Years)</label>
                <input
                  type="number"
                  step="0.5"
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(e.target.value)}
                  placeholder="e.g. 4.5"
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Skills (Comma separated)
              </label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="React, TypeScript, Next.js, Node.js"
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Processing Status</label>
              <select
                value={processingStatus}
                onChange={(e) => setProcessingStatus(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-2.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                <option value="completed">Completed (Visible in Recruiter Search)</option>
                <option value="needs_review">Needs Review (Pending Verification)</option>
                <option value="failed">Failed</option>
              </select>
            </div>

            <div className="pt-4 flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Verified Metadata'}
              </button>
            </div>

          </form>
        </div>

      </div>

    </div>
  );
}

