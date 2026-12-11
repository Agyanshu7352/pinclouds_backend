'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Lock,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  MailWarning,
  Loader2,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, login, refreshUser } = useAuth();

  const isVerified = searchParams.get('verified') === 'true';
  const isRegistered = searchParams.get('registered') === 'true';
  const isSessionExpired = searchParams.get('session_expired') === 'true';
  const redirectTo = searchParams.get('redirect');
  const emailParam = searchParams.get('email') || '';

  const [email, setEmail] = useState(emailParam);
  const [password, setPassword] = useState('');
  const [needsCode, setNeedsCode] = useState(false);
  const [secondFactor, setSecondFactor] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    if (emailParam) {
      setEmail(emailParam);
    }
  }, [emailParam]);


  // If already authenticated, redirect immediately to correct dashboard
  useEffect(() => {
    if (!authLoading && user) {
      const isPlatformAdmin =
        user.role === 'platform_admin' ||
        user.accountType === 'PLATFORM_ADMIN';
      const isOrgAdmin =
        user.role === 'company_admin';

      let destination = isPlatformAdmin
        ? '/admin'
        : isOrgAdmin
        ? '/organization'
        : '/recruiter';

      if (redirectTo && !redirectTo.startsWith('//') && redirectTo !== '/login') {
        if (isPlatformAdmin && redirectTo.startsWith('/admin')) {
          destination = redirectTo;
        } else if (isOrgAdmin && redirectTo.startsWith('/organization')) {
          destination = redirectTo;
        } else if (!isPlatformAdmin && !isOrgAdmin && redirectTo.startsWith('/recruiter')) {
          destination = redirectTo;
        }
      }

      router.replace(destination);
    }
  }, [user, authLoading, redirectTo, router]);

  // Handle bfcache (Back/Forward Cache) restoration: re-verify auth state if navigated via browser back/forward
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        refreshUser();
      }
    };

    window.addEventListener('pageshow', handlePageShow);
    return () => window.removeEventListener('pageshow', handlePageShow);
  }, [refreshUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError('Please fill in both email and password.');
      return;
    }

    setLoading(true);
    setError(null);
    setUnverifiedEmail(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, secondFactor: secondFactor || undefined }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.error?.code === 'MFA_REQUIRED') setNeedsCode(true);
        if (data.error?.code === 'EMAIL_NOT_VERIFIED') {
          setUnverifiedEmail(email);
          router.push(
            `/verify-email?email=${encodeURIComponent(email)}&pending=true`
          );
          return;
        }
        throw new Error(
          data.error?.message ||
            data.error ||
            data.message ||
            'Authentication failed'
        );
      }

      // Determine the correct dashboard strictly based on authenticated role
      const userRole = data.user?.role;
      const accountType = data.user?.accountType;

      const isPlatformAdmin =
        userRole === 'platform_admin' || accountType === 'PLATFORM_ADMIN';
      const isOrgAdmin =
        userRole === 'company_admin' ||
        userRole === 'org_admin' ||
        userRole === 'ORG_ADMIN' ||
        accountType === 'ORGANIZATION';

      let destination = '/recruiter/search';

      if (isPlatformAdmin) {
        // Platform Admin ALWAYS navigates to /admin (or safe /admin/* sub-page if requested)
        if (redirectTo && redirectTo.startsWith('/admin') && !redirectTo.startsWith('//')) {
          destination = redirectTo;
        } else {
          destination = '/admin';
        }
      } else if (isOrgAdmin) {
        // Organization Admin ALWAYS navigates strictly to /organization (or safe /organization/* sub-page)
        if (redirectTo && redirectTo.startsWith('/organization') && !redirectTo.startsWith('//')) {
          destination = redirectTo;
        } else {
          destination = '/organization';
        }
      } else {
        // Individual / Recruiter navigates to /recruiter
        if (redirectTo && redirectTo.startsWith('/recruiter') && !redirectTo.startsWith('//')) {
          destination = redirectTo;
        } else {
          destination = '/recruiter';
        }
      }


      // Update centralized auth state and replace history entry
      login(data.user, destination);
    } catch (err: any) {
      setError(err.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  // If currently authenticated or checking initial session, show neutral loading state to prevent form flickering
  if (authLoading || user) {
    return (
      <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500 text-sm">
          <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
          <span>Verifying authentication status...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm">
        <div className="text-center mb-8">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Sign in to Pinclouds
          </h1>
          <p className="mt-2 text-xs sm:text-sm text-slate-500">
            Access your recruitment dashboard and search candidate profiles.
          </p>
        </div>

        {isRegistered && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm flex items-start gap-3 shadow-xs animate-in fade-in slide-in-from-top-2 duration-200">
            <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600 mt-0.5" />
            <div>
              <p className="font-bold text-emerald-900">Password set successfully!</p>
              <p className="text-xs text-emerald-700 mt-0.5">Your account has been activated. Please sign in with your email and new password.</p>
            </div>
          </div>
        )}


        {isVerified && (
          <div className="mb-6 p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>
              Email verified successfully! You can now sign in with your credentials.
            </span>
          </div>
        )}


        {isSessionExpired && (
          <div className="mb-6 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>Your session has expired. Please sign in again to continue.</span>
          </div>
        )}

        {unverifiedEmail && (
          <div className="mb-6 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex flex-col gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <MailWarning className="w-4 h-4 flex-shrink-0" />
              <span>Email Not Verified</span>
            </div>
            <span>
              Your account is pending verification. Please verify your email to log in.
            </span>
            <Link
              href={`/verify-email?email=${encodeURIComponent(unverifiedEmail)}&pending=true`}
              className="text-blue-600 hover:text-blue-700 font-semibold underline mt-1"
            >
              Go to Verification &amp; Resend Link →
            </Link>
          </div>
        )}

        {error && (
          <div className="mb-6 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Work Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              required
              autoComplete="username"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-700">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs text-blue-600 hover:text-blue-700 font-medium"
              >
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-300 pl-3.5 pr-10 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 focus:outline-none transition-colors"
                title={showPassword ? 'Hide password' : 'Show password'}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {needsCode && <label className="block">Authenticator or backup code
            <input autoFocus required autoComplete="one-time-code" maxLength={32} value={secondFactor} onChange={e => setSecondFactor(e.target.value)} className="block w-full border rounded p-2" />
          </label>}
          <button
            type="submit"
            disabled={loading}
            className="w-full mt-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? 'Authenticating...' : 'Sign In'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-100 text-center text-xs text-slate-500">
          Don&apos;t have an account?{' '}
          <Link
            href="/signup"
            className="font-semibold text-blue-600 hover:text-blue-700"
          >
            Sign up
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-slate-500">
          Loading...
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  );
}
