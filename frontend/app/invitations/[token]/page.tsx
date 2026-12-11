'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Loader2,
  UserCheck,
  Eye,
  EyeOff,
  ShieldCheck,
  Lock
} from 'lucide-react';

interface InvitationDetails {
  id: string;
  email: string;
  displayName: string;
  role: string;
  organizationId: string;
  organizationName: string;
  inviterName?: string;
  expiresAt?: string;
}

export default function AcceptInvitationPage() {
  const params = useParams();
  const router = useRouter();
  const token = params.token as string;

  const [currentUser, setCurrentUser] = useState<any>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [invitation, setInvitation] = useState<InvitationDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(true);
  const [detailsError, setDetailsError] = useState<string | null>(null);

  // New user password fields (Name input completely removed per requirements)
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    // 1. Check if user is already logged in
    fetch('/api/auth/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.authenticated && data.user) {
          setCurrentUser(data.user);
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));

    // 2. Fetch invitation details using the token
    if (token) {
      fetch(`/api/invitations/${token}`)
        .then(async (res) => {
          const data = await res.json();
          if (res.ok) {
            setInvitation(data);
          } else {
            setDetailsError(data.error?.message || data.message || 'Invitation is invalid or has expired');
          }
        })
        .catch((err) => {
          setDetailsError(err.message || 'Failed to verify invitation link');
        })
        .finally(() => setLoadingDetails(false));
    } else {
      setLoadingDetails(false);
      setDetailsError('Missing invitation token');
    }
  }, [token]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentUser) {
      if (!password) {
        setError('Please choose a password to secure your account.');
        return;
      }
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/invitations/${token}/accept`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // The name is strictly preserved from the admin-assigned invitation record
          displayName: currentUser ? undefined : invitation?.displayName,
          password: currentUser ? undefined : password,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || data.message || 'Failed to accept invitation');
      }

      setSuccess(true);
      const targetEmail = invitation?.email || '';
      router.replace(`/login?email=${encodeURIComponent(targetEmail)}&registered=true`);
    } catch (err: any) {
      setError(err.message || 'Failed to accept invitation');
    } finally {
      setLoading(false);
    }

  };

  if (checkingAuth || loadingDetails) {
    return (
      <div className="min-h-[calc(100vh-8rem)] flex flex-col items-center justify-center p-8 space-y-3">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin" />
        <p className="text-xs text-slate-500 font-medium">Verifying invitation credentials...</p>
      </div>
    );
  }

  // Error state if token is invalid or expired
  if (detailsError) {
    return (
      <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Invitation Link Invalid or Expired</h1>
            <p className="mt-2 text-xs text-slate-500 leading-relaxed">
              {detailsError}. Please contact your organization administrator to request a new invitation.
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
          >
            Back to Sign In
          </Link>
        </div>
      </div>
    );
  }

  const assignedName = invitation?.displayName || 'Team Member';
  const assignedEmail = invitation?.email || '';
  const orgName = invitation?.organizationName || 'Your Organization';
  const roleLabel = invitation?.role === 'ORG_ADMIN' ? 'Team Administrator' : 'Recruiter';

  if (success) {
    return (
      <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-sm text-center space-y-5 animate-in fade-in duration-200">
          <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto shadow-xs border border-emerald-100">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-black text-slate-900 tracking-tight">Password Set Successfully!</h1>
            <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
              Your account has been activated and linked to <span className="font-semibold text-slate-800">{orgName}</span>. You can now sign in with your email and new password.
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 text-left text-xs space-y-1">
            <div className="text-[10px] uppercase font-bold text-slate-400">Account Credentials</div>
            <div className="font-bold text-slate-800">{assignedName}</div>
            <div className="text-slate-500">{assignedEmail} • <span className="text-blue-600 font-semibold">{roleLabel}</span></div>
          </div>
          
          <div className="pt-2">
            <Link
              href={`/login?email=${encodeURIComponent(assignedEmail)}&registered=true`}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-sm transition-all"
            >
              <span>Back to Sign In</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (

    <div className="min-h-[calc(100vh-8rem)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
            <Building2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-black text-slate-900 tracking-tight">Join {orgName}</h1>
          <p className="mt-1.5 text-xs text-slate-500">
            You've been invited by <span className="font-semibold text-slate-700">{invitation?.inviterName || 'your team admin'}</span> to join as a <span className="font-semibold text-blue-600">{roleLabel}</span>.
          </p>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Member Profile Confirmation Card (Name pre-assigned by organization admin) */}
        <div className="mb-5 p-4 bg-slate-50 rounded-xl border border-slate-200 text-left space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Team Member Account</span>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              <ShieldCheck className="w-3 h-3 text-emerald-600" /> Pre-Verified
            </span>
          </div>
          <div className="text-base font-extrabold text-slate-900 pt-0.5">
            {assignedName}
          </div>
          <div className="text-xs text-slate-500 font-medium">
            {assignedEmail} • <span className="text-blue-600 font-semibold">{roleLabel}</span>
          </div>
        </div>

        {currentUser ? (
          /* Case B: Already has account and logged in */
          <form onSubmit={handleAccept} className="space-y-4">
            <div className="p-3.5 bg-blue-50/60 rounded-xl border border-blue-100 text-left">
              <div className="text-xs text-blue-900 font-medium">Currently logged in as</div>
              <div className="text-sm font-bold text-blue-950">{currentUser.displayName || currentUser.name}</div>
              <div className="text-xs text-blue-700">{currentUser.email}</div>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed text-left">
              Clicking below will connect your account with <span className="font-semibold text-slate-800">{orgName}</span>.
            </p>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-all disabled:opacity-50"
            >
              {loading ? 'Joining organization...' : 'Accept & Join Team'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        ) : (
          /* Case A: New user setting password only (NO name input) */
          <form onSubmit={handleAccept} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Create Password</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  required
                  autoFocus
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm Password</label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  required
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm shadow-sm transition-all disabled:opacity-50"
            >
              <Lock className="w-4 h-4" />
              <span>{loading ? 'Setting up account...' : 'Set Password & Join Team'}</span>
            </button>
          </form>
        )}

      </div>
    </div>
  );
}
