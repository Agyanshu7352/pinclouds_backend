'use client';
import { use } from 'react';

import React, { useEffect, useState } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  ArrowRight,
  Briefcase,
  Building2,
  Calendar,
  X,
  Sparkles,
  Tag,
  Clock,
} from 'lucide-react';

interface CandidateRequestInfo {
  candidateName: string;
  candidateRole?: string | null;
  candidateCompany?: string | null;
  expiresAt: string;
  status: string;
}

interface ExtractedEnrichmentInfo {
  skills: string[];
  designation?: string;
  experienceYears?: number;
  currentCompany?: string;
  summary?: string;
  addedSkillsCount: number;
}

export default function CandidateCvUploadPage({ params: pending }: { params: Promise<{ token: string }> }) {
  const params = use(pending);
  const [loading, setLoading] = useState(true);
  const [requestInfo, setRequestInfo] = useState<CandidateRequestInfo | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  // File upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [needsReview, setNeedsReview] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [extractedData, setExtractedData] = useState<ExtractedEnrichmentInfo | null>(null);

  useEffect(() => {
    fetchRequestDetails();
  }, [params.token]);

  const fetchRequestDetails = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/upload-cv/${params.token}`);
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || 'This upload link is invalid or has expired.'
        );
      }

      setRequestInfo(data);
    } catch (err: any) {
      setError(err.message || 'Unable to load upload link.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      validateAndSetFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      validateAndSetFile(e.dataTransfer.files[0]);
    }
  };

  const validateAndSetFile = (file: File) => {
    setUploadError(null);
    const validExtensions = ['.pdf', '.docx', '.doc'];
    const hasValidExt = validExtensions.some((ext) =>
      file.name.toLowerCase().endsWith(ext)
    );

    if (!hasValidExt) {
      setSelectedFile(null);
      setUploadError(
        'Please select a valid PDF or Word document (.pdf, .docx, .doc)'
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setSelectedFile(null);
      setUploadError('File size exceeds the 10 MiB limit.');
      return;
    }

    setSelectedFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    setUploadError(null);
    setUploadProgress(25);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      setUploadProgress(60);

      const res = await fetch(`/api/public/upload-cv/${params.token}`, {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to upload CV');
      }

      if (data.extracted) {
        setExtractedData(data.extracted);
      }

      setUploadProgress(100);
      setNeedsReview(data.processingStatus === 'needs_review');
      setUploadSuccess(true);
    } catch (err: any) {
      setUploadError(err.message || 'Failed to submit CV. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between py-12 px-4 sm:px-6 lg:px-8">
      {/* Top Brand Banner */}
      <div className="max-w-md mx-auto w-full text-center mb-6">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-blue-50 border border-blue-200/60 text-blue-700 text-xs font-bold tracking-wide uppercase mb-3">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>Pinclouds Candidate Portal</span>
        </div>
        <h1 className="text-2xl font-black text-slate-900 tracking-tight">
          Secure Resume Submission
        </h1>
        <p className="text-xs text-slate-500 mt-1">
          Direct canonical profile verification and CV attachment
        </p>
      </div>

      {/* Main Container */}
      <div className="max-w-lg mx-auto w-full">
        {loading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center shadow-xs space-y-4">
            <RefreshCw className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
            <p className="text-xs font-semibold text-slate-600">
              Validating secure link token...
            </p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-3xl border border-red-200 p-8 shadow-xs text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Upload Link Unavailable
              </h2>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                {error}
              </p>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 text-xs text-slate-500 text-left space-y-1">
              <div className="font-semibold text-slate-700">What happened?</div>
              <p>
                Magic upload links are single-use and expire after 7 days for
                privacy and data security. If you need to submit or refresh your
                CV, please reply to your recruiter to receive a new link.
              </p>
            </div>
          </div>
        ) : uploadSuccess ? (
          <div className="bg-white rounded-3xl border border-emerald-200 p-6 sm:p-8 shadow-xs text-center space-y-5 animate-in fade-in duration-200">
            <div className="w-16 h-16 rounded-3xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-xs shadow-emerald-200">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                <span>{needsReview ? 'CV received for review' : 'CV processed successfully'}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                Resume Verified & Attached!
              </h2>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Thank you,{' '}
                <strong className="font-bold text-slate-900">
                  {requestInfo?.candidateName}
                </strong>
                . Your resume is now attached to your candidate profile.
              </p>
            </div>

            {/* AI Extracted Enrichment Summary Card */}
            {extractedData && (
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-50/80 via-white to-blue-50/60 border border-emerald-200/90 text-left space-y-3">
                <div className="flex items-center justify-between text-xs pb-2 border-b border-emerald-100">
                  <span className="font-extrabold text-emerald-950 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Extracted attributes</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800">
                    Live Record Updated
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {extractedData.designation && (
                    <div className="p-2.5 rounded-xl bg-white border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <Briefcase className="w-3 h-3 text-slate-400" /> Verified Role
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5 truncate">
                        {extractedData.designation}
                      </div>
                    </div>
                  )}

                  {extractedData.experienceYears !== undefined && (
                    <div className="p-2.5 rounded-xl bg-white border border-slate-100">
                      <div className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" /> Experience
                      </div>
                      <div className="font-bold text-slate-900 mt-0.5">
                        {extractedData.experienceYears} Years
                      </div>
                    </div>
                  )}
                </div>

                {extractedData.skills && extractedData.skills.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                      <Tag className="w-3 h-3 text-emerald-600" />
                      <span>Extracted Skills Stack ({extractedData.skills.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {extractedData.skills.slice(0, 8).map((skill, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md bg-emerald-100/80 text-emerald-900 text-[11px] font-bold border border-emerald-200/70"
                        >
                          {skill}
                        </span>
                      ))}
                      {extractedData.skills.length > 8 && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold">
                          +{extractedData.skills.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-100 text-xs text-emerald-800 space-y-1 text-left">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>What happens next?</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                {needsReview ? 'Your CV is attached. The hiring team can review the document because too little text could be extracted.' : 'Your CV is attached and the extracted information is available to the hiring team.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Header info */}
            <div className="p-6 bg-linear-to-b from-blue-50/50 to-white border-b border-slate-100 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <span className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">
                    Candidate
                  </span>
                  <h2 className="text-xl font-bold text-slate-900">
                    {requestInfo?.candidateName}
                  </h2>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-blue-100 text-blue-800 text-[11px] font-semibold">
                  Verified Request
                </span>
              </div>

              {(requestInfo?.candidateRole ||
                requestInfo?.candidateCompany) && (
                <div className="flex flex-wrap gap-3 text-xs text-slate-600 pt-1">
                  {requestInfo.candidateRole && (
                    <span className="flex items-center gap-1 font-medium">
                      <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                      {requestInfo.candidateRole}
                    </span>
                  )}
                  {requestInfo.candidateCompany && (
                    <span className="flex items-center gap-1">
                      <Building2 className="w-3.5 h-3.5 text-slate-400" />
                      {requestInfo.candidateCompany}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Upload form */}
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              {uploadError && (
                <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Dropzone */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-2">
                  Select Resume Document (PDF or DOCX)
                </label>

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
                    selectedFile
                      ? 'border-blue-500 bg-blue-50/30'
                      : 'border-slate-300 hover:border-blue-400 bg-slate-50/50'
                  }`}
                >
                  {selectedFile ? (
                    <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-blue-200 text-left">
                      <div className="flex items-center gap-3">
                        <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
                          <FileText className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-slate-900 truncate max-w-[220px]">
                            {selectedFile.name}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {(selectedFile.size / 1024).toFixed(1)} KB
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedFile(null)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <label className="cursor-pointer block">
                      <UploadCloud className="w-10 h-10 text-slate-400 mx-auto mb-2" />
                      <div className="text-xs font-bold text-slate-800">
                        Drop your resume here, or{' '}
                        <span className="text-blue-600 underline">browse</span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Supports PDF, DOCX, DOC (up to 10 MiB)
                      </div>
                      <input
                        type="file"
                        accept=".pdf,.docx,.doc"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>

              {/* Security info */}
              <div className="text-[11px] text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>
                  Your uploaded file is scanned for security and encrypted in
                  compliance with GDPR and Indian DPDP data protection
                  standards.
                </span>
              </div>

              {/* Submit button */}
              <button
                type="submit"
                disabled={!selectedFile || uploading}
                className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {uploading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Uploading & Parsing Resume...</span>
                  </>
                ) : (
                  <>
                    <span>Submit Resume</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="max-w-md mx-auto w-full text-center text-xs text-slate-400 pt-8">
        &copy; {new Date().getFullYear()} Pinclouds. Privacy-first recruitment
        network.
      </div>
    </div>
  );
}
