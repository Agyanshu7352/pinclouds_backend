'use client';

import React, { useEffect, useRef, useState } from 'react';
import { 
  X, 
  Copy, 
  Check, 
  Send, 
  Mail, 
  Phone, 
  Sparkles, 
  FileText, 
  CheckCircle2, 
  ExternalLink,
  MessageSquare,
  AlertCircle
} from 'lucide-react';
import { CVRecord } from '@/lib/types/cv';

interface ShareCVRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: CVRecord | null;
  onCvRequested?: () => void;
}

// Global in-flight coalescing + 30s cache across HMR chunks and StrictMode double-mounts
type CvReqCacheStore = {
  inFlight: Map<string, Promise<any>>;
  resolved: Map<string, { data: any; expiresAt: number }>;
};

function getCvReqStore(): CvReqCacheStore {
  const g = globalThis as typeof globalThis & { __pincloudsCvReqStore?: CvReqCacheStore };
  if (!g.__pincloudsCvReqStore) {
    g.__pincloudsCvReqStore = {
      inFlight: new Map(),
      resolved: new Map(),
    };
  }
  return g.__pincloudsCvReqStore;
}

function fetchOrReuseRequestCv(candidateId: string): Promise<any> {
  const store = getCvReqStore();
  const cached = store.resolved.get(candidateId);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.data);
  }

  const existing = store.inFlight.get(candidateId);
  if (existing) return existing;

  const promise = fetch(`/api/recruiter/cvs/${candidateId}/request-cv`, {
    method: 'POST',
  })
    .then(async (res) => {
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Request failed (${res.status})`);
      }
      store.resolved.set(candidateId, { data, expiresAt: Date.now() + 30_000 });
      return data;
    })
    .finally(() => {
      store.inFlight.delete(candidateId);
    });

  store.inFlight.set(candidateId, promise);
  return promise;
}

export function ShareCVRequestModal({
  isOpen,
  onClose,
  candidate,
  onCvRequested
}: ShareCVRequestModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadUrl, setUploadUrl] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [copiedType, setCopiedType] = useState<'link' | 'message' | null>(null);

  const onCvRequestedRef = useRef(onCvRequested);
  onCvRequestedRef.current = onCvRequested;

  const candidateRef = useRef(candidate);
  candidateRef.current = candidate;

  const candidateId = candidate?.id;

  // Generate or retrieve the CV Request link whenever modal opens for a candidate ID
  useEffect(() => {
    if (!isOpen || !candidateId) {
      setUploadUrl('');
      setError(null);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    fetchOrReuseRequestCv(candidateId)
      .then((data) => {
        if (!isMounted) return;
        if (data.uploadUrl) {
          const origin = typeof window !== 'undefined' ? window.location.origin : '';
          const fullLink = `${origin}${data.uploadUrl}`;
          setUploadUrl(fullLink);

          const snap = candidateRef.current;
          const candidateName = snap?.full_name || data.candidateName || 'Candidate';
          const candidateRole = snap?.designation_normalized || snap?.designation_original || 'tech';
          const defaultMsg = `Hi ${candidateName}! 👋

Hiring teams on Pinclouds are actively reviewing profiles for ${candidateRole} opportunities.

To ensure your profile has your latest projects and skills, please upload your updated CV in 30 seconds using this secure link:
${fullLink}

(No account creation required — simply drop your PDF resume). Looking forward to presenting your profile!`;
          setCustomMessage(defaultMsg);
          onCvRequestedRef.current?.();
        } else {
          setError(data.error || 'Failed to generate upload link');
        }
      })
      .catch((err) => {
        if (isMounted) setError(err.message || 'Error generating link');
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [isOpen, candidateId]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !candidate) return null;

  // Clean phone number for WhatsApp
  const cleanPhone = candidate.phone 
    ? candidate.phone.replace(/[^0-9]/g, '')
    : '';
  // Ensure country code (if 10 digits, prepend 91 for India)
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;

  const copyToClipboard = (text: string, type: 'link' | 'message') => {
    if (navigator?.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2500);
    }
  };

  // WhatsApp Handler
  const handleShareWhatsApp = () => {
    const encoded = encodeURIComponent(customMessage);
    const waUrl = waPhone
      ? `${process.env.NEXT_PUBLIC_WHATSAPP_SEND_URL}?phone=${waPhone}&text=${encoded}`
      : `${process.env.NEXT_PUBLIC_WHATSAPP_SEND_URL}?text=${encoded}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // Telegram Handler
  const handleShareTelegram = () => {
    const encodedMsg = encodeURIComponent(customMessage);
    const tgUrl = `${process.env.NEXT_PUBLIC_TELEGRAM_SHARE_URL}?url=${encodeURIComponent(uploadUrl)}&text=${encodedMsg}`;
    window.open(tgUrl, '_blank', 'noopener,noreferrer');
  };

  // LinkedIn Handler
  const handleShareLinkedIn = () => {
    copyToClipboard(customMessage, 'message');
    // Open LinkedIn messaging or share
    const liUrl = `${process.env.NEXT_PUBLIC_LINKEDIN_SHARE_URL}?url=${encodeURIComponent(uploadUrl)}`;
    window.open(liUrl, '_blank', 'noopener,noreferrer');
  };

  // Instagram Handler
  const handleShareInstagram = () => {
    copyToClipboard(customMessage, 'message');
    // Instagram Direct Inbox Web
    window.open(process.env.NEXT_PUBLIC_INSTAGRAM_INBOX_URL!, '_blank', 'noopener,noreferrer');
  };

  // Email Handler
  const handleShareEmail = () => {
    const subject = encodeURIComponent(`Resume Request for Job Opportunity - Pinclouds`);
    const body = encodeURIComponent(customMessage);
    const mailto = candidate.email 
      ? `mailto:${candidate.email}?subject=${subject}&body=${body}`
      : `mailto:?subject=${subject}&body=${body}`;
    window.location.href = mailto;
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div 
        className="relative bg-white rounded-3xl max-w-xl w-full border border-slate-200 shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        
        {/* Header Bar */}
        <div className="p-5 sm:p-6 bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white flex items-start justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/15 text-white text-[11px] font-bold border border-white/20">
              <Send className="w-3 h-3 text-blue-200" />
              <span>Resume Collection Portal</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight">
              Request CV from {candidate.full_name || 'Candidate'}
            </h2>
            <p className="text-xs text-blue-100/90">
              Send an official upload link to convert this profile into a verified CV record.
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[calc(85vh-8rem)] overflow-y-auto">
          
          {/* Candidate Contact Snapshot */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <span className="text-[11px] font-semibold text-slate-400 block">Candidate Contact Info:</span>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-800 font-bold">
                {candidate.phone ? (
                  <span className="flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" />
                    <span>{candidate.phone}</span>
                  </span>
                ) : (
                  <span className="text-slate-400 font-normal">Phone N/A</span>
                )}
                {candidate.email ? (
                  <span className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-blue-600" />
                    <span>{candidate.email}</span>
                  </span>
                ) : (
                  <span className="text-slate-400 font-normal">Email N/A</span>
                )}
              </div>
            </div>

            <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200">
              Without CV Record
            </span>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Dedicated Upload Link Section */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-blue-600" />
                <span>Generated Candidate Upload Link</span>
              </label>
              {copiedType === 'link' && (
                <span className="text-[11px] font-extrabold text-emerald-600 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Link Copied!
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={loading ? 'Generating secure token...' : uploadUrl}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-mono select-all focus:outline-none"
              />
              <button
                type="button"
                onClick={() => copyToClipboard(uploadUrl, 'link')}
                disabled={loading || !uploadUrl}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow-2xs"
              >
                {copiedType === 'link' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy</span>
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Active for 7 days. Once uploaded, the candidate profile automatically updates to "With CV".
            </p>
          </div>

          {/* Social Platform Share Buttons */}
          <div className="space-y-2.5 pt-1">
            <label className="text-xs font-bold text-slate-800 block">
              Share Direct to Candidate via Platform:
            </label>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              
              {/* 1. WhatsApp Button */}
              <button
                type="button"
                onClick={handleShareWhatsApp}
                disabled={loading || !uploadUrl}
                className="flex flex-col items-center justify-center p-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 transition-all group disabled:opacity-50 shadow-2xs"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-105 transition-transform">
                  {/* WhatsApp SVG Icon */}
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.301-.15-1.78-.879-2.056-.98-.276-.1-.477-.15-.678.15-.2.302-.779.98-.954 1.18-.176.2-.352.226-.653.076-.301-.15-1.272-.469-2.424-1.496-.896-.799-1.5-1.786-1.677-2.088-.176-.301-.019-.464.132-.614.136-.135.301-.352.452-.527.151-.176.201-.301.302-.502.1-.2.05-.377-.025-.527-.075-.15-.678-1.633-.929-2.235-.245-.588-.493-.508-.678-.518-.176-.01-.377-.01-.577-.01s-.527.075-.803.377c-.276.301-1.055 1.03-1.055 2.511s1.08 2.912 1.23 3.113c.15.2 2.127 3.248 5.153 4.555.72.311 1.282.497 1.72.636.723.23 1.381.197 1.901.12.579-.087 1.78-.727 2.031-1.429.251-.702.251-1.304.176-1.429-.075-.126-.276-.201-.577-.352z"/>
                    <path d="M12 2C6.477 2 2 6.477 2 12c0 1.892.524 3.662 1.433 5.177L2 22l4.98-1.39A9.957 9.957 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.25c-1.614 0-3.12-.47-4.39-1.282l-.315-.2-2.955.824.81-2.87-.208-.33A8.22 8.22 0 013.75 12c0-4.549 3.701-8.25 8.25-8.25s8.25 3.701 8.25 8.25-3.701 8.25-8.25 8.25z"/>
                  </svg>
                </div>
                <span className="text-xs font-bold text-slate-900">WhatsApp</span>
                <span className="text-[10px] text-emerald-700 font-medium">Direct Chat</span>
              </button>

              {/* 2. Telegram Button */}
              <button
                type="button"
                onClick={handleShareTelegram}
                disabled={loading || !uploadUrl}
                className="flex flex-col items-center justify-center p-3 rounded-2xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 transition-all group disabled:opacity-50 shadow-2xs"
              >
                <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-105 transition-transform">
                  {/* Telegram SVG Icon */}
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06-.01.19-.03.37z"/>
                  </svg>
                </div>
                <span className="text-xs font-bold text-slate-900">Telegram</span>
                <span className="text-[10px] text-sky-700 font-medium">Instant Share</span>
              </button>

              {/* 3. LinkedIn Button */}
              <button
                type="button"
                onClick={handleShareLinkedIn}
                disabled={loading || !uploadUrl}
                className="flex flex-col items-center justify-center p-3 rounded-2xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 transition-all group disabled:opacity-50 shadow-2xs"
              >
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-105 transition-transform">
                  {/* LinkedIn SVG Icon */}
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z"/>
                  </svg>
                </div>
                <span className="text-xs font-bold text-slate-900">LinkedIn</span>
                <span className="text-[10px] text-blue-700 font-medium">InMail & Chat</span>
              </button>

              {/* 4. Instagram Button */}
              <button
                type="button"
                onClick={handleShareInstagram}
                disabled={loading || !uploadUrl}
                className="flex flex-col items-center justify-center p-3 rounded-2xl bg-pink-50 hover:bg-pink-100 border border-pink-200 text-pink-800 transition-all group disabled:opacity-50 shadow-2xs"
              >
                <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-amber-500 via-pink-600 to-purple-600 text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-105 transition-transform">
                  {/* Instagram SVG Icon */}
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                </div>
                <span className="text-xs font-bold text-slate-900">Instagram</span>
                <span className="text-[10px] text-pink-700 font-medium">Direct DM</span>
              </button>

            </div>
          </div>

          {/* Customizable Message Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-indigo-600" />
                <span>Message Preview (Editable)</span>
              </label>
              <div className="flex items-center gap-2">
                {copiedType === 'message' && (
                  <span className="text-[11px] font-extrabold text-emerald-600 flex items-center gap-1">
                    <Check className="w-3 h-3" /> Message Copied!
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => copyToClipboard(customMessage, 'message')}
                  className="text-xs font-bold text-blue-600 hover:text-blue-800 transition-colors"
                >
                  Copy Message
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              value={customMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="w-full p-3.5 rounded-2xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs font-sans leading-relaxed"
            />
          </div>

          {/* Quick Actions Footer Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={handleShareEmail}
              disabled={loading || !uploadUrl}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              <Mail className="w-3.5 h-3.5 text-slate-600" />
              <span>Send via Email Client</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition-colors"
            >
              Done / Close
            </button>
          </div>

          {/* Live Auto-Conversion Notice */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200/80 text-xs text-blue-900 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-[11px] leading-relaxed">
              <strong className="text-blue-950 font-bold block">Automatic With-CV Conversion:</strong>
              Jab candidate is link ko open karke apna resume document (PDF/Word) submit karega, ye profile automatically <span className="font-bold text-emerald-700">"With CV"</span> category me convert ho jayegi aur file repository me attach ho jayegi.
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}

