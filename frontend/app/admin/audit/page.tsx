'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { History, Eye, Download, ShieldCheck } from 'lucide-react';
import { AccessLogViewRow } from '@/lib/repository';
import { formatDate } from '@/lib/utils';

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AccessLogViewRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/audit?limit=50', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.logs)) {
          setLogs(data.logs);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Access & Audit Logs</h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          Review candidate CV views, downloads, and access compliance across recruiter companies.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Controlled Recruiter Access History
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-100 text-slate-500">
              <tr>
                <th className="py-3 px-4 font-semibold">Action</th>
                <th className="py-3 px-4 font-semibold">Target CV ID</th>
                <th className="py-3 px-4 font-semibold">Authorized Recruiter</th>
                <th className="py-3 px-4 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/50">
                  <td className="py-3 px-4">
                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
                      log.action === 'download'
                        ? 'bg-blue-50 text-blue-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}>
                      {log.action === 'download' ? <Download className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                      {log.action}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600">
                    {log.cv_id ? (
                      <Link href={`/admin/cvs/${log.cv_id}`} className="hover:underline text-blue-600">
                        {log.candidate_name ? `${log.candidate_name} (${log.cv_id.slice(0, 8)})` : `${log.cv_id.slice(0, 16)}...`}
                      </Link>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-slate-700">
                    <div>{log.actor_name || log.user_id}</div>
                    <div className="text-[11px] text-slate-400">{log.organization_name || log.actor_email || 'Platform Session'}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-500 text-xs">
                    {formatDate(log.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

