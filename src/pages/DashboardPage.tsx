import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { ChartsPanel } from '../components/ChartsPanel.tsx';
import { MapView } from '../components/MapView.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api, formatInr, formatNumber, formatStageLabel } from '../services/api.ts';
import type { DashboardData } from '../types/portal.ts';

export function DashboardPage() {
  const { user, eventTick } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Interactive operational forms
  const [surveyFormId, setSurveyFormId] = useState<string | null>(null);
  const [measuredArea, setMeasuredArea] = useState('');
  const [mismatchPct, setMismatchPct] = useState('0.5');
  const [encroachmentNotes, setEncroachmentNotes] = useState('');

  const [grievancePlotId, setGrievancePlotId] = useState('');
  const [grievanceCategory, setGrievanceCategory] = useState('COMPENSATION_AMOUNT');
  const [grievanceSubject, setGrievanceSubject] = useState('');
  const [grievanceDesc, setGrievanceDesc] = useState('');

  const loadDashboard = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get('/dashboard');
      setData(res.data);
      if (res.data.plots?.length > 0 && !grievancePlotId) {
        setGrievancePlotId(res.data.plots[0].id);
      }
    } catch {
      setError('Unable to load dashboard data.');
    } finally {
      setLoading(false);
    }
  }, [grievancePlotId]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard, eventTick]);

  async function handleReviewSurvey(surveyId: string, decision: 'APPROVED' | 'RETURNED') {
    setActionMsg(null);
    try {
      await api.post(`/surveys/${surveyId}/review`, {
        decision,
        ...(decision === 'RETURNED' ? { revisionNotes: 'Re-verify boundary pegs and re-submit ETS sketch.' } : {}),
      });
      setActionMsg(`Survey marked ${decision}.`);
      await loadDashboard();
    } catch {
      setError('Failed to review survey.');
    }
  }

  async function handleSubmitSurvey(e: React.FormEvent) {
    e.preventDefault();
    if (!surveyFormId) return;
    setError(null);
    try {
      await api.post(`/surveys/${surveyFormId}/submit`, {
        measuredAreaSqm: Number(measuredArea),
        boundaryMismatchPct: Number(mismatchPct),
        encroachmentNotes,
      });
      setSurveyFormId(null);
      setMeasuredArea('');
      setEncroachmentNotes('');
      setActionMsg('Survey measurement submitted for CALA review.');
      await loadDashboard();
    } catch {
      setError('Failed to submit survey.');
    }
  }

  async function handleDisburseCompensation(paymentId: string, plotCode: string) {
    setError(null);
    try {
      await api.patch(`/compensations/${paymentId}`, {
        status: 'DISBURSED',
        pfmsRef: `PFMS-${plotCode}-${Date.now().toString().slice(-4)}`,
        remarks: 'Approved and disbursed via Finance PFMS desk',
      });
      setActionMsg(`Compensation disbursed for ${plotCode}.`);
      await loadDashboard();
    } catch {
      setError('Failed to update compensation status.');
    }
  }

  async function handleGrievanceDecision(grievanceId: string, status: 'UNDER_REVIEW' | 'RESOLVED') {
    setError(null);
    try {
      await api.patch(`/grievances/${grievanceId}`, {
        status,
        resolutionNotes: status === 'RESOLVED' ? 'Verified against RoR and acquisition award record.' : 'Assigned for field check.',
      });
      setActionMsg(`Grievance updated to ${status}.`);
      await loadDashboard();
    } catch {
      setError('Failed to update grievance.');
    }
  }

  async function handleCreateGrievance(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/grievances', {
        plotId: grievancePlotId,
        category: grievanceCategory,
        subject: grievanceSubject,
        description: grievanceDesc,
      });
      setGrievanceSubject('');
      setGrievanceDesc('');
      setActionMsg('Grievance submitted.');
      await loadDashboard();
    } catch {
      setError('Failed to submit grievance.');
    }
  }

  async function handleExportCsv(endpoint: string, filename: string) {
    try {
      const res = await api.get(endpoint, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('CSV export failed.');
    }
  }

  const roleTitle = user ? `${user.role.replace(/_/g, ' ')} Dashboard` : 'Dashboard';

  return (
    <AppShell title={roleTitle} lastSyncedAt={data?.generatedAt} onRefresh={() => void loadDashboard()}>
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
      )}

      {error && (
        <div role="alert" className="border border-red-200 bg-red-50 text-red-800 text-sm px-4 py-3 rounded-lg">
          {error}
        </div>
      )}

      {actionMsg && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-sm px-4 py-3 rounded-lg">
          {actionMsg}
        </div>
      )}

      {data && (
        <div className="space-y-6">
          {/* Primary KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Scoped Land Parcels</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
                {formatNumber(data.kpis.plotCount)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {formatNumber(data.kpis.projectCount)} active corridors
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Area Acquired vs Total</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">
                {formatNumber(data.kpis.areaAcquiredSqm)} sqm
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                of {formatNumber(data.kpis.totalAreaSqm)} sqm total
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Compensation Disbursed</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700">
                {formatInr(data.kpis.compensation.disbursedInr)}
              </p>
              <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                Pending {formatInr(data.kpis.compensation.pendingInr + data.kpis.compensation.sanctionedInr)}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <p className="text-xs text-slate-500">Revenue Arrears & Actions</p>
              <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">
                {formatInr(data.kpis.revenue.totalArrears)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.kpis.pendingSurveys} pending surveys · {data.kpis.openGrievances} open grievances
              </p>
            </div>
          </div>

          {/* Analytics Charts */}
          <ChartsPanel data={data} />

          {/* SUPER ADMIN: Integration Health & Audit / Security Summary */}
          {user?.role === 'SUPER_ADMIN' && data.adminExtras && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">Government Portal Integration Health</h2>
                    <p className="text-xs text-slate-500">Background cron + manual sync telemetry</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleExportCsv('/plots/export', 'plots-acquisition.csv')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Plots CSV
                  </button>
                </div>
                <div className="divide-y divide-slate-100">
                  {data.adminExtras.integrations.sources.map((src) => (
                    <div key={src.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">{src.displayName}</p>
                        <div className="mt-0.5 flex items-center gap-2 text-slate-500">
                          <SimulatedBadge isSimulated={src.mode === 'mock'} />
                          <span>·</span>
                          <span className="font-mono-tabular">
                            {src.lastSyncAt ? new Date(src.lastSyncAt).toLocaleString() : 'Never'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`font-medium whitespace-nowrap shrink-0 ${
                          src.lastStatus === 'HEALTHY'
                            ? 'text-emerald-700'
                            : src.lastStatus === 'PLACEHOLDER'
                              ? 'text-slate-600'
                              : 'text-red-700'
                        }`}
                      >
                        {src.lastStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Recent Audit & Security Events</h2>
                  <p className="text-xs text-slate-500">
                    {data.adminExtras.openSecurityEvents.length} unresolved security alerts
                  </p>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {data.adminExtras.recentAudits.slice(0, 6).map((a) => (
                    <div key={a.id} className="py-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 truncate">
                          {a.action.replace(/_/g, ' ')} · {a.resourceType}
                        </p>
                        <p className="text-slate-500 truncate">
                          {a.actorEmail || 'system'} · {a.ipAddress || '-'}
                        </p>
                      </div>
                      <span className="font-mono-tabular text-slate-500 whitespace-nowrap shrink-0">
                        {new Date(a.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* ACQUISITION OFFICER: Survey Review Queue & Bhoomi Rashi Status */}
          {(user?.role === 'ACQUISITION_OFFICER' || user?.role === 'SUPER_ADMIN') && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Cadastral Survey Review & Bhoomi Rashi Queue</h2>
                  <p className="text-xs text-slate-500">Approve or return submitted surveys and review MoRTH CALA notifications</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExportCsv('/plots/export', 'acquisition-plots.csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">Plot</th>
                      <th className="py-2.5 pr-4 font-medium">Measured Area</th>
                      <th className="py-2.5 pr-4 font-medium">Mismatch</th>
                      <th className="py-2.5 pr-4 font-medium">Status</th>
                      <th className="py-2.5 pr-4 font-medium">Notes</th>
                      <th className="py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.surveys.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-mono-tabular font-semibold text-slate-900">
                          {s.plot?.plotCode} · {s.plot?.village}
                        </td>
                        <td className="py-2.5 pr-4 font-mono-tabular">
                          {s.measuredAreaSqm ? `${formatNumber(s.measuredAreaSqm)} sqm` : 'Pending'}
                        </td>
                        <td className="py-2.5 pr-4 font-mono-tabular">
                          {s.boundaryMismatchPct !== null ? `${s.boundaryMismatchPct}%` : '-'}
                        </td>
                        <td className="py-2.5 pr-4 font-medium text-slate-800">{s.status}</td>
                        <td className="py-2.5 pr-4 text-slate-600 max-w-xs truncate">
                          {s.encroachmentNotes || s.revisionNotes || '-'}
                        </td>
                        <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                          {s.status === 'SUBMITTED' && (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleReviewSurvey(s.id, 'APPROVED')}
                                className="px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleReviewSurvey(s.id, 'RETURNED')}
                                className="px-2.5 py-1 border border-amber-400 text-amber-800 rounded hover:bg-amber-50"
                              >
                                Return
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* SURVEY OFFICER: Assigned & Returned Surveys */}
          {user?.role === 'SURVEY_OFFICER' && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Assigned Cadastral Surveys</h2>
                <p className="text-xs text-slate-500">Submit ETS field measurements or address returned revision items</p>
              </div>
              <div className="divide-y divide-slate-100">
                {data.surveys.map((s) => (
                  <div key={s.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900 font-mono-tabular">
                        {s.plot?.plotCode} · {s.plot?.surveyNumber} ({s.plot?.village})
                      </p>
                      <p className="text-slate-600 mt-0.5">
                        Status: <strong>{s.status}</strong>
                        {s.revisionNotes ? ` · Revision: ${s.revisionNotes}` : ''}
                      </p>
                    </div>
                    {(s.status === 'ASSIGNED' || s.status === 'RETURNED') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSurveyFormId(s.id);
                          setMeasuredArea(String(s.plot?.areaSqm || 10000));
                          setEncroachmentNotes('ETS total-station measurement completed.');
                        }}
                        className="px-3 py-1.5 bg-blue-700 text-white rounded-md font-medium hover:bg-blue-800"
                      >
                        Enter Measurement
                      </button>
                    )}
                  </div>
                ))}
              </div>

              {surveyFormId && (
                <form onSubmit={handleSubmitSurvey} className="border-t border-slate-200 pt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="m-area" className="block text-xs font-medium text-slate-700 mb-1">
                      Measured Area (sqm)
                    </label>
                    <input
                      id="m-area"
                      type="number"
                      required
                      value={measuredArea}
                      onChange={(e) => setMeasuredArea(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-mismatch" className="block text-xs font-medium text-slate-700 mb-1">
                      Mismatch (%)
                    </label>
                    <input
                      id="m-mismatch"
                      type="number"
                      step="0.1"
                      required
                      value={mismatchPct}
                      onChange={(e) => setMismatchPct(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label htmlFor="m-notes" className="block text-xs font-medium text-slate-700 mb-1">
                      Field Notes
                    </label>
                    <input
                      id="m-notes"
                      type="text"
                      required
                      value={encroachmentNotes}
                      onChange={(e) => setEncroachmentNotes(e.target.value)}
                      className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-3 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSurveyFormId(null)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-md"
                    >
                      Cancel
                    </button>
                    <button type="submit" className="px-4 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md">
                      Submit Survey
                    </button>
                  </div>
                </form>
              )}
            </section>
          )}

          {/* FINANCE OFFICER: PFMS Compensation & Land Revenue Summary */}
          {(user?.role === 'FINANCE_OFFICER' || user?.role === 'SUPER_ADMIN') && (
            <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">PFMS Compensation Disbursement Desk</h2>
                  <div className="mt-0.5">
                    <SimulatedBadge source="PFMS" isSimulated />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleExportCsv('/land-revenue/export', 'land-revenue-summary.csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Revenue CSV
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-2 pr-4 font-medium">Plot</th>
                      <th className="py-2 pr-4 font-medium">Beneficiary</th>
                      <th className="py-2 pr-4 font-medium">Masked Bank</th>
                      <th className="py-2 pr-4 font-medium text-right">Amount</th>
                      <th className="py-2 pr-4 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.compensations.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-mono-tabular font-semibold">{c.plot.plotCode}</td>
                        <td className="py-2.5 pr-4">{c.beneficiary.name}</td>
                        <td className="py-2.5 pr-4 font-mono-tabular text-slate-600">
                          {c.beneficiary.bankAccountMasked || '-'}
                        </td>
                        <td className="py-2.5 pr-4 text-right font-mono-tabular font-semibold">
                          {formatInr(c.amountInr)}
                        </td>
                        <td className="py-2.5 pr-4 font-medium">{c.status}</td>
                        <td className="py-2.5 text-right">
                          {c.status !== 'DISBURSED' && (
                            <button
                              type="button"
                              onClick={() => void handleDisburseCompensation(c.id, c.plot.plotCode)}
                              className="px-2.5 py-1 bg-blue-700 text-white rounded hover:bg-blue-800 whitespace-nowrap"
                            >
                              Disburse PFMS
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* GRIEVANCE OFFICER & LANDOWNER Grievance Operations */}
          {(user?.role === 'GRIEVANCE_OFFICER' || user?.role === 'LANDOWNER') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">
                  {user.role === 'LANDOWNER' ? 'My Grievances' : 'Grievance Resolution Queue'}
                </h2>
                {data.grievances.length === 0 ? (
                  <p className="text-xs text-slate-500">No grievance tickets recorded.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {data.grievances.map((g) => (
                      <div key={g.id} className="py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {g.ticketNo} · {g.plot.plotCode}
                          </span>
                          <span className="font-medium text-slate-700">{g.status}</span>
                        </div>
                        <p className="font-medium text-slate-800">{g.subject}</p>
                        <p className="text-slate-600">{g.description}</p>
                        {user.role === 'GRIEVANCE_OFFICER' && g.status !== 'RESOLVED' && (
                          <div className="pt-1 flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleGrievanceDecision(g.id, 'UNDER_REVIEW')}
                              className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50"
                            >
                              Mark Under Review
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleGrievanceDecision(g.id, 'RESOLVED')}
                              className="px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                            >
                              Resolve
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {user.role === 'LANDOWNER' && (
                <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-slate-900">Submit New Grievance (My Parcels)</h2>
                  <form onSubmit={handleCreateGrievance} className="space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="grv-plot" className="block font-medium text-slate-700 mb-1">
                          Parcel
                        </label>
                        <select
                          id="grv-plot"
                          value={grievancePlotId}
                          onChange={(e) => setGrievancePlotId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                        >
                          {data.plots.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.plotCode} · {p.village}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="grv-cat" className="block font-medium text-slate-700 mb-1">
                          Category
                        </label>
                        <select
                          id="grv-cat"
                          value={grievanceCategory}
                          onChange={(e) => setGrievanceCategory(e.target.value)}
                          className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                        >
                          <option value="COMPENSATION_AMOUNT">Compensation Amount</option>
                          <option value="SURVEY_BOUNDARY">Survey Boundary</option>
                          <option value="OWNERSHIP_DISPUTE">Ownership Share</option>
                          <option value="DOCUMENT_VERIFICATION">Document Verification</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="grv-subj" className="block font-medium text-slate-700 mb-1">
                        Subject
                      </label>
                      <input
                        id="grv-subj"
                        type="text"
                        required
                        minLength={5}
                        value={grievanceSubject}
                        onChange={(e) => setGrievanceSubject(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md"
                      />
                    </div>
                    <div>
                      <label htmlFor="grv-desc" className="block font-medium text-slate-700 mb-1">
                        Details
                      </label>
                      <textarea
                        id="grv-desc"
                        rows={2}
                        required
                        minLength={10}
                        value={grievanceDesc}
                        onChange={(e) => setGrievanceDesc(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-md"
                      />
                    </div>
                    <button type="submit" className="px-4 py-2 bg-blue-700 text-white font-medium rounded-md">
                      Submit Grievance
                    </button>
                  </form>
                </section>
              )}
            </div>
          )}

          {/* Embedded Corridor GIS Map */}
          <section className="space-y-2">
            <h2 className="text-sm font-semibold text-slate-900">
              {user?.role === 'LANDOWNER' ? 'My Parcels Map' : 'Corridor & Parcel Map'}
            </h2>
            <MapView projects={data.projects} heightClass="h-[420px]" refreshTick={eventTick} />
          </section>
        </div>
      )}
    </AppShell>
  );
}
