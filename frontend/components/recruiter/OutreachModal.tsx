'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Send,
  Mail,
  MessageSquare,
  Copy,
  Check,
  Sparkles,
  ExternalLink,
  Phone,
  RefreshCw,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Briefcase,
  Building,
  DollarSign,
  User,
  Zap,
  CheckCircle2
} from 'lucide-react';
import { CVRecord } from '@/lib/types/cv';
import { OutreachPayload } from '@/app/api/recruiter/candidates/[id]/outreach/route';

interface OutreachModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: CVRecord | null;
}

type TabMode = 'whatsapp' | 'email' | 'linkedin';

export function OutreachModal({ isOpen, onClose, candidate }: OutreachModalProps) {
  const [activeTab, setActiveTab] = useState<TabMode>('whatsapp');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Outreach Content State
  const [whatsappMsg, setWhatsappMsg] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');
  const [linkedinMsg, setLinkedinMsg] = useState('');
  const [personalizationPoints, setPersonalizationPoints] = useState<string[]>([]);
  const [copiedType, setCopiedType] = useState<string | null>(null);

  // Recruiter Pitch Parameters
  const [targetRole, setTargetRole] = useState('');
  const [companyName, setCompanyName] = useState('Our Client');
  const [salaryRange, setSalaryRange] = useState('');
  const [keyPerks, setKeyPerks] = useState('Flexible Remote, High Ownership');
  const [tone, setTone] = useState<'enthusiastic' | 'professional' | 'casual' | 'urgent'>('enthusiastic');
  const [showConfig, setShowConfig] = useState(false);

  // Candidate contact overrides if missing
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');

  // Initial load when modal opens or candidate changes
  useEffect(() => {
    if (!isOpen || !candidate) {
      return;
    }

    const defaultRole = candidate.designation_normalized || candidate.designation_original || 'Senior Software Engineer';
    const defaultSalary = candidate.salary ? `₹${candidate.salary}` : 'Competitive Market CTC';
    const initialPhone = candidate.phone || '';
    const initialEmail = candidate.email || '';

    setTargetRole(defaultRole);
    setCompanyName('Our Hiring Client');
    setSalaryRange(defaultSalary);
    setContactPhone(initialPhone);
    setContactEmail(initialEmail);
    setError(null);

    fetchOutreach(candidate.id, {
      targetRole: defaultRole,
      companyName: 'Our Hiring Client',
      salaryRange: defaultSalary,
      keyPerks: 'Flexible Remote, High Ownership',
      tone: 'enthusiastic'
    });
  }, [isOpen, candidate?.id]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const fetchOutreach = async (
    candidateId: string,
    params: {
      targetRole: string;
      companyName: string;
      salaryRange: string;
      keyPerks: string;
      tone: string;
    }
  ) => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/recruiter/candidates/${candidateId}/outreach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params)
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to generate outreach pitch');
      }

      const data = await res.json();
      if (data.success && data.outreach) {
        const o: OutreachPayload = data.outreach;
        setWhatsappMsg(o.whatsapp || '');
        setEmailSubject(o.email?.subject || '');
        setEmailBody(o.email?.body || '');
        setLinkedinMsg(o.linkedin || '');
        setPersonalizationPoints(o.personalizationPoints || []);
        if (data.candidateInfo?.phone) {
          setContactPhone((prev) => prev || data.candidateInfo.phone);
        }
        if (data.candidateInfo?.email) {
          setContactEmail((prev) => prev || data.candidateInfo.email);
        }
      }
    } catch (err: any) {
      console.error('Outreach generation error:', err);
      setError(err.message || 'Error generating outreach messages');
    } finally {
      setLoading(false);
    }
  };

  const handleRegenerate = () => {
    if (!candidate) return;
    fetchOutreach(candidate.id, {
      targetRole,
      companyName,
      salaryRange,
      keyPerks,
      tone
    });
  };

  const handleCopy = (text: string, type: string) => {
    navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2200);
  };

  if (!isOpen || !candidate) return null;

  // Clean phone number for WhatsApp
  const cleanPhone = (contactPhone || '').replace(/[^0-9]/g, '');
  const formattedWhatsAppPhone = cleanPhone.startsWith('91') && cleanPhone.length === 12
    ? cleanPhone
    : cleanPhone.length === 10
      ? `91${cleanPhone}`
      : cleanPhone;

  const whatsappHref = formattedWhatsAppPhone
    ? `${process.env.NEXT_PUBLIC_WHATSAPP_SHORT_URL}/${formattedWhatsAppPhone}?text=${encodeURIComponent(whatsappMsg)}`
    : `${process.env.NEXT_PUBLIC_WHATSAPP_SHORT_URL}/?text=${encodeURIComponent(whatsappMsg)}`;

  const mailtoHref = contactEmail
    ? `mailto:${contactEmail}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`
    : `mailto:?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto">
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <div className="min-h-full flex items-center justify-center p-3 sm:p-4">
        <div className="relative w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh]">
          
          {/* Header */}
          <div className="p-5 sm:p-6 border-b border-slate-200 bg-gradient-to-r from-emerald-50/70 via-indigo-50/50 to-purple-50/60 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 via-teal-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-emerald-200">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-extrabold text-slate-900 tracking-tight">
                    1-Click Personalized Outreach
                  </h2>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    Groq 120B AI
                  </span>
                </div>
                <p className="text-xs text-slate-500 font-medium">
                  Tailored pitch for <strong className="text-slate-800">{candidate.full_name || 'Candidate'}</strong> ({candidate.designation_normalized || candidate.designation_original || 'Specialist'})
                </p>
              </div>
            </div>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Quick Pitch Parameter Config Drawer (Collapsible) */}
          <div className="border-b border-slate-200 bg-slate-50/80 px-5 py-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowConfig(prev => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-indigo-600 transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-600" />
                <span>Customize Role & Compensation Specs</span>
                {showConfig ? <ChevronUp className="w-3.5 h-3.5 ml-1" /> : <ChevronDown className="w-3.5 h-3.5 ml-1" />}
              </button>

              <button
                type="button"
                onClick={handleRegenerate}
                disabled={loading}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-2xs transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{loading ? 'Generating...' : 'Regenerate Pitch'}</span>
              </button>
            </div>

            {showConfig && (
              <div className="mt-3 pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-slate-400" /> Target Job Role
                  </label>
                  <input
                    type="text"
                    value={targetRole}
                    onChange={(e) => setTargetRole(e.target.value)}
                    placeholder="e.g. Senior Full Stack Engineer"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Building className="w-3.5 h-3.5 text-slate-400" /> Hiring Client / Company
                  </label>
                  <input
                    type="text"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="e.g. Series-B Fintech Scaleup"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <DollarSign className="w-3.5 h-3.5 text-slate-400" /> Budget / CTC Range
                  </label>
                  <input
                    type="text"
                    value={salaryRange}
                    onChange={(e) => setSalaryRange(e.target.value)}
                    placeholder="e.g. ₹28,00,000 - ₹35,00,000"
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5 text-slate-400" /> Tone / Style
                  </label>
                  <select
                    value={tone}
                    onChange={(e: any) => setTone(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    <option value="enthusiastic">Enthusiastic & Friendly</option>
                    <option value="professional">Executive & Professional</option>
                    <option value="casual">Casual & Direct</option>
                    <option value="urgent">Immediate Joiner / Urgent</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* AI Personalization Highlights Badge */}
          {personalizationPoints.length > 0 && !loading && (
            <div className="bg-emerald-50/70 border-b border-emerald-100 px-5 py-2.5 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <div className="text-[11px] text-emerald-900">
                <span className="font-extrabold mr-1">AI Personalization Applied:</span>
                {personalizationPoints.join(' • ')}
              </div>
            </div>
          )}

          {/* Tab Navigation */}
          <div className="flex border-b border-slate-200 bg-white px-5 pt-2">
            <button
              type="button"
              onClick={() => setActiveTab('whatsapp')}
              className={`pb-2.5 px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all ${
                activeTab === 'whatsapp'
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <span>WhatsApp Direct</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-100 text-emerald-800">
                1-Click
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('email')}
              className={`pb-2.5 px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all ${
                activeTab === 'email'
                  ? 'border-indigo-600 text-indigo-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Mail className="w-4 h-4 text-indigo-600" />
              <span>Executive Email</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('linkedin')}
              className={`pb-2.5 px-4 text-xs font-bold border-b-2 flex items-center gap-1.5 transition-all ${
                activeTab === 'linkedin'
                  ? 'border-blue-600 text-blue-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Send className="w-4 h-4 text-blue-600" />
              <span>LinkedIn InMail</span>
            </button>
          </div>

          {/* Scrollable Body Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-4">
            {loading ? (
              <div className="py-16 text-center space-y-3">
                <RefreshCw className="w-8 h-8 text-indigo-600 animate-spin mx-auto" />
                <div className="text-sm font-bold text-slate-800">Crafting personalized outreach pitches...</div>
                <div className="text-xs text-slate-400">
                  Synthesizing candidate CV projects with your target role specs using Groq 120B
                </div>
              </div>
            ) : error ? (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-2">
                <div className="font-bold">Failed to generate outreach</div>
                <div>{error}</div>
                <button
                  type="button"
                  onClick={handleRegenerate}
                  className="px-3 py-1 bg-red-600 text-white rounded-lg font-bold"
                >
                  Retry
                </button>
              </div>
            ) : (
              <>
                {/* ════ TAB 1: WHATSAPP ════ */}
                {activeTab === 'whatsapp' && (
                  <div className="space-y-4">
                    {/* Destination Contact Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80">
                      <div className="flex items-center gap-2">
                        <Phone className="w-4 h-4 text-emerald-600" />
                        <span className="text-xs font-bold text-emerald-950">Recipient Phone:</span>
                        <input
                          type="text"
                          value={contactPhone}
                          onChange={(e) => setContactPhone(e.target.value)}
                          placeholder="e.g. +91 9876543210"
                          className="px-2.5 py-1 text-xs font-semibold rounded-md border border-emerald-300 bg-white text-slate-800 w-44"
                        />
                      </div>
                      <div className="text-[11px] font-medium text-emerald-800">
                        Pre-fills text into WhatsApp Web / App
                      </div>
                    </div>

                    {/* Message Preview Textarea */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-bold text-slate-700 flex items-center gap-1.5">
                          <span>Personalized WhatsApp Pitch (Editable)</span>
                        </label>
                        <span className="text-[11px] text-slate-400">
                          {whatsappMsg.length} characters • {whatsappMsg.split(/\s+/).filter(Boolean).length} words
                        </span>
                      </div>

                      <textarea
                        rows={7}
                        value={whatsappMsg}
                        onChange={(e) => setWhatsappMsg(e.target.value)}
                        className="w-full p-3.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 font-sans focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 shadow-2xs leading-relaxed"
                      />
                    </div>

                    {/* WhatsApp Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(whatsappMsg, 'whatsapp')}
                        className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                      >
                        {copiedType === 'whatsapp' ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-600" />
                            <span className="text-emerald-700 font-extrabold">Copied to Clipboard!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-slate-500" />
                            <span>Copy Message</span>
                          </>
                        )}
                      </button>

                      <a
                        href={whatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs shadow-emerald-200 transition-all active:scale-[0.99]"
                      >
                        <MessageSquare className="w-4 h-4" />
                        <span>Launch WhatsApp Web</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}

                {/* ════ TAB 2: EMAIL ════ */}
                {activeTab === 'email' && (
                  <div className="space-y-4">
                    {/* Destination Contact Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/60 border border-indigo-200/80">
                      <div className="flex items-center gap-2">
                        <Mail className="w-4 h-4 text-indigo-600" />
                        <span className="text-xs font-bold text-indigo-950">Recipient Email:</span>
                        <input
                          type="email"
                          value={contactEmail}
                          onChange={(e) => setContactEmail(e.target.value)}
                          placeholder="e.g. candidate@example.com"
                          className="px-2.5 py-1 text-xs font-semibold rounded-md border border-indigo-300 bg-white text-slate-800 w-56"
                        />
                      </div>
                      <div className="text-[11px] font-medium text-indigo-800">
                        1-Click opens Default Mail Client (Outlook, Gmail, etc.)
                      </div>
                    </div>

                    {/* Subject Line */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-bold text-slate-700">Subject Line</label>
                        <button
                          type="button"
                          onClick={() => handleCopy(emailSubject, 'subject')}
                          className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
                        >
                          {copiedType === 'subject' ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                          <span>{copiedType === 'subject' ? 'Copied' : 'Copy Subject'}</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        value={emailSubject}
                        onChange={(e) => setEmailSubject(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs"
                      />
                    </div>

                    {/* Email Body */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-bold text-slate-700">Email Body (Editable)</label>
                        <span className="text-[11px] text-slate-400">
                          {emailBody.split(/\s+/).filter(Boolean).length} words
                        </span>
                      </div>
                      <textarea
                        rows={9}
                        value={emailBody}
                        onChange={(e) => setEmailBody(e.target.value)}
                        className="w-full p-3.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-2xs leading-relaxed"
                      />
                    </div>

                    {/* Email Action Buttons */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => handleCopy(`Subject: ${emailSubject}\n\n${emailBody}`, 'emailFull')}
                        className="px-4 py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors shadow-2xs"
                      >
                        {copiedType === 'emailFull' ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-600" />
                            <span className="text-emerald-700 font-extrabold">Copied Full Email!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4 text-slate-500" />
                            <span>Copy Email Text</span>
                          </>
                        )}
                      </button>

                      <a
                        href={mailtoHref}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs shadow-indigo-200 transition-all active:scale-[0.99]"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Open in Email App</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                )}

                {/* ════ TAB 3: LINKEDIN ════ */}
                {activeTab === 'linkedin' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <label className="font-bold text-slate-700">LinkedIn InMail / Message (Editable)</label>
                        <span className="text-[11px] text-slate-400">
                          {linkedinMsg.length} characters (recommended &lt; 800)
                        </span>
                      </div>
                      <textarea
                        rows={8}
                        value={linkedinMsg}
                        onChange={(e) => setLinkedinMsg(e.target.value)}
                        className="w-full p-3.5 rounded-xl border border-slate-300 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-2xs leading-relaxed"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2">
                      <div className="text-[11px] text-slate-500">
                        Paste directly into candidate's LinkedIn chat or InMail dialog.
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCopy(linkedinMsg, 'linkedin')}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 shadow-xs shadow-blue-200 transition-all active:scale-[0.99]"
                      >
                        {copiedType === 'linkedin' ? (
                          <>
                            <Check className="w-4 h-4 text-white" />
                            <span>Copied to Clipboard!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-4 h-4" />
                            <span>Copy InMail Text</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>All pitches include zero-bias, respectful language & verifiable credentials</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              Close
            </button>
          </div>

        </div>
      </div>
    </div>
  );
}

