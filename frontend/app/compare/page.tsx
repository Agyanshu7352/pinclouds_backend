'use client';

import React, { useState } from 'react';
import { 
  Sparkles, 
  UploadCloud, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  ArrowRight, 
  RefreshCw,
  Info,
  ShieldCheck,
  Briefcase,
  Layers
} from 'lucide-react';
import { JDComparisonResult } from '@/lib/types/cv';

export default function ComparePage() {
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [jdText, setJdText] = useState('');
  const [consentGranted, setConsentGranted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    comparison: JDComparisonResult;
    extractedSummary: any;
    repositoryInclusion: any;
  } | null>(null);

  const sampleJD = `Senior Frontend Engineer (React & Next.js)
Requirements:
- 4+ years of professional software engineering experience
- Strong proficiency in React, Next.js, and TypeScript
- Hands-on experience with Tailwind CSS, Redux, and modern state management
- Solid foundation in REST APIs and frontend performance optimization
- Good communication and team collaboration skills`;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      const validTypes = ['application/pdf', 'image/jpeg', 'image/png'];
      if (!validTypes.includes(file.type) && !file.name.endsWith('.pdf')) {
        setError('Please upload a valid PDF, JPG, or PNG document.');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        setError('File exceeds maximum 15MB limit.');
        return;
      }
      setError(null);
      setCvFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cvFile) {
      setError('Please select a CV document to upload.');
      return;
    }
    if (!jdText.trim() || jdText.trim().length < 20) {
      setError('Please enter a job description with at least 20 characters.');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('cvFile', cvFile);
      formData.append('jdText', jdText);
      formData.append('consentGranted', consentGranted ? 'true' : 'false');
      formData.append('noticeVersion', '1.0');

      const res = await fetch('/api/public/compare', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to compare CV and Job Description');
      }

      setResult(data);
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred during comparison.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = () => {
    setCvFile(null);
    setJdText('');
    setConsentGranted(false);
    setResult(null);
    setError(null);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      
      {/* Header */}
      <div className="mb-8 text-center max-w-2xl mx-auto">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-semibold mb-3 border border-blue-100">
          <Sparkles className="w-3.5 h-3.5" /> Free CV vs JD Match Tool
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
          Instant CV vs Job Description Matching
        </h1>
        <p className="mt-3 text-slate-600 text-sm sm:text-base">
          Evaluate resume alignment against any job description with explainable breakdown, verified skills, and transparent gap detection.
        </p>
      </div>

      {error && (
        <div className="mb-6 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-500" />
          <div>{error}</div>
        </div>
      )}

      {/* Comparison Form or Results */}
      {!result ? (
        <form onSubmit={handleSubmit} className="space-y-8 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            
            {/* Step 1: Upload CV */}
            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-2">
                1. Upload Candidate CV / Resume
              </label>
              <div className="mt-1 flex justify-center px-6 pt-6 pb-6 border-2 border-dashed rounded-xl transition-colors border-slate-300 hover:border-blue-500 bg-slate-50/50">
                <div className="space-y-2 text-center">
                  <UploadCloud className="mx-auto h-10 w-10 text-slate-400" />
                  <div className="text-sm text-slate-600">
                    <label
                      htmlFor="cv-upload"
                      className="relative cursor-pointer rounded-md font-medium text-blue-600 hover:text-blue-500"
                    >
                      <span>Upload a file</span>
                      <input
                        id="cv-upload"
                        name="cvFile"
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg"
                        className="sr-only"
                        onChange={handleFileChange}
                      />
                    </label>
                    <p className="pl-1 text-xs text-slate-500">PDF, JPG, or PNG up to 15MB</p>
                  </div>
                  {cvFile && (
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-xs font-medium border border-blue-200">
                      <FileText className="w-4 h-4" />
                      {cvFile.name} ({(cvFile.size / 1024).toFixed(0)} KB)
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Step 2: Paste Job Description */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-semibold text-slate-900">
                  2. Paste Job Description (JD)
                </label>
                <button
                  type="button"
                  onClick={() => setJdText(sampleJD)}
                  className="text-xs text-blue-600 hover:underline font-medium"
                >
                  Load Sample JD
                </button>
              </div>
              <textarea
                rows={6}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Paste the target Job Description requirements, qualifications, and responsibilities..."
                className="w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono text-xs leading-relaxed"
              />
            </div>

          </div>

          {/* Privacy & Affirmative Consent Box */}
          <div className="rounded-xl bg-slate-50 p-4 sm:p-5 border border-slate-200">
            <div className="flex items-start gap-3">
              <input
                id="consent-checkbox"
                type="checkbox"
                checked={consentGranted}
                onChange={(e) => setConsentGranted(e.target.checked)}
                className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <label htmlFor="consent-checkbox" className="text-xs sm:text-sm text-slate-700 leading-relaxed cursor-pointer">
                <span className="font-semibold text-slate-900">Optional: </span>
                Allow verified recruiters on Pinclouds to discover and contact me for relevant job openings.
                <span className="block mt-1 text-xs text-slate-500">
                  Notice: Comparison will work whether you check this or not. If unchecked, your resume is processed in-memory only for this comparison and discarded per our retention policy.
                </span>
              </label>
            </div>
          </div>

          {/* Action Button */}
          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-all disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Analyzing CV against JD...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-blue-200" />
                  Run Comparison
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>

        </form>
      ) : (
        /* Results Section */
        <div className="space-y-6">
          
          {/* Top Score Banner */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pb-6 border-b border-slate-100">
              <div>
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Candidate Analysis</div>
                <h2 className="text-2xl font-bold text-slate-900 mt-1">
                  {result.extractedSummary?.candidateName || 'Candidate Profile'}
                </h2>
                <div className="text-sm text-slate-600 mt-1 flex flex-wrap gap-3">
                  <span className="flex items-center gap-1 font-medium text-slate-800">
                    <Briefcase className="w-3.5 h-3.5 text-slate-400" />
                    {result.extractedSummary?.detectedRole || 'Software Engineer'}
                  </span>
                  <span>•</span>
                  <span>{result.extractedSummary?.experienceYears ?? '3+'} yrs exp</span>
                  <span>•</span>
                  <span>{result.extractedSummary?.location || 'India'}</span>
                </div>
              </div>

              {/* Match Score Badge */}
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Overall Match</div>
                  <div className="text-xs text-slate-400">Weighted estimate</div>
                </div>
                <div className={`w-20 h-20 rounded-2xl flex flex-col items-center justify-center font-black text-2xl shadow-sm ${
                  result.comparison.score >= 80 
                    ? 'bg-emerald-50 text-emerald-700 border-2 border-emerald-200' 
                    : result.comparison.score >= 60 
                    ? 'bg-blue-50 text-blue-700 border-2 border-blue-200' 
                    : 'bg-amber-50 text-amber-700 border-2 border-amber-200'
                }`}>
                  {result.comparison.score}%
                </div>
              </div>
            </div>

            {/* Role & Experience Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6">
              
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Role Alignment</div>
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                    result.comparison.roleAlignment.status === 'high'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-blue-100 text-blue-800'
                  }`}>
                    {result.comparison.roleAlignment.status} Alignment
                  </span>
                </div>
                <p className="mt-2 text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {result.comparison.roleAlignment.notes}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/80">
                <div className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Experience Check</div>
                <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                  {result.comparison.experienceAnalysis.assessment}
                </p>
              </div>

            </div>
          </div>

          {/* Skills Matched vs Missing */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Matched Skills */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center gap-2 text-emerald-700 font-semibold text-sm mb-4">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                Skills Evidenced in CV ({result.comparison.skillsAnalysis.matched.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {result.comparison.skillsAnalysis.matched.length > 0 ? (
                  result.comparison.skillsAnalysis.matched.map((skill, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium"
                    >
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-slate-400">No explicit matching skills found.</span>
                )}
              </div>
            </div>

            {/* Missing or Unclear Skills */}
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center gap-2 text-amber-700 font-semibold text-sm mb-4">
                <AlertCircle className="w-5 h-5 text-amber-600" />
                JD Requirements Not Found / Unclear ({result.comparison.skillsAnalysis.missingOrUnclear.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {result.comparison.skillsAnalysis.missingOrUnclear.length > 0 ? (
                  result.comparison.skillsAnalysis.missingOrUnclear.map((skill, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium"
                    >
                      {skill}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-emerald-600 font-medium">All listed requirements evidenced!</span>
                )}
              </div>
              <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                Note: Unlisted skills in CV text are recorded as &quot;not found/unclear&quot;, not proof of candidate deficiency.
              </p>
            </div>

          </div>

          {/* Evidence Snippets */}
          {result.comparison.evidenceSnippets && result.comparison.evidenceSnippets.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                Evidenced Highlights from Resume
              </h3>
              <ul className="space-y-2">
                {result.comparison.evidenceSnippets.map((snippet, idx) => (
                  <li key={idx} className="text-xs sm:text-sm text-slate-700 bg-slate-50 p-3 rounded-lg border border-slate-100 flex items-start gap-2">
                    <span className="text-blue-500 font-bold">•</span>
                    <span>{snippet}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Repository Inclusion Feedback Banner */}
          <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-100 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm text-blue-900">
              {result.repositoryInclusion?.consentGranted ? (
                <span>
                  <strong>Repository Inclusion Opt-in Recorded: </strong> 
                  Your CV has been securely registered in the recruiter talent repository.
                </span>
              ) : (
                <span>
                  <strong>Temporary Comparison Only: </strong>
                  Affirmative storage consent was not given. Your CV was analyzed in-memory and temporary artifacts will be purged per privacy policy.
                </span>
              )}
            </div>
          </div>

          {/* Informational Disclaimer */}
          <div className="text-center text-xs text-slate-400 max-w-xl mx-auto py-2">
            {result.comparison.disclaimer}
          </div>

          {/* Reset button */}
          <div className="flex justify-center pt-2">
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium text-sm transition-colors shadow-sm"
            >
              <RefreshCw className="w-4 h-4" />
              Start Another Comparison
            </button>
          </div>

        </div>
      )}

    </div>
  );
}

