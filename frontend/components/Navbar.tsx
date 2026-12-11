'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { 
  Search, 
  Sparkles, 
  LogOut, 
  Menu, 
  X,
  Building,
  UserCircle,
  LayoutDashboard,
  ChevronDown
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, logout, refreshUser } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [switchingOrg, setSwitchingOrg] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close user dropdown when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setUserMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setUserMenuOpen(false);
      }
    };

    if (userMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [userMenuOpen]);

  const handleLogout = async () => {
    setUserMenuOpen(false);
    await logout();
  };

  const handleSwitchOrg = async (organizationId: string) => {
    if (!organizationId) return;
    setSwitchingOrg(true);
    try {
      const res = await fetch('/api/auth/switch-organization', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ organizationId }),
      });
      if (res.ok) {
        await refreshUser();
        window.location.reload();
      }
    } catch {
      setSwitchingOrg(false);
    }
  };

  const isPlatformAdmin =
    Boolean(user &&
    (user.role === 'platform_admin' || user.accountType === 'PLATFORM_ADMIN'));

  const isOrgAdmin =
    Boolean(user &&
    !isPlatformAdmin &&
    (user.role === 'company_admin' ||
      user.accountType === 'ORGANIZATION' ||
      user.activeOrganization?.id));

  // Determine Dashboard destination according to user role
  const dashboardUrl = isPlatformAdmin
    ? '/admin'
    : isOrgAdmin
      ? '/organization'
      : '/recruiter';

  const getRoleBadge = () => {
    if (isPlatformAdmin) {
      return { label: 'Platform Admin', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (user?.role === 'company_admin' || user?.accountType === 'ORGANIZATION') {
      return { label: 'Organization', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    }
    return { label: 'Individual / Recruiter', color: 'bg-blue-50 text-blue-700 border-blue-200' };
  };

  const roleBadge = getRoleBadge();

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-white/95 backdrop-blur-md">
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        
        {/* Brand Logo (Links to Home) */}
        <Link href="/" className="flex items-center gap-2.5">
          <img src="/logo.png" alt="Pinclouds" className="h-12 w-auto object-contain" />
        </Link>

        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-1">
          {/* CV vs JD Match */}
          <Link
            href="/compare"
            className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 ${
              pathname.startsWith('/compare')
                ? 'text-blue-600 bg-blue-50'
                : 'text-slate-700 hover:text-blue-600 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-4 h-4 text-blue-500" />
            CV vs JD Match
          </Link>

          {/* Shown only to logged-in users */}
          {user && (
            <Link
              href={isPlatformAdmin ? '/admin/candidates' : '/recruiter/search'}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                pathname.startsWith('/recruiter') || pathname === '/admin/candidates'
                  ? 'text-blue-600 bg-blue-50'
                  : 'text-slate-700 hover:text-blue-600 hover:bg-slate-50'
              }`}
            >
              <Search className="w-4 h-4 text-slate-500" />
              Candidate Search
            </Link>
          )}

          {/* Shown for Organization Members / Admins */}
          {isOrgAdmin && (
            <Link
              href={isPlatformAdmin ? '/admin/organizations' : '/organization'}
              className={`px-3.5 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-1.5 ${
                pathname.startsWith('/organization') || pathname === '/admin/organizations'
                  ? 'text-indigo-600 bg-indigo-50 font-bold'
                  : 'text-slate-700 hover:text-indigo-600 hover:bg-slate-50'
              }`}
            >
              <Building className="w-4 h-4 text-indigo-600" />
              Organizer Hub
            </Link>
          )}
        </nav>

        {/* User Account / Auth Actions */}
        <div className="hidden md:flex items-center gap-3">
          {loading ? (
            <div className="h-9 w-28 bg-slate-100 rounded-full animate-pulse" />
          ) : user ? (
            /* Logged-In State: Face Icon Dropdown */
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 p-1.5 pr-3 rounded-full border border-slate-200 hover:border-slate-300 hover:bg-slate-50 transition-all focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                aria-expanded={userMenuOpen}
                aria-haspopup="true"
                aria-label="User profile and menu"
              >
                {/* Face Icon Avatar */}
                <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-bold shadow-sm">
                  <UserCircle className="w-6 h-6 text-blue-600" />
                </div>
                <div className="text-left hidden lg:block max-w-[130px]">
                  <p className="text-xs font-semibold text-slate-800 truncate leading-tight">
                    {user.displayName || user.name || 'Account'}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate leading-tight">
                    {user.activeOrganization?.name || roleBadge.label}
                  </p>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${userMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* Profile Dropdown Menu */}
              {userMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
                  {/* User Profile Header */}
                  <div className="px-4 py-3 border-b border-slate-100">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-md">
                        <UserCircle className="w-7 h-7" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {user.displayName || user.name || 'User'}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {user.email}
                        </p>
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-1.5 flex-wrap">
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold border ${roleBadge.color}`}>
                        {roleBadge.label}
                      </span>
                      {user.activeOrganization?.name && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold bg-slate-100 text-slate-600 border border-slate-200 truncate max-w-[140px]">
                          {user.activeOrganization.name}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Multi-Organization Switcher if applicable */}
                  {user.memberships && user.memberships.length > 1 && (
                    <div className="px-4 py-2 border-b border-slate-100 bg-slate-50/60">
                      <label className="text-[11px] font-medium text-slate-500 flex items-center gap-1 mb-1.5">
                        <Building className="w-3 h-3 text-slate-400" /> Switch Organization
                      </label>
                      <select
                        disabled={switchingOrg}
                        value={user.activeOrganization?.id || ''}
                        onChange={(e) => handleSwitchOrg(e.target.value)}
                        className="w-full text-xs rounded-lg border border-slate-200 py-1.5 px-2 font-medium bg-white text-slate-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        {user.memberships.map((m: any) => (
                          <option key={m.organizationId} value={m.organizationId}>
                            {m.name} ({m.role === 'ORG_ADMIN' ? 'Admin' : 'Member'})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Dropdown Options */}
                  <div className="py-1">
                    {/* Dashboard Option */}
                    <Link
                      href={dashboardUrl}
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-3 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                    >
                      <div className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                        <LayoutDashboard className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-slate-900 font-semibold">Dashboard</div>
                        <div className="text-[11px] text-slate-400 font-normal">
                          {isPlatformAdmin
                            ? 'Platform Admin Console'
                            : isOrgAdmin
                              ? 'Organizer Dashboard'
                              : 'Recruiter & Candidates'}
                        </div>
                      </div>
                    </Link>
                  </div>

                  {/* Logout Action */}
                  <div className="border-t border-slate-100 pt-1">
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full flex items-center gap-3 px-4 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <div className="w-7 h-7 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                        <LogOut className="w-4 h-4" />
                      </div>
                      <span className="text-sm font-semibold">Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Logged-Out State: Sign In and Get Started Buttons */
            <div className="flex items-center gap-2.5">
              <Link
                href="/login"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-slate-700 hover:text-blue-600 hover:bg-slate-50 rounded-xl transition-all"
              >
                Sign In
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center justify-center px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm hover:shadow transition-all"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>

        {/* Mobile menu button */}
        <div className="flex md:hidden items-center">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 text-gray-600 hover:text-gray-900 rounded-lg"
            aria-label="Toggle mobile menu"
          >
            {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
      </div>

      {/* Mobile dropdown menu */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t px-4 pt-2 pb-4 space-y-2 bg-white shadow-lg">
          <Link
            href="/compare"
            onClick={() => setMobileMenuOpen(false)}
            className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            CV vs JD Match
          </Link>
          {user && (
            <Link
              href={isPlatformAdmin ? '/admin/candidates' : '/recruiter/search'}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Candidate Search
            </Link>
          )}
          {isOrgAdmin && (
            <Link
              href={isPlatformAdmin ? '/admin/organizations' : '/organization'}
              onClick={() => setMobileMenuOpen(false)}
              className="block px-3 py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Organizer Hub
            </Link>
          )}

          {/* Mobile Auth Actions */}
          <div className="pt-2 border-t border-slate-100">
            {loading ? (
              <div className="h-9 bg-slate-100 rounded-xl animate-pulse" />
            ) : user ? (
              <div className="space-y-2">
                {/* Mobile User Card */}
                <div className="flex items-center gap-3 px-3 py-2.5 bg-slate-50 rounded-xl">
                  <div className="w-10 h-10 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center font-bold shadow-sm">
                    <UserCircle className="w-7 h-7" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {user.displayName || user.name || 'User'}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{user.email}</p>
                    <span className={`inline-block mt-1 text-[10px] px-2 py-0.5 rounded-full font-semibold border ${roleBadge.color}`}>
                      {roleBadge.label}
                    </span>
                  </div>
                </div>

                {/* Mobile Dashboard Link */}
                <Link
                  href={dashboardUrl}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-slate-800 hover:bg-blue-50 hover:text-blue-600 transition-colors"
                >
                  <LayoutDashboard className="w-4 h-4 text-blue-600" />
                  <span>Dashboard</span>
                </Link>

                {/* Mobile Logout Button */}
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log Out</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-2 pt-1">
                <Link
                  href="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-center px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 border border-slate-200 hover:bg-slate-50 transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block text-center px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 transition-colors shadow-sm"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
