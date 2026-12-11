'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  FileText,
  Users,
  Search,
  Building2,
  ShieldCheck,
  Plus,
  Sparkles,
  ArrowRight,
  ExternalLink,
  Lock,
  ChevronRight,
  TrendingUp,
  Layers
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';

export default function OrganizationLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading } = useAuth();
  const [orgStats, setOrgStats] = useState<{ totalMembers: number; totalNotes: number } | null>(null);

  // Enforce role-based access for Organization workspace
  useEffect(() => {
    if (!loading) {
      if (!user) {
        router.replace('/login');
      } else if (user.role === 'platform_admin' || user.accountType === 'PLATFORM_ADMIN') {
        router.replace('/admin');
      } else if (user.accountType === 'INDIVIDUAL' && !user.activeOrganization?.id) {
        router.replace('/recruiter/search');
      }
    }
  }, [user, loading, router]);

  useEffect(() => {
    fetch('/api/organization/stats')
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.metrics) {
          setOrgStats({
            totalMembers: data.metrics.totalMembers,
            totalNotes: data.metrics.totalNotes,
          });
        }
      })
      .catch(() => {});
  }, [pathname]);

  const orgName = user?.activeOrganization?.name || 'Pinclouds Enterprise';
  const isOrgAdmin =
    user?.role === 'company_admin' ||
    user?.memberships?.some((m) => m.role === 'ORG_ADMIN');

  const roleName = isOrgAdmin ? 'Organization Admin' : 'Team Recruiter';

  const navItems = isOrgAdmin
    ? [
        {
          href: '/organization',
          label: 'Dashboard Overview',
          description: 'Analytics & Pipeline Stream',
          icon: LayoutDashboard,
          active: pathname === '/organization',
          badge: null,
        },
        {
          href: '/organization/notes',
          label: 'Private Notes Hub',
          description: 'Team evaluations & feedback',
          icon: FileText,
          active: pathname.startsWith('/organization/notes'),
          badge: orgStats?.totalNotes !== undefined ? `${orgStats.totalNotes}` : null,
        },
        {
          href: '/organization/members',
          label: 'Employees & Team IDs',
          description: 'Directory & EMP-ID generator',
          icon: Users,
          active: pathname.startsWith('/organization/members'),
          badge: orgStats?.totalMembers !== undefined ? `${orgStats.totalMembers}` : null,
        },
        {
          href: '/recruiter/search',
          label: 'Candidate Search Engine',
          description: 'Talent discovery repository',
          icon: Search,
          active: false,
          badge: 'Talent',
          isExternal: true,
        },
      ]
    : [
        {
          href: '/organization',
          label: 'Recruiter Workspace',
          description: 'Sourcing, notes & outreach',
          icon: LayoutDashboard,
          active: pathname === '/organization',
          badge: null,
        },
        {
          href: '/recruiter/search',
          label: 'Candidate Search Engine',
          description: 'Talent discovery repository',
          icon: Search,
          active: false,
          badge: 'Talent',
          isExternal: true,
        },
        {
          href: '/organization/notes',
          label: 'Team Notes Hub',
          description: 'Shared evaluations & feedback',
          icon: FileText,
          active: pathname.startsWith('/organization/notes'),
          badge: orgStats?.totalNotes !== undefined ? `${orgStats.totalNotes}` : null,
        },
      ];

  if (loading || !user || user.role === 'platform_admin' || user.accountType === 'PLATFORM_ADMIN') {
    return (
      <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3 text-slate-500 text-sm">
          <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          <span>Routing to authorized dashboard...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-slate-50/70">
      
      {/* Top Mobile Tab Bar (Visible on mobile/tablet screens only) */}
      <div className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 sticky top-16 z-30 shadow-2xs">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center font-bold text-xs">
              <Building2 className="w-4 h-4" />
            </div>
            <span className="font-bold text-slate-900 text-sm truncate max-w-[180px]">{orgName}</span>
          </div>
          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-full border border-indigo-200">
            {roleName}
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pt-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  item.active
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badge && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    item.active ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-700'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Main Container - Left-Right Layout */}
      <div className="max-w-8xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          
          {/* ======================================================== */}
          {/* LEFT PANEL: Navigation Tabs & Options Sidebar           */}
          {/* ======================================================== */}
          <aside className="hidden lg:flex flex-col w-72 sm:w-80 flex-shrink-0 sticky top-20 space-y-4">
            
            {/* Organization Identity Card */}
            <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 via-indigo-700 to-blue-600 text-white flex items-center justify-center font-bold shadow-md shadow-indigo-200 flex-shrink-0">
                  <Building2 className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-extrabold text-slate-900 truncate">
                      {orgName}
                    </h2>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                      <ShieldCheck className="w-3 h-3 text-indigo-600" />
                      Verified
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium truncate">
                      {roleName}
                    </span>
                  </div>
                </div>
              </div>

              {/* Quick Action Shortcut Buttons */}
              <div className="grid grid-cols-1 gap-2 pt-2 border-t border-slate-100">
                <Link
                  href="/organization/notes?action=new"
                  className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-blue-50/80 hover:bg-blue-100/90 text-blue-700 text-xs font-bold transition-all border border-blue-200/60 shadow-2xs group"
                >
                  <span className="flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-blue-600" />
                    Write Private Note
                  </span>
                  <Plus className="w-3.5 h-3.5 text-blue-500 group-hover:rotate-90 transition-transform" />
                </Link>

                {isOrgAdmin ? (
                  <Link
                    href="/organization/members?action=create"
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-all shadow-sm shadow-indigo-200 group"
                  >
                    <span className="flex items-center gap-2">
                      <Users className="w-3.5 h-3.5 text-indigo-200" />
                      Create Employee ID
                    </span>
                    <Plus className="w-3.5 h-3.5 text-indigo-200 group-hover:rotate-90 transition-transform" />
                  </Link>
                ) : (
                  <Link
                    href="/recruiter/search"
                    className="w-full inline-flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-indigo-50/80 hover:bg-indigo-100/90 text-indigo-700 text-xs font-bold transition-all border border-indigo-200/60 shadow-2xs group"
                  >
                    <span className="flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 text-indigo-600" />
                      Candidate Search
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-indigo-500 group-hover:translate-x-0.5 transition-transform" />
                  </Link>
                )}
              </div>
            </div>

            {/* Navigation Options Menu (Left Tabs) */}
            <nav className="bg-white rounded-2xl border border-slate-200/90 p-3 shadow-2xs space-y-1">
              <div className="px-3 py-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                Workspace Modules
              </div>

              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center justify-between p-3 rounded-xl transition-all group ${
                      item.active
                        ? 'bg-indigo-50/80 text-indigo-900 border border-indigo-200/80 shadow-2xs'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-colors ${
                        item.active
                          ? 'bg-indigo-600 text-white shadow-2xs shadow-indigo-300'
                          : 'bg-slate-100 text-slate-500 group-hover:bg-slate-200 group-hover:text-slate-800'
                      }`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 text-left">
                        <div className={`text-xs font-bold truncate ${
                          item.active ? 'text-indigo-950 font-extrabold' : 'text-slate-800'
                        }`}>
                          {item.label}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {item.description}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      {item.badge && (
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                          item.active
                            ? 'bg-indigo-200/80 text-indigo-900'
                            : 'bg-slate-100 text-slate-600 group-hover:bg-slate-200'
                        }`}>
                          {item.badge}
                        </span>
                      )}
                      <ChevronRight className={`w-3.5 h-3.5 transition-transform ${
                        item.active ? 'text-indigo-600 translate-x-0.5' : 'text-slate-300 group-hover:text-slate-500'
                      }`} />
                    </div>
                  </Link>
                );
              })}
            </nav>

            {/* Privacy & Encryption Security Badge */}
            <div className="bg-gradient-to-br from-slate-900 to-indigo-950 rounded-2xl p-4 text-white shadow-sm space-y-2">
              <div className="flex items-center gap-2 text-indigo-300 text-xs font-bold">
                <Lock className="w-3.5 h-3.5 text-indigo-400" />
                <span>Isolated Team Privacy</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                All notes and candidate ratings written by your organization are strictly private and never shared with candidates or other companies.
              </p>
            </div>

          </aside>

          {/* ======================================================== */}
          {/* RIGHT PANEL: Details Page / Active Content View          */}
          {/* ======================================================== */}
          <main className="flex-1 w-full min-w-0">
            {children}
          </main>

        </div>
      </div>

    </div>
  );
}
