'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  Users,
  Plus,
  Copy,
  Check,
  ShieldCheck,
  Mail,
  Trash2,
  Edit3,
  UserX,
  UserCheck,
  RefreshCw,
  Search,
  FileText,
  Building,
  Briefcase,
  Sparkles,
  XCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Send
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { OrganizationMember } from '@/lib/types/cv';

export interface OrgInvitationItem {
  id: string;
  email: string;
  role: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED' | 'EXPIRED';
  expiresAt: string;
  invitedBy?: string;
  createdAt: string;
}

export default function OrganizationMembersPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading } = useAuth();

  const isOrgAdmin =
    user?.role === 'company_admin' ||
    user?.memberships?.some((m) => m.role === 'ORG_ADMIN');

  useEffect(() => {
    if (!authLoading) {
      if (!user) {
        router.replace('/login');
      } else if (!isOrgAdmin) {
        router.replace('/organization');
      }
    }
  }, [user, authLoading, isOrgAdmin, router]);

  const [activeTab, setActiveTab] = useState<'members' | 'invitations'>('members');
  const [members, setMembers] = useState<(OrganizationMember & { notes_count?: number })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Invitations state
  const [invitations, setInvitations] = useState<OrgInvitationItem[]>([]);
  const [invitationsLoading, setInvitationsLoading] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<OrganizationMember | null>(null);
  const [deletingMemberId, setDeletingMemberId] = useState<string | null>(null);

  // Create form state
  const [empId, setEmpId] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [department, setDepartment] = useState('Tech Hiring');
  const [jobTitle, setJobTitle] = useState('Senior Technical Recruiter');
  const [role, setRole] = useState<'ORG_RECRUITER' | 'ORG_ADMIN'>('ORG_RECRUITER');
  const [createSaving, setCreateSaving] = useState(false);

  // Edit form state
  const [editEmpId, setEditEmpId] = useState('');
  const [editName, setEditName] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editJobTitle, setEditJobTitle] = useState('');
  const [editRole, setEditRole] = useState<'ORG_RECRUITER' | 'ORG_ADMIN'>('ORG_RECRUITER');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
  const [editSaving, setEditSaving] = useState(false);

  const loadMembers = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/organization/members');
      const data = await res.json();
      if (res.ok && data.members) {
        setMembers(data.members);
      } else {
        setError(data.error || 'Failed to load team members');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to organization members service');
    } finally {
      setLoading(false);
    }
  };

  const loadInvitations = async () => {
    setInvitationsLoading(true);
    try {
      const orgId =
        user?.activeOrganization?.id ||
        '';
      const res = await fetch(`/api/organizations/${orgId}/invitations`);
      const data = await res.json();
      if (res.ok && Array.isArray(data)) {
        setInvitations(data);
      }
    } catch (err) {
      console.warn('Failed to load invitations:', err);
    } finally {
      setInvitationsLoading(false);
    }
  };

  useEffect(() => {
    if (isOrgAdmin) {
      loadMembers();
      loadInvitations();
    }
  }, [isOrgAdmin]);

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleAutoGenerateEmpId = () => {
    const existingNums = members
      .map((m) => {
        const num = parseInt(m.employee_id.replace(/\D/g, ''), 10);
        return isNaN(num) ? 1000 : num;
      })
      .filter((n) => n >= 1000);
    const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 1000;
    setEmpId(`EMP-${maxNum + 1}`);
  };

  useEffect(() => {
    if (isOrgAdmin && searchParams.get('action') === 'create') {
      handleAutoGenerateEmpId();
      setIsCreateModalOpen(true);
    }
  }, [isOrgAdmin, searchParams, members.length]);

  const handleResendInvitation = async (invitationId: string) => {
    setResendingId(invitationId);
    try {
      const orgId =
        user?.activeOrganization?.id ||
        '';
      const res = await fetch(`/api/organizations/${orgId}/invitations/${invitationId}/resend`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Invitation email resent! Link extended by 7 days.');
        loadInvitations();
      } else {
        toast.error(data.error || 'Failed to resend invitation');
      }
    } catch (e: any) {
      toast.error(e.message || 'Error connecting to invitation service');
    } finally {
      setResendingId(null);
    }
  };

  const handleRevokeInvitation = async (invitationId: string) => {
    toast('Revoke this pending invitation?', {
      action: {
        label: 'Yes, Revoke',
        onClick: async () => {
          setRevokingId(invitationId);
          try {
            const orgId =
              user?.activeOrganization?.id ||
              '';
            const res = await fetch(`/api/organizations/${orgId}/invitations/${invitationId}`, {
              method: 'DELETE',
            });
            const data = await res.json();
            if (res.ok) {
              toast.success('Invitation revoked successfully.');
              loadInvitations();
            } else {
              toast.error(data.error || 'Failed to revoke invitation');
            }
          } catch (e: any) {
            toast.error(e.message || 'Error connecting to invitation service');
          } finally {
            setRevokingId(null);
          }
        },
      },
      cancel: { label: 'Cancel', onClick: () => {} },
    });
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOrgAdmin || !fullName.trim() || !email.trim()) return;

    setCreateSaving(true);
    try {
      const orgId =
        user?.activeOrganization?.id ||
        '';

      // 1. Send invitation & password setup email via backend
      const inviteRes = await fetch(`/api/organizations/${orgId}/invitations`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), role }),
      });
      if (!inviteRes.ok) throw new Error('Unable to send invitation');

      // Register employee in company directory roster
      const res = await fetch('/api/organization/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: empId.trim() || undefined,
          display_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          department: department.trim(),
          job_title: jobTitle.trim(),
          role,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to create employee');
      }

      setMembers([data.member, ...members]);
      setIsCreateModalOpen(false);
      loadInvitations();

      toast.success('Invitation emailed to ' + email.trim());
      setEmpId('');
      setFullName('');
      setEmail('');
      setDepartment('Tech Hiring');
      setJobTitle('Senior Technical Recruiter');
    } catch (err: any) {
      toast.error(err.message || 'Error provisioning employee');
    } finally {
      setCreateSaving(false);
    }
  };

  const handleOpenEdit = (m: OrganizationMember) => {
    setEditingMember(m);
    setEditEmpId(m.employee_id);
    setEditName(m.display_name);
    setEditDept(m.department || '');
    setEditJobTitle(m.job_title || '');
    setEditRole(m.role);
    setEditStatus(m.status === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !editName.trim()) return;

    setEditSaving(true);
    try {
      const res = await fetch(`/api/organization/members/${editingMember.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee_id: editEmpId.trim().toUpperCase(),
          display_name: editName.trim(),
          department: editDept.trim(),
          job_title: editJobTitle.trim(),
          role: editRole,
          status: editStatus,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to update employee');
      }

      setMembers(members.map((m) => (m.id === editingMember.id ? { ...m, ...data.member } : m)));
      setEditingMember(null);
      toast.success('Employee details updated successfully.');
    } catch (err: any) {
      toast.error(err.message || 'Error updating employee details');
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleStatus = async (m: OrganizationMember) => {
    const nextStatus = m.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    const action = nextStatus === 'SUSPENDED' ? 'suspend' : 'activate';
    const orgId =
      user?.activeOrganization?.id ||
      '';

    try {
      // 1. Update frontend JSON roster
      const res = await fetch(`/api/organization/members/${m.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        toast.error('Failed to update member status');
        return;
      }
      setMembers(members.map((mem) => (mem.id === m.id ? { ...mem, status: nextStatus } : mem)));

      // 2. Sync to backend PostgreSQL (non-blocking — best effort)
      fetch(`/api/organization/members/${m.id}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, orgId, memberEmail: m.email }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (!d.synced && !d.success) {
            console.warn('Backend sync warning:', d.backendError || d.note);
          }
        })
        .catch((e) => console.warn('Backend sync error (non-fatal):', e));

      toast.success(
        nextStatus === 'SUSPENDED'
          ? `${m.display_name} has been deactivated. They will be logged out and cannot login.`
          : `${m.display_name} has been reactivated successfully.`
      );
    } catch {
      toast.error('Failed to update status');
    }
  };

  // Hard Delete: removes member from directory + deletes their notes + revokes backend membership
  const handleDeleteMember = async (memberId: string) => {
    const targetMember = members.find((m) => m.id === memberId);
    const orgId =
      user?.activeOrganization?.id ||
      '';

    try {
      // 1. Hard delete from frontend JSON roster + purge their notes
      const deleteUrl = `/api/organization/members/${memberId}?hard=true${
        targetMember?.user_id ? `&userId=${encodeURIComponent(targetMember.user_id)}` : ''
      }`;
      const res = await fetch(deleteUrl, { method: 'DELETE' });

      if (!res.ok) {
        toast.error('Failed to remove employee from directory');
        return;
      }

      // Update local state immediately
      setMembers(members.filter((m) => m.id !== memberId));
      setDeletingMemberId(null);
      loadInvitations();

      // 2. Hard delete from backend PostgreSQL (destroys sessions + revokes old invitations)
      //    Fire-and-forget via server-side proxy — this clears their DB membership
      //    so they can be re-invited fresh later.
      fetch(`/api/organization/members/${memberId}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'hard-delete', orgId, memberEmail: targetMember?.email }),
      })
        .then((r) => r.json())
        .then((d) => {
          if (d.synced) {
            console.info('Backend hard delete completed for:', targetMember?.email);
          } else {
            console.warn('Backend hard delete note:', d.backendError || d.note);
          }
        })
        .catch((e) => console.warn('Backend hard delete sync (non-fatal):', e));

      toast.success(
        `${targetMember?.display_name || 'Employee'} permanently deleted. All their evaluation notes have been removed.`
      );
    } catch {
      toast.error('Error connecting to member service');
    }
  };

  const filteredMembers = members.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      m.display_name.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.employee_id.toLowerCase().includes(q) ||
      (m.department && m.department.toLowerCase().includes(q)) ||
      (m.job_title && m.job_title.toLowerCase().includes(q))
    );
  });

  if (authLoading || !isOrgAdmin) {
    return (
      <div className="py-24 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200 p-8">
        <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
        Redirecting to authorized workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in duration-150">
      
      {/* Header and Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <h2 className="text-2xl font-black text-slate-900 tracking-tight">
            Employee Directory & ID Management
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Provision unique Employee IDs, organize recruitment departments, and track employee evaluation notes.
          </p>
        </div>

        <button
          onClick={() => {
            handleAutoGenerateEmpId();
            setIsCreateModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm shadow-indigo-200 transition-colors self-start md:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>+ Create Employee ID</span>
        </button>
      </div>

      {/* Tab Switcher */}
      <div className="flex items-center gap-6 border-b border-slate-200">
        <button
          onClick={() => setActiveTab('members')}
          className={`flex items-center gap-2 pb-3.5 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            activeTab === 'members'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>Active Employees Directory</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            activeTab === 'members' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
          }`}>
            {members.length}
          </span>
        </button>

        <button
          onClick={() => {
            setActiveTab('invitations');
            loadInvitations();
          }}
          className={`flex items-center gap-2 pb-3.5 text-xs sm:text-sm font-bold border-b-2 transition-all ${
            activeTab === 'invitations'
              ? 'border-indigo-600 text-indigo-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Mail className="w-4 h-4" />
          <span>Invitations & Setup Links</span>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
            activeTab === 'invitations' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'
          }`}>
            {invitations.length}
          </span>
        </button>
      </div>

      {/* ACTIVE DIRECTORY TAB VIEW */}
      {activeTab === 'members' && (
        <>
          {/* Search Bar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Search employee by name, ID (e.g. EMP-1002), email, or department..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span>Total: <strong className="text-slate-900">{filteredMembers.length}</strong> employees</span>
          <button
            onClick={loadMembers}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            title="Refresh member list"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          </button>
        </div>
      </div>

      {/* Employee Table */}
      {loading ? (
        <div className="py-24 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200 p-8">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
          Loading employee records...
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <Users className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="text-base font-bold text-slate-800">No employees found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {members.length === 0
              ? 'Your organization has no employee IDs yet. Click the button below to provision your first recruiter or manager.'
              : 'No team members match your search criteria.'}
          </p>
          <button
            onClick={() => {
              handleAutoGenerateEmpId();
              setIsCreateModalOpen(true);
            }}
            className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> Provision First Employee ID
          </button>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Employee ID</th>
                  <th className="py-3.5 px-4">Full Name & Email</th>
                  <th className="py-3.5 px-4">Department & Role</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Notes Written</th>
                  {isOrgAdmin && <th className="py-3.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.map((member) => (
                  <tr key={member.id} className="hover:bg-slate-50/60 transition-colors">
                    
                    {/* Employee ID */}
                    <td className="py-4 px-4 font-mono">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-700 font-extrabold text-xs">
                          {member.employee_id}
                        </span>
                        <button
                          onClick={() => handleCopy(member.id, member.employee_id)}
                          className="p-1 rounded text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
                          title="Copy Employee ID"
                        >
                          {copiedId === member.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>

                    {/* Member Name & Email */}
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-xs flex-shrink-0">
                          {member.display_name.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-slate-900 truncate">
                            {member.display_name}
                          </p>
                          <p className="text-xs text-slate-400 truncate">
                            {member.email}
                          </p>
                        </div>
                      </div>
                    </td>

                    {/* Department & Role */}
                    <td className="py-4 px-4">
                      <div>
                        <p className="font-semibold text-slate-800 text-xs">
                          {member.job_title || member.department || 'Recruiter'}
                        </p>
                        <div className="flex items-center gap-2 mt-1">
                          {member.department && (
                            <span className="text-[11px] text-slate-400">
                              {member.department}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              member.role === 'ORG_ADMIN'
                                ? 'bg-purple-100 text-purple-700'
                                : 'bg-blue-100 text-blue-700'
                            }`}
                          >
                            {member.role === 'ORG_ADMIN' ? 'Org Admin' : 'Recruiter'}
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Status */}
                    <td className="py-4 px-4 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                          member.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {member.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                      </span>
                    </td>

                    {/* Notes Written */}
                    <td className="py-4 px-4 text-center">
                      <Link
                        href={`/organization/notes?author=${encodeURIComponent(member.display_name)}`}
                        className="inline-flex items-center gap-1 font-bold text-xs text-indigo-600 hover:text-indigo-800 hover:underline"
                        title="View notes written by this employee"
                      >
                        <FileText className="w-3.5 h-3.5 text-slate-400" />
                        <span>{member.notes_count ?? 0} notes</span>
                      </Link>
                    </td>

                    {/* Actions */}
                    {isOrgAdmin && (
                      <td className="py-4 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(member)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors"
                            title="Edit Employee Details"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            onClick={() => handleToggleStatus(member)}
                            className={`p-1.5 rounded-lg transition-colors ${
                              member.status === 'ACTIVE'
                                ? 'text-slate-500 hover:text-amber-600 hover:bg-amber-50'
                                : 'text-slate-500 hover:text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={member.status === 'ACTIVE' ? 'Suspend Employee' : 'Reactivate Employee'}
                          >
                            {member.status === 'ACTIVE' ? (
                              <UserX className="w-3.5 h-3.5" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                            )}
                          </button>

                          <button
                            onClick={() => setDeletingMemberId(member.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                            title="Remove Employee"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}

                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}

      {/* INVITATIONS TAB VIEW */}
      {activeTab === 'invitations' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-600">
              <Mail className="w-4 h-4 text-indigo-600" />
              <span>
                Total Invitations Dispatched: <strong className="text-slate-900">{invitations.length}</strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={loadInvitations}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                title="Refresh invitation status"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${invitationsLoading ? 'animate-spin text-indigo-600' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                onClick={() => {
                  handleAutoGenerateEmpId();
                  setIsCreateModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Invite Member</span>
              </button>
            </div>
          </div>

          {invitationsLoading ? (
            <div className="py-24 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200 p-8">
              <RefreshCw className="w-6 h-6 animate-spin text-indigo-600 mx-auto mb-2" />
              Loading organization invitations...
            </div>
          ) : invitations.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
              <Mail className="w-10 h-10 text-slate-300 mx-auto" />
              <h3 className="text-base font-bold text-slate-800">No Invitations Dispatched</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                No member invitations have been sent yet. Invite your first recruiter or organization admin.
              </p>
              <button
                onClick={() => {
                  handleAutoGenerateEmpId();
                  setIsCreateModalOpen(true);
                }}
                className="px-4 py-2 bg-indigo-600 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" /> + Invite Member & Create ID
              </button>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50/80 border-b border-slate-200 text-[11px] font-extrabold text-slate-400 uppercase tracking-wider">
                    <tr>
                      <th className="py-3.5 px-4">Invited Email</th>
                      <th className="py-3.5 px-4">Role</th>
                      <th className="py-3.5 px-4 text-center">Status</th>
                      <th className="py-3.5 px-4">Invited By</th>
                      <th className="py-3.5 px-4">Expiration</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invitations.map((inv) => {
                      const isExpired = new Date(inv.expiresAt).getTime() < Date.now();
                      const displayStatus = inv.status === 'PENDING' && isExpired ? 'EXPIRED' : inv.status;

                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-slate-900">
                            <div className="flex items-center gap-2.5">
                              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center font-bold text-xs uppercase flex-shrink-0">
                                {inv.email.slice(0, 2)}
                              </div>
                              <span className="truncate max-w-[220px]">{inv.email}</span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              inv.role === 'ORG_ADMIN'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-blue-50 text-blue-700 border border-blue-200'
                            }`}>
                              <ShieldCheck className="w-3 h-3" />
                              {inv.role === 'ORG_ADMIN' ? 'Org Admin' : 'Recruiter'}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            {displayStatus === 'ACCEPTED' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                ACCEPTED
                              </span>
                            ) : displayStatus === 'PENDING' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-700 border border-amber-200">
                                <Clock className="w-3 h-3 text-amber-600" />
                                PENDING SETUP
                              </span>
                            ) : displayStatus === 'REVOKED' ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-rose-50 text-rose-700 border border-rose-200">
                                <XCircle className="w-3 h-3 text-rose-600" />
                                REVOKED
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-600 border border-slate-200">
                                <AlertTriangle className="w-3 h-3 text-slate-500" />
                                EXPIRED
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500">
                            {inv.invitedBy || 'System Admin'}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-500">
                            {new Date(inv.expiresAt).toLocaleDateString()}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            {inv.status === 'PENDING' ? (
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  onClick={() => handleResendInvitation(inv.id)}
                                  disabled={resendingId === inv.id}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-colors disabled:opacity-50"
                                  title="Resend invitation email and extend expiration"
                                >
                                  <RefreshCw className={`w-3 h-3 ${resendingId === inv.id ? 'animate-spin' : ''}`} />
                                  <span>{resendingId === inv.id ? 'Resending...' : 'Resend'}</span>
                                </button>
                                <button
                                  onClick={() => handleRevokeInvitation(inv.id)}
                                  disabled={revokingId === inv.id}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors disabled:opacity-50"
                                  title="Revoke invitation"
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{revokingId === inv.id ? 'Revoking...' : 'Revoke'}</span>
                                </button>
                              </div>
                            ) : inv.status === 'ACCEPTED' ? (
                              <span className="text-xs text-emerald-600 font-semibold inline-flex items-center gap-1">
                                <Check className="w-3.5 h-3.5" /> Active Member
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">No actions</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODAL: Create / Provision Employee ID */}
      {isOrgAdmin && isCreateModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setIsCreateModalOpen(false)}
              className="absolute top-5 right-5 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Invite Recruiter & Send Setup Link
                </h3>
                <p className="text-xs text-slate-500">
                  A password setup email will be dispatched. Recruiter sets password and joins immediately.
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateMember} className="space-y-4">
              
              {/* Employee ID with Auto-generate */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">
                    Employee ID <span className="text-red-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoGenerateEmpId}
                    className="text-[11px] font-bold text-indigo-600 hover:underline"
                  >
                    Auto-Generate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="e.g. EMP-1005"
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value.toUpperCase())}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono font-bold text-indigo-700 bg-slate-50/50 uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Employee Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Enter your name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {/* Work Email */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Official Work Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {/* Department & Job Title */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Department
                  </label>
                  <select
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  >
                    <option value="Tech Hiring">Tech Hiring</option>
                    <option value="Leadership Sourcing">Leadership Sourcing</option>
                    <option value="Campus & Early Careers">Campus & Early Careers</option>
                    <option value="HR Operations">HR Operations</option>
                    <option value="Executive Management">Executive Management</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Job Title
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Technical Recruiter"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              {/* Role */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  System Role
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label
                    className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer transition-colors ${
                      role === 'ORG_RECRUITER'
                        ? 'bg-blue-50/80 border-blue-400 text-blue-900 font-bold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="ORG_RECRUITER"
                      checked={role === 'ORG_RECRUITER'}
                      onChange={() => setRole('ORG_RECRUITER')}
                      className="text-blue-600"
                    />
                    <div className="text-xs leading-tight">
                      <div>Recruiter</div>
                      <div className="text-[10px] text-slate-400 font-normal">Can write & review notes</div>
                    </div>
                  </label>

                  <label
                    className={`flex items-center gap-2 p-3 rounded-xl border cursor-pointer transition-colors ${
                      role === 'ORG_ADMIN'
                        ? 'bg-purple-50/80 border-purple-400 text-purple-900 font-bold'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <input
                      type="radio"
                      name="role"
                      value="ORG_ADMIN"
                      checked={role === 'ORG_ADMIN'}
                      onChange={() => setRole('ORG_ADMIN')}
                      className="text-purple-600"
                    />
                    <div className="text-xs leading-tight">
                      <div>Org Admin</div>
                      <div className="text-[10px] text-slate-400 font-normal">Full management rights</div>
                    </div>
                  </label>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createSaving || !fullName.trim() || !email.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50 inline-flex items-center gap-2 shadow-sm"
                >
                  <Mail className="w-4 h-4" />
                  <span>{createSaving ? 'Sending Invite...' : 'Send Password Setup Invite'}</span>
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* MODAL: Edit Member Details */}
      {isOrgAdmin && editingMember && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto relative animate-in fade-in zoom-in-95 duration-150">
            <button
              onClick={() => setEditingMember(null)}
              className="absolute top-5 right-5 p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
            >
              <XCircle className="w-6 h-6" />
            </button>

            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900">
                  Edit Employee Profile
                </h3>
                <p className="text-xs text-slate-500">
                  Update Employee ID, job title, department, or role.
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              {/* Employee ID */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Employee ID <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editEmpId}
                  onChange={(e) => setEditEmpId(e.target.value.toUpperCase())}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm font-mono font-bold text-indigo-700 uppercase focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {/* Full Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Display Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs sm:text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>

              {/* Department & Job Title */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Department</label>
                  <input
                    type="text"
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Job Title</label>
                  <input
                    type="text"
                    value={editJobTitle}
                    onChange={(e) => setEditJobTitle(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 text-xs text-slate-800"
                  />
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Status</label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 text-xs font-semibold bg-white"
                >
                  <option value="ACTIVE">ACTIVE (Can log in and evaluate)</option>
                  <option value="SUSPENDED">SUSPENDED (Access paused)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editSaving || !editName.trim()}
                  className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                >
                  {editSaving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE DIALOG — Two-option: Deactivate or Permanently Delete */}
      {isOrgAdmin && deletingMemberId && (() => {
        const targetM = members.find((m) => m.id === deletingMemberId);
        return (
          <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 z-50">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xl max-w-md w-full space-y-4 animate-in fade-in zoom-in-95 duration-100">
              {/* Header */}
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-extrabold text-slate-900 text-base">
                    Manage Access for {targetM?.display_name || 'Employee'}
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">{targetM?.email}</p>
                </div>
              </div>

              {/* Option 1: Deactivate */}
              <div
                className="p-4 rounded-xl border-2 border-amber-200 bg-amber-50/60 space-y-1.5 cursor-pointer hover:border-amber-400 transition-colors"
                onClick={() => {
                  if (targetM) handleToggleStatus({ ...targetM, status: 'ACTIVE' });
                  setDeletingMemberId(null);
                }}
              >
                <div className="flex items-center gap-2">
                  <UserX className="w-4 h-4 text-amber-600" />
                  <span className="text-sm font-extrabold text-amber-800">Deactivate Account</span>
                  <span className="ml-auto text-[10px] font-bold px-2 py-0.5 bg-amber-100 text-amber-700 rounded-full border border-amber-200">RECOMMENDED</span>
                </div>
                <p className="text-xs text-amber-700 leading-relaxed">
                  Suspends their login access immediately. Their evaluation notes &amp; history remain preserved — you can still view &amp; use their work. They can be reactivated later.
                </p>
              </div>

              {/* Option 2: Permanently Delete */}
              <div
                className="p-4 rounded-xl border-2 border-red-200 bg-red-50/60 space-y-1.5 cursor-pointer hover:border-red-400 transition-colors"
                onClick={() => {
                  handleDeleteMember(deletingMemberId);
                }}
              >
                <div className="flex items-center gap-2">
                  <Trash2 className="w-4 h-4 text-red-600" />
                  <span className="text-sm font-extrabold text-red-800">Permanently Delete</span>
                  <span className="ml-auto text-[10px] font-bold px-2 py-0.5 bg-red-100 text-red-700 rounded-full border border-red-200">IRREVERSIBLE</span>
                </div>
                <p className="text-xs text-red-700 leading-relaxed">
                  Deletes this employee from the organization database and permanently removes ALL their evaluation notes. This action cannot be undone. They can be re-invited as a new member later.
                </p>
              </div>

              {/* Cancel */}
              <button
                onClick={() => setDeletingMemberId(null)}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors"
              >
                Cancel — Keep Current Access
              </button>
            </div>
          </div>
        );
      })()}


    </div>
  );
}
