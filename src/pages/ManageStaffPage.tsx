import { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, UserPlus } from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { api } from '../services/api.ts';
import type { Role, UserProfile } from '../types/portal.ts';
import { DISTRICT_NAMES } from '../utils/plotWorkflow.ts';

const STAFF_ROLE_OPTIONS: Role[] = [
  'ACQUISITION_OFFICER',
  'SURVEY_OFFICER',
  'FINANCE_OFFICER',
  'GRIEVANCE_OFFICER',
  'SUPER_ADMIN',
];

export function ManageStaffPage() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [role, setRole] = useState<Role>('SURVEY_OFFICER');
  const [district, setDistrict] = useState(DISTRICT_NAMES[0]);
  const [districtScope, setDistrictScope] = useState(DISTRICT_NAMES[0]);
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get('/users');
      setUsers(res.data.users || []);
    } catch {
      setError('Unable to load staff accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await api.post('/users', {
        name,
        email,
        ...(mobile.trim() ? { mobile: mobile.trim() } : {}),
        role,
        district,
        districtScope: role === 'SUPER_ADMIN' ? 'ALL' : districtScope,
        password,
      });
      setNotice(
        `Staff officer ${res.data.user?.name} (${res.data.user?.role}) provisioned with scope ${res.data.user?.districtScope}.`,
      );
      setName('');
      setEmail('');
      setMobile('');
      setPassword('');
      await loadUsers();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Failed to provision staff account.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUpdateUser(u: UserProfile, patch: { role?: Role; districtScope?: string; isActive?: boolean }) {
    setError(null);
    setNotice(null);
    try {
      await api.patch(`/users/${u.id}/role`, {
        role: patch.role ?? u.role,
        districtScope: patch.districtScope ?? u.districtScope,
        isActive: patch.isActive ?? u.isActive,
      });
      setNotice(`Updated permissions for ${u.email}.`);
      await loadUsers();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Failed to update staff user.');
    }
  }

  const staffUsers = users.filter((u) => u.role !== 'LANDOWNER');

  return (
    <AppShell title="Manage Staff & Jurisdiction Scope" onRefresh={() => void loadUsers()}>
      {error && (
        <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-xs px-4 py-3 rounded-lg">
          {error}
        </div>
      )}
      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs px-4 py-3 rounded-lg">
          {notice}
        </div>
      )}

      {/* Provision New Officer Form */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <UserPlus className="w-4 h-4 text-blue-700" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Provision Government Officer Account</h2>
            <p className="text-xs text-slate-500">
              Officer roles cannot self-register. Super Admin assigns roles and district access scopes here.
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateStaff} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
          <div>
            <label htmlFor="st-name" className="block font-medium text-slate-700 mb-1">
              Full Name *
            </label>
            <input
              id="st-name"
              type="text"
              required
              minLength={2}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Officer Full Name"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="st-email" className="block font-medium text-slate-700 mb-1">
              Official Email *
            </label>
            <input
              id="st-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="officer@laportal.gov.in"
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div>
            <label htmlFor="st-mobile" className="block font-medium text-slate-700 mb-1">
              Mobile Number
            </label>
            <input
              id="st-mobile"
              type="tel"
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="9845011223"
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
            />
          </div>
          <div>
            <label htmlFor="st-role" className="block font-medium text-slate-700 mb-1">
              Officer Role *
            </label>
            <select
              id="st-role"
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              {STAFF_ROLE_OPTIONS.map((r) => (
                <option key={r} value={r}>
                  {r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="st-district" className="block font-medium text-slate-700 mb-1">
              Home District *
            </label>
            <select
              id="st-district"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
            >
              {DISTRICT_NAMES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="st-scope" className="block font-medium text-slate-700 mb-1">
              Authorized District Scope
            </label>
            <select
              id="st-scope"
              disabled={role === 'SUPER_ADMIN'}
              value={role === 'SUPER_ADMIN' ? 'ALL' : districtScope}
              onChange={(e) => setDistrictScope(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white disabled:bg-slate-100"
            >
              <option value="ALL">All Districts (Statewide)</option>
              {DISTRICT_NAMES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="st-pwd" className="block font-medium text-slate-700 mb-1">
              Initial Strong Password (10+ chars, upper/lower/number/symbol) *
            </label>
            <input
              id="st-pwd"
              type="password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800 disabled:opacity-50"
            >
              {submitting ? 'Provisioning...' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      </section>

      {/* Staff Directory Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-700" />
            Active Department Officers ({staffUsers.length})
          </h2>
        </div>

        {loading ? (
          <div className="h-32 animate-pulse bg-slate-50" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Officer</th>
                  <th className="py-2.5 px-4 font-medium">Role</th>
                  <th className="py-2.5 px-4 font-medium">District Scope</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 text-right font-medium">Access Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-slate-900">{u.name}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        aria-label={`Staff role for ${u.email}`}
                        value={u.role}
                        onChange={(e) => void handleUpdateUser(u, { role: e.target.value as Role })}
                        className="px-2 py-1 border border-slate-300 rounded bg-white"
                      >
                        {STAFF_ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {r.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <select
                        aria-label={`District scope for ${u.email}`}
                        value={u.districtScope || 'ALL'}
                        onChange={(e) => void handleUpdateUser(u, { districtScope: e.target.value })}
                        className="px-2 py-1 border border-slate-300 rounded bg-white"
                      >
                        <option value="ALL">ALL</option>
                        {DISTRICT_NAMES.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          u.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleUpdateUser(u, { isActive: !u.isActive })}
                        className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                      >
                        {u.isActive ? 'Suspend' : 'Reactivate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </AppShell>
  );
}
