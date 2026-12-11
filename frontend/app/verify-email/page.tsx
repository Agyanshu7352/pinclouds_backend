'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';

function VerifyEmailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get('token');
  const emailParam = searchParams.get('email');
  const isPending = searchParams.get('pending') === 'true';

  const [loading, setLoading] = useState(Boolean(token));
  const [success, setSuccess] = useState(false);
  const [alreadyVerified, setAlreadyVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Resend state
  const [resendEmail, setResendEmail] = useState(emailParam || '');
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  // Auto-verify when token is in URL
  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading(true);

    fetch('/api/auth/verify-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));

        const isAlready = Boolean(
          data.alreadyVerified ||
          data.error?.message?.toLowerCase().includes('already verified') ||
          data.message?.toLowerCase().includes('already verified')
        );

        if (data.success || isAlready) {
          setSuccess(true);
          setAlreadyVerified(isAlready);
          setLoading(false);
          // Auto-redirect to login with verified flag after 2 seconds
          setTimeout(() => {
            router.push('/login?verified=true');
          }, 2000);
        } else {
          setError(
            data.error?.message || data.message || 'Verification failed'
          );
          setLoading(false);
        }
      })
      .catch((err) => {
        setError(err.message || 'Verification request failed');
        setLoading(false);
      });
  }, [token, router]);

  const handleResend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetEmail = resendEmail.trim() || emailParam?.trim();
    if (!targetEmail) return;

    setResendLoading(true);
    try {
      await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: targetEmail }),
      });
      setResendSuccess(true);
    } catch {
      setResendSuccess(true); // Always display success to prevent email enumeration
    } finally {
      setResendLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center">
        {loading && (
          <div>
            <Loader2 className="w-10 h-10 text-blue-600 animate-spin mx-auto mb-4" />
            <h1 className="text-xl font-bold text-slate-900">
              Verifying your email...
            </h1>
            <p className="mt-2 text-xs text-slate-500">
              Please wait while we confirm your verification link.
            </p>
          </div>
        )}

        {!loading && success && (
          <div>
            <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              {alreadyVerified ? 'Email Already Verified!' : 'Email Verified!'}
            </h1>
            <p className="mt-2 text-xs text-slate-600">
              {alreadyVerified
                ? 'Your account is already verified and ready to use. Redirecting to login...'
                : 'Your account is now active and ready to use. Redirecting to login in 3 seconds...'}
            </p>
            <div className="mt-6">
              <Link
                href="/login?verified=true"
                className="inline-flex items-center justify-center gap-2 w-full px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-all"
              >
                Sign In Now
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}

        {!loading && !success && (
          <div>
            <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto mb-4">
              <Mail className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-slate-900">
              {isPending
                ? 'Email Verification Required'
                : error
                  ? 'Verification Link Expired or Invalid'
                  : 'Verify Your Email'}
            </h1>
            <p className="mt-2 text-xs text-slate-600 leading-relaxed">
              {isPending
                ? 'You must verify your email before logging in. You can request a fresh verification link below.'
                : error ||
                  'Enter your email below to request a new verification link.'}
            </p>

            {resendSuccess ? (
              <div className="mt-6 p-4 bg-emerald-50 text-emerald-700 rounded-xl text-xs flex flex-col gap-2">
                <div className="font-semibold flex items-center justify-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  Verification Link Sent!
                </div>
                <span>
                  We&apos;ve sent a new verification link to{' '}
                  <strong>{resendEmail || emailParam}</strong>. Please check
                  your inbox.
                </span>
              </div>
            ) : (
              <form
                onSubmit={handleResend}
                className="mt-6 space-y-3 text-left"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email address
                  </label>
                  <input
                    type="email"
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="name@company.com"
                    required
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resendLoading}
                  className="w-full py-2.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-all disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  {resendLoading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Sending Verification Email...
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4" />
                      Resend Verification Email
                    </>
                  )}
                </button>
              </form>
            )}

            <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
              <Link
                href="/login"
                className="font-semibold text-blue-600 hover:text-blue-700"
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-sm text-slate-500">Loading...</div>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
