'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Users,
  FileText,
  UserCheck,
  Building,
  Plus,
  ArrowRight,
  Clock,
  Tag,
  Search,
  Lock,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Briefcase
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { RecruiterNote, OrganizationMember } from '@/lib/types/cv';
import { OrgMemberWorkspace } from '@/components/organization/OrgMemberWorkspace';

export default function OrganizationDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState({
    totalMembers: 0,
    totalNotes: 0,
    notesByMe: 0,
    candidatesEvaluated: 0,
  });
  const [recentNotes, setRecentNotes] = useState<RecruiterNote[]>([]);
  const [recentMembers, setRecentMembers] = useState<OrganizationMember[]>([]);

  const isOrgAdmin =
    user?.role === 'company_admin' ||
    user?.memberships?.some((m) => m.role === 'ORG_ADMIN');

  const loadDashboardData = async () => {
    setLoading(true);
    try {
      const [statsRes, notesRes, membersRes] = await Promise.all([
        fetch('/api/organization/stats'),
        fetch('/api/organization/notes?limit=5'),
        fetch('/api/organization/members'),
      ]);

      if (statsRes.ok) {
        const sData = await statsRes.json();
        if (sData.metrics) {
          setMetrics({
            totalMembers: sData.metrics.totalMembers || 0,
            totalNotes: sData.metrics.totalNotes || 0,
            notesByMe: sData.metrics.notesByMe || 0,
            candidatesEvaluated: sData.metrics.candidatesEvaluated || 0,
          });
        }
      }

      if (notesRes.ok) {
        const nData = await notesRes.json();
        setRecentNotes((nData.notes || []).slice(0, 5));
      }

      if (membersRes.ok) {
        const mData = await membersRes.json();
        setRecentMembers((mData.members || []).slice(0, 5));
      }
    } catch (err) {
      console.error('Failed to load organizer dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOrgAdmin) loadDashboardData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOrgAdmin]);

  if (!authLoading && user && !isOrgAdmin) {
    return <OrgMemberWorkspace user={user} />;
  }

  const employeeNotesCount = Math.max(0, metrics.totalNotes - metrics.notesByMe);

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      
      {/* Executive Welcome Hero Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute right-32 bottom-0 translate-y-12 w-64 h-64 bg-blue-500/15 rounded-full blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-200 text-xs font-semibold backdrop-blur-md border border-indigo-400/20">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-300" />
              Organizer Executive Command Center
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              Welcome, {user?.displayName || 'Organization Admin'}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Supervise your company's recruitment pipeline. Review candidate evaluations logged by team members, oversee employee IDs, and maintain private internal screening notes.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <Link
              href="/organization/notes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-slate-900 hover:bg-slate-100 font-bold text-xs shadow-md transition-colors"
            >
              <FileText className="w-4 h-4 text-indigo-600" />
              <span>Manage All Notes</span>
            </Link>

            <Link
              href="/organization/members"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-600 text-white font-bold text-xs border border-indigo-400/30 shadow-md transition-colors"
            >
              <Users className="w-4 h-4" />
              <span>Employees & IDs</span>
            </Link>
          </div>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        
        {/* Metric 1: Total Employees */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Active Employees</span>
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">{loading ? '...' : metrics.totalMembers}</span>
            <span className="text-xs text-slate-500 font-semibold">team members</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">With Active Employee ID</span>
            <Link href="/organization/members" className="font-bold text-indigo-600 hover:underline inline-flex items-center gap-0.5">
              <span>View All</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Metric 2: Total Private Notes */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Company Notes</span>
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">{loading ? '...' : metrics.totalNotes}</span>
            <span className="text-xs text-slate-500 font-semibold">evaluations logged</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">{employeeNotesCount} by employees, {metrics.notesByMe} by you</span>
            <Link href="/organization/notes" className="font-bold text-blue-600 hover:underline inline-flex items-center gap-0.5">
              <span>Manage</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Metric 3: Candidates Evaluated */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Candidates Screened</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-black text-slate-900">{loading ? '...' : metrics.candidatesEvaluated}</span>
            <span className="text-xs text-slate-500 font-semibold">profiles reviewed</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Internal company notes</span>
            <Link href="/recruiter/search" className="font-bold text-emerald-600 hover:underline inline-flex items-center gap-0.5">
              <span>Search CVs</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        {/* Metric 4: Screening Privacy & Security */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs hover:shadow-md transition-shadow">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">Privacy Scope</span>
            <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center font-bold">
              <Lock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-1.5">
            <span className="text-xl font-bold text-purple-900">Tenant Isolated</span>
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Hidden from external recruiters</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
          </div>
        </div>

      </div>

      {/* Main Two-Column Interactive Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column (2 Cols): Recent Private Notes Written By Team */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-extrabold text-slate-900">
                Recent Private Notes Activity
              </h3>
              <p className="text-xs text-slate-500">
                Real-time internal feedback logged by your recruiters and yourself
              </p>
            </div>
            <Link
              href="/organization/notes"
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
            >
              <span>View All Notes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {loading ? (
            <div className="py-20 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200 p-8">
              Loading recent notes activity...
            </div>
          ) : recentNotes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
              <FileText className="w-10 h-10 text-slate-300 mx-auto" />
              <h4 className="font-bold text-slate-800 text-sm">No notes written yet</h4>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Start evaluating candidates by adding private screening notes, salary remarks, or interview feedback.
              </p>
              <Link
                href="/organization/notes?action=new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold text-xs"
              >
                <Plus className="w-3.5 h-3.5" /> Write First Note
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {recentNotes.map((note) => {
                const isByMe = note.author_user_id === user?.id || note.author_role === 'ORG_ADMIN';
                return (
                  <div
                    key={note.id}
                    className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs hover:border-indigo-300 hover:shadow-sm transition-all space-y-3"
                  >
                    {/* Header: Candidate Info & Author Tag */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                      <div>
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/recruiter/cvs/${note.cv_id}`}
                            className="font-bold text-slate-900 text-sm hover:text-blue-600 inline-flex items-center gap-1"
                          >
                            <span>{note.candidate_name || 'Candidate Profile'}</span>
                            <ExternalLink className="w-3 h-3 text-slate-400" />
                          </Link>
                          {note.candidate_role && (
                            <span className="text-xs text-blue-600 font-semibold bg-blue-50 px-2 py-0.5 rounded-md">
                              {note.candidate_role}
                            </span>
                          )}
                        </div>
                        {note.candidate_company && (
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Company: {note.candidate_company} {note.candidate_city ? `• ${note.candidate_city}` : ''}
                          </p>
                        )}
                      </div>

                      {/* Author badge */}
                      <div className="flex items-center gap-1.5 self-start sm:self-auto">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                            isByMe
                              ? 'bg-purple-50 text-purple-700 border-purple-200'
                              : 'bg-slate-100 text-slate-700 border-slate-200'
                          }`}
                        >
                          {isByMe ? '👤 You (Organizer)' : `✍️ ${note.author_name || 'Employee'}`}
                        </span>
                        <span className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(note.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                      </div>
                    </div>

                    {/* Note Content */}
                    <p className="text-xs sm:text-sm text-slate-700 font-normal leading-relaxed whitespace-pre-wrap">
                      {note.note_text}
                    </p>

                    {/* Tags & Action Row */}
                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {note.tags && note.tags.map((t, idx) => (
                          <span
                            key={idx}
                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold border border-slate-200"
                          >
                            {t}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <Link
                          href={`/organization/notes?search=${encodeURIComponent(note.candidate_name || '')}`}
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800"
                        >
                          Manage in Notes Suite →
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column (1 Col): Employee Directory & ID Quick Panel */}
        <div className="space-y-6">
          
          {/* Card: Team Members & Employee IDs */}
          <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-extrabold text-slate-900">
                  Employee IDs & Roster
                </h3>
              </div>
              <Link
                href="/organization/members"
                className="text-xs font-bold text-indigo-600 hover:text-indigo-800"
              >
                Manage All
              </Link>
            </div>

            <p className="text-xs text-slate-500">
              Assigned employee IDs for your organization's recruitment team.
            </p>

            <div className="space-y-3">
              {recentMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between p-3 rounded-xl bg-slate-50/80 border border-slate-100 hover:border-slate-200 transition-colors"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-md">
                        {member.employee_id}
                      </span>
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {member.display_name}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {member.job_title || member.department || 'Recruiter'}
                    </p>
                  </div>

                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold flex-shrink-0 ${
                      member.role === 'ORG_ADMIN'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {member.role === 'ORG_ADMIN' ? 'Admin' : 'Recruiter'}
                  </span>
                </div>
              ))}
            </div>

            <Link
              href="/organization/members?action=create"
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs transition-colors shadow-2xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create / Provision Employee ID</span>
            </Link>
          </div>

          {/* Quick Help Card */}
          <div className="bg-gradient-to-tr from-indigo-50 to-blue-50 rounded-2xl border border-indigo-100 p-5 space-y-2.5 text-xs text-indigo-900">
            <div className="flex items-center gap-2 font-bold text-indigo-950">
              <Sparkles className="w-4 h-4 text-indigo-600" />
              <span>Organizer Best Practices</span>
            </div>
            <p className="text-[11px] leading-relaxed text-indigo-800">
              • All private notes written by your employees are visible to you as the Organization Admin.
              <br />
              • Each employee has an official Employee ID (e.g., EMP-1001) that tags their screening feedback.
              <br />
              • Notes remain 100% confidential within your company tenant.
            </p>
          </div>

        </div>

      </div>

    </div>
  );
}

