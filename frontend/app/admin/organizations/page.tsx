'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { 
  Building2, 
  Users, 
  Search, 
  RefreshCw, 
  ShieldCheck, 
  CheckCircle2, 
  AlertCircle, 
  Calendar, 
  ArrowRight,
  ExternalLink,
  XCircle,
  Building,
  Mail,
  UserCheck
} from 'lucide-react';
import { formatDate } from '@/lib/utils';

interface OrgRecord {
  id: string;
  name: string;
  slug: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED';
  memberCount: number;
  createdBy?: string;
  createdAt: string;
}

export default function AdminOrganizationsPage() {
  const [organizations, setOrganizations] = useState<OrgRecord[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPENDED' | 'DISABLED'>('ALL');
  const [selectedOrg, setSelectedOrg] = useState<OrgRecord | null>(null);
  const [orgMembers, setOrgMembers] = useState<any[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);

  const fetchOrganizations = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (statusFilter !== 'ALL') params.set('status', statusFilter);
    params.set('page', '1');
    params.set('limit', '50');

    fetch(`/api/admin/organizations?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.organizations) {
          setOrganizations(data.organizations);
          setTotal(data.pagination?.total || data.organizations.length);
        } else {
          setOrganizations([]);
          setTotal(0);
        }
      })
      .catch(() => {
        setOrganizations([]);
        setTotal(0);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOrganizations();
  }, [statusFilter]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchOrganizations();
  };

  const handleViewMembers = async (org: OrgRecord) => {
    setSelectedOrg(org);
    setLoadingMembers(true);
    setOrgMembers([]);
    try {
      const res = await fetch(`/api/organizations/${org.id}/members`);
      if (res.ok) {
        const data = await res.json();
        setOrgMembers(data.data || data.members || []);
      }
    } catch {
      setOrgMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  };

  const activeCount = organizations.filter((o) => o.status === 'ACTIVE').length;
  const suspendedCount = organizations.filter((o) => o.status === 'SUSPENDED' || o.status === 'DISABLED').length;
  const totalMembers = organizations.reduce((acc, curr) => acc + (curr.memberCount || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Platform Organizations
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Monitor, inspect, and manage registered companies, workspaces, and team memberships.
          </p>
        </div>

        <button
          onClick={fetchOrganizations}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 shadow-sm transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      {/* Metric Cards Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Orgs</span>
            <div className="p-2 rounded-xl border text-blue-600 bg-blue-50 border-blue-100">
              <Building2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            {loading ? '...' : total}
          </div>
          <p className="text-xs text-slate-400 mt-1">Workspaces registered</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Active</span>
            <div className="p-2 rounded-xl border text-emerald-600 bg-emerald-50 border-emerald-100">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            {loading ? '...' : activeCount}
          </div>
          <p className="text-xs text-slate-400 mt-1">Operational companies</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Team Members</span>
            <div className="p-2 rounded-xl border text-indigo-600 bg-indigo-50 border-indigo-100">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            {loading ? '...' : totalMembers}
          </div>
          <p className="text-xs text-slate-400 mt-1">Recruiter seats across orgs</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <form onSubmit={handleSearchSubmit} className="flex-1 flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
              <input
                type="text"
                placeholder="Search organizations by company name..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm rounded-xl shadow-sm transition-colors"
            >
              Search
            </button>
          </form>

          {/* Status Filter Tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl flex-shrink-0">
            {(['ALL', 'ACTIVE', 'SUSPENDED', 'DISABLED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  statusFilter === status
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Organizations Table / Listing */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-24 text-center text-xs text-slate-400 flex flex-col items-center justify-center gap-3">
            <RefreshCw className="w-6 h-6 animate-spin text-blue-600" />
            <p className="font-medium">Loading platform organizations...</p>
          </div>
        ) : organizations.length === 0 ? (
          <div className="py-20 text-center text-xs sm:text-sm text-slate-500 p-8 space-y-2">
            <p className="font-semibold text-slate-700">No organizations found.</p>
            <p className="text-slate-400 text-xs">Try clearing search filters or create a new workspace.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/80 text-slate-500 border-b border-slate-100 font-semibold text-[11px] uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-6">Organization</th>
                  <th className="py-3.5 px-6">Status</th>
                  <th className="py-3.5 px-6">Active Members</th>
                  <th className="py-3.5 px-6">Created By</th>
                  <th className="py-3.5 px-6">Joined Date</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {organizations.map((org) => (
                  <tr key={org.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-4 px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-blue-600 text-white flex items-center justify-center font-bold text-sm shadow-xs">
                          {org.name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="font-bold text-slate-900">{org.name}</div>
                          <div className="text-[11px] text-slate-400 font-mono">/{org.slug}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-6">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        org.status === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-100'
                          : org.status === 'SUSPENDED'
                          ? 'bg-amber-50 text-amber-700 border border-amber-100'
                          : 'bg-red-50 text-red-700 border border-red-100'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${
                          org.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-amber-500'
                        }`} />
                        {org.status}
                      </span>
                    </td>

                    <td className="py-4 px-6">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">
                        <Users className="w-3.5 h-3.5 text-slate-500" />
                        {org.memberCount || 0} Member{org.memberCount === 1 ? '' : 's'}
                      </span>
                    </td>

                    <td className="py-4 px-6 text-slate-600 font-medium">
                      {org.createdBy || 'Platform'}
                    </td>

                    <td className="py-4 px-6 text-slate-500 text-xs">
                      {formatDate(org.createdAt)}
                    </td>

                    <td className="py-4 px-6 text-right">
                      <button
                        onClick={() => handleViewMembers(org)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 transition-colors"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Inspect Members</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Organization Members Detail Modal */}
      {selectedOrg && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl max-w-xl w-full max-h-[85vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setSelectedOrg(null)}
              className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold text-lg">
                {selectedOrg.name.charAt(0).toUpperCase()}
              </div>
              <div>
                <h3 className="text-xl font-bold text-slate-900">{selectedOrg.name}</h3>
                <p className="text-xs text-slate-500 font-mono">Slug: /{selectedOrg.slug}</p>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-indigo-600" /> Organization Members ({orgMembers.length})
                </h4>
                <Link
                  href="/organization/members"
                  className="text-xs text-blue-600 hover:underline font-semibold flex items-center gap-1"
                >
                  Manage Members <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              {loadingMembers ? (
                <div className="py-12 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                  Loading organization team...
                </div>
              ) : orgMembers.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 bg-slate-50 rounded-xl p-4">
                  No active members found for this organization yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {orgMembers.map((member: any) => (
                    <div key={member.id} className="py-3 flex items-center justify-between">
                      <div>
                        <div className="font-semibold text-xs sm:text-sm text-slate-900">
                          {member.displayName || 'Member'}
                        </div>
                        <div className="text-[11px] text-slate-400 flex items-center gap-1">
                          <Mail className="w-3 h-3" /> {member.email}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className={`inline-block text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                          member.role === 'ORG_ADMIN'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-blue-50 text-blue-700 border border-blue-200'
                        }`}>
                          {member.role === 'ORG_ADMIN' ? 'Admin' : 'Recruiter'}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {member.status}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-6 pt-4 border-t border-slate-100 flex justify-end">
              <button
                onClick={() => setSelectedOrg(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

