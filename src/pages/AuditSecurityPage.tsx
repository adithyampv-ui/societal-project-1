import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/AppShell.tsx';
import { api } from '../services/api.ts';
import type { AuditLogRecord, Role, SecurityEventRecord, UserProfile } from '../types/portal.ts';

const ALL_ROLES: Role[] = [
  'SUPER_ADMIN',
  'ACQUISITION_OFFICER',
  'SURVEY_OFFICER',
  'FINANCE_OFFICER',
  'GRIEVANCE_OFFICER',
  'LANDOWNER',
];

export function AuditSecurityPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [events, setEvents] = useState<SecurityEventRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [severityFilter, setSeverityFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const params = new URLSearchParams();
    if (severityFilter) params.set('severity', severityFilter);
    if (actionFilter) params.set('action', actionFilter);
    const [auditRes, usersRes] = await Promise.all([
      api.get(`/audit-logs?${params.toString()}`),
      api.get('/users'),
    ]);
    setLogs(auditRes.data.logs || []);
    setEvents(auditRes.data.securityEvents || []);
    setUsers(usersRes.data.users || []);
  }, [severityFilter, actionFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleRoleChange(userId: string, role: Role) {
    await api.patch(`/users/${userId}/role`, { role });
    setNotice('User role updated and recorded in immutable audit log.');
    await loadData();
  }

  async function handleResolveEvent(id: string) {
    await api.post(`/security-events/${id}/resolve`);
    await loadData();
  }

  return (
    <AppShell title="Audit Logs, Roles & Security Events" onRefresh={() => void loadData()}>
      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs px-4 py-2.5 rounded-lg">
          {notice}
        </div>
      )}

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">User & Role Governance (Masked PII)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Name & Email</th>
                <th className="py-2.5 px-4 font-medium">Masked Phone / ID</th>
                <th className="py-2.5 px-4 font-medium">MFA</th>
                <th className="py-2.5 px-4 font-medium">Role</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4">
                    <p className="font-medium text-slate-900">{u.name}</p>
                    <p className="text-slate-500">{u.email}</p>
                  </td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-600">
                    {u.phoneMasked || '-'} {u.aadhaarMasked ? `· ${u.aadhaarMasked}` : ''}
                  </td>
                  <td className="py-2.5 px-4">{u.mfaEnabled ? 'Enabled' : 'Optional'}</td>
                  <td className="py-2.5 px-4">
                    <select
                      aria-label={`Change role for ${u.email}`}
                      value={u.role}
                      onChange={(e) => void handleRoleChange(u.id, e.target.value as Role)}
                      className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                    >
                      {ALL_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Security Alert Stream</h2>
        </div>
        {events.length === 0 ? (
          <div className="p-5 text-xs text-slate-500">No security events recorded.</div>
        ) : (
          <div className="divide-y divide-slate-100 text-xs">
            {events.map((ev) => (
              <div key={ev.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">
                    {ev.eventType} · {ev.severity}
                  </p>
                  <p className="font-mono-tabular text-slate-500">
                    IP {ev.ipAddress || '-'} · {new Date(ev.createdAt).toLocaleString()}
                  </p>
                </div>
                {!ev.resolved ? (
                  <button
                    type="button"
                    onClick={() => void handleResolveEvent(ev.id)}
                    className="px-3 py-1 border border-slate-300 rounded hover:bg-slate-50"
                  >
                    Mark Resolved
                  </button>
                ) : (
                  <span className="text-emerald-700 font-medium">Resolved</span>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Immutable Audit Log</h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="Filter action (e.g. LOGIN_SUCCESS)"
              aria-label="Filter audit logs by action"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
            />
            <select
              aria-label="Filter audit logs by severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="">All Severities</option>
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Resource</th>
                <th className="py-2.5 px-4 font-medium">Severity</th>
                <th className="py-2.5 px-4 font-medium">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-mono-tabular text-slate-500 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="py-2 px-4">
                    <span className="font-medium text-slate-900">{l.actorEmail || 'system'}</span>{' '}
                    <span className="text-slate-500">({l.actorRole || '-'})</span>
                  </td>
                  <td className="py-2 px-4 font-mono-tabular font-medium">{l.action}</td>
                  <td className="py-2 px-4 text-slate-600">
                    {l.resourceType} {l.resourceId ? `(${l.resourceId})` : ''}
                  </td>
                  <td
                    className={`py-2 px-4 font-medium ${
                      l.severity === 'CRITICAL'
                        ? 'text-red-700'
                        : l.severity === 'WARNING'
                          ? 'text-amber-700'
                          : 'text-slate-700'
                    }`}
                  >
                    {l.severity}
                  </td>
                  <td className="py-2 px-4 font-mono-tabular text-slate-500">{l.ipAddress || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
