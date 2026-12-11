'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Send,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  FileText,
} from 'lucide-react';

interface RequestCvModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: {
    id: string;
    full_name?: string | null;
    designation?: string | null;
    company?: string | null;
  } | null;
  onSuccess?: (candidateId: string) => void;
}

export default function RequestCvModal({
  isOpen,
  onClose,
  candidate,
  onSuccess,
}: RequestCvModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [linkData, setLinkData] = useState<{
    uploadToken: string;
    uploadUrl: string;
    expiresAt: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;

  useEffect(() => {
    if (isOpen && candidate?.id) {
      generateRequestLink();
    } else {
      setLinkData(null);
      setError(null);
      setCopied(false);
    }
  }, [isOpen, candidate?.id]);

  const generateRequestLink = async () => {
    if (!candidate) return;
    setLoading(true);
    setError(null);
    setCopied(false);

    try {
      // Primary: backend proxy endpoint
      let res = await fetch(`/api/candidates/${candidate.id}/request-cv`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      // Fallback: recruiter Next.js route if backend proxy fails
      if (!res.ok) {
        res = await fetch(`/api/recruiter/cvs/${candidate.id}/request-cv`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate CV request link');
      }

      const token = data.uploadToken || data.token || '';
      setLinkData({
        uploadToken: token,
        uploadUrl: data.uploadUrl || (token ? `/upload-cv/${token}` : ''),
        expiresAt: data.expiresAt,
      });

      onSuccessRef.current?.(candidate.id);
    } catch (err: any) {
      setError(err.message || 'Unable to generate CV request link');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen || !candidate) return null;

  const fullShareableUrl =
    typeof window !== 'undefined' && linkData
      ? `${window.location.origin}${linkData.uploadUrl}`
      : linkData?.uploadUrl || '';

  const handleCopy = () => {
    if (!fullShareableUrl) return;
    navigator.clipboard.writeText(fullShareableUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const formattedExpiry = linkData?.expiresAt
    ? new Date(linkData.expiresAt).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : '7 days';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-base">
                Request Candidate CV
              </h3>
              <p className="text-xs text-slate-500">
                Generate a secure, single-use upload link
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5">
          {/* Candidate Context Card */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-start justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900">
                {candidate.full_name || 'Candidate Profile'}
              </div>
              <div className="text-xs text-blue-600 font-semibold mt-0.5">
                {candidate.designation || 'Software Engineer'}
              </div>
              {candidate.company && (
                <div className="text-xs text-slate-500 mt-0.5">
                  Current: {candidate.company}
                </div>
              )}
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-semibold flex-shrink-0">
              No CV Attached
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center space-y-3">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-600 mx-auto" />
              <p className="text-xs font-semibold text-slate-600">
                Generating cryptographic single-use upload link...
              </p>
            </div>
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-3">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="w-4 h-4 text-red-600" />
                <span>{error}</span>
              </div>
              <button
                onClick={generateRequestLink}
                className="px-3 py-1.5 rounded-lg bg-red-600 text-white font-semibold text-xs hover:bg-red-700"
              >
                Retry Generation
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Shareable Upload Link
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={fullShareableUrl}
                    className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-800 select-all focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    onClick={handleCopy}
                    className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
                      copied
                        ? 'bg-emerald-600 text-white'
                        : 'bg-blue-600 hover:bg-blue-700 text-white'
                    }`}
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Copy Link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Security info box */}
              <div className="p-3.5 rounded-xl bg-blue-50/60 border border-blue-100/80 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                  <ShieldCheck className="w-4 h-4 text-blue-600" />
                  <span>Security & Lifecycle Guarantees</span>
                </div>
                <ul className="text-[11px] text-blue-800 space-y-1 list-disc pl-4">
                  <li>
                    Link expires on{' '}
                    <strong className="font-semibold">{formattedExpiry}</strong>
                    .
                  </li>
                  <li>
                    Candidate uploads PDF/DOCX resume directly without logging
                    in.
                  </li>
                  <li>
                    Once uploaded, the exact same candidate profile is
                    automatically updated with the CV and marked active.
                  </li>
                </ul>
              </div>

              {linkData && (
                <div className="flex justify-end pt-1">
                  <a
                    href={linkData.uploadUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
                  >
                    Preview Candidate Upload Portal{' '}
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            Share via Email, WhatsApp, or recruiter outreach
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs rounded-xl transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
