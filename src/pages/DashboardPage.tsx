import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, FileText, MessageSquareWarning } from 'lucide-react';
import { AddLandPlotPanel } from '../components/AddLandPlotPanel.tsx';
import { AppShell } from '../components/AppShell.tsx';
import { ChartsPanel } from '../components/ChartsPanel.tsx';
import { MapView } from '../components/MapView.tsx';
import { AcquisitionOfficerDesk } from '../components/officer/AcquisitionOfficerDesk.tsx';
import { FinanceOfficerDesk } from '../components/officer/FinanceOfficerDesk.tsx';
import { GrievanceOfficerDesk } from '../components/officer/GrievanceOfficerDesk.tsx';
import { RecentActivityFeed } from '../components/officer/RecentActivityFeed.tsx';
import { SurveyOfficerDesk } from '../components/officer/SurveyOfficerDesk.tsx';
import { GrievanceStatusTracker, PlotStatusTracker } from '../components/PlotStatusTracker.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, formatInr, formatNumber } from '../services/api.ts';
import type { DashboardData, Plot } from '../types/portal.ts';

export function DashboardPage() {
  const { user, eventTick, streamConnected } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [grievancePlotId, setGrievancePlotId] = useState('');
  const [grievanceCategory, setGrievanceCategory] = useState('COMPENSATION_AMOUNT');
  const [grievancePriority, setGrievancePriority] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('MEDIUM');
  const [grievanceSubject, setGrievanceSubject] = useState('');
  const [grievanceDesc, setGrievanceDesc] = useState('');
  const grievanceFormRef = useRef<HTMLElement | null>(null);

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

  async function handleCreateGrievance(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.post('/grievances', {
        plotId: grievancePlotId,
        category: grievanceCategory,
        priority: grievancePriority,
        subject: grievanceSubject,
        description: grievanceDesc,
      });
      setGrievanceSubject('');
      setGrievanceDesc('');
      showToast({
        title: `Grievance ${res.data.grievance?.ticketNo ?? ''} submitted`,
        message: 'Assigned to the Grievance Redressal queue.',
        tone: 'success',
      });
      await loadDashboard();
    } catch {
      setError('Failed to submit grievance.');
      showToast({ title: 'Failed to submit grievance', tone: 'error' });
    }
  }

  async function handlePlotCreated(newPlot: Plot) {
    setError(null);
    showToast({
      title: `Plot ${newPlot.plotCode} submitted`,
      message: `${newPlot.village} (Sy. ${newPlot.surveyNumber}) queued for cadastral survey.`,
      tone: 'success',
    });
    setGrievancePlotId(newPlot.id);
    await loadDashboard();
  }

  function handleSelectPlotForGrievance(plot: Plot) {
    setGrievancePlotId(plot.id);
    grievanceFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
      showToast({ title: `Exported ${filename}`, tone: 'info' });
    } catch {
      setError('CSV export failed.');
      showToast({ title: 'CSV export failed', tone: 'error' });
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

      {data && (
        <div className="space-y-6">
          {/* Primary KPI Strip */}
          {user?.role === 'LANDOWNER' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-xs text-slate-500">Total Plots</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900" data-testid="kpi-total-plots">
                  {formatNumber(data.kpis.plotCount)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatNumber(data.kpis.openGrievances)} active grievances
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-xs text-slate-500">Total Area</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900" data-testid="kpi-total-area">
                  {data.kpis.totalAreaAcres ?? (data.kpis.totalAreaSqm / 4046.8564).toFixed(2)} acres
                </p>
                <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                  {formatNumber(data.kpis.totalAreaSqm)} sqm total
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-xs text-slate-500">Estimated Land Value</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900" data-testid="kpi-land-value">
                  {formatInr(data.kpis.totalMarketValueInr ?? 0)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Assessed parcel valuation</p>
              </div>

              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-xs text-slate-500">Expected Compensation</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700" data-testid="kpi-expected-comp">
                  {formatInr(data.kpis.expectedCompensationInr ?? data.kpis.compensation.totalInr)}
                </p>
                <p className="mt-1 text-xs text-slate-500 font-mono-tabular">
                  Disbursed {formatInr(data.kpis.compensation.disbursedInr)}
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-lg p-4">
                <p className="text-xs text-slate-500">Scoped Land Parcels</p>
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900" data-testid="kpi-total-plots">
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
                <p className="mt-1 text-2xl font-bold font-mono-tabular text-emerald-700" data-testid="kpi-disbursed-inr">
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
                <p className="mt-1 text-xs text-slate-500" data-testid="kpi-pending-actions">
                  {data.kpis.pendingSurveys} pending surveys · {data.kpis.openGrievances} open grievances
                </p>
              </div>
            </div>
          )}

          {/* LANDOWNER: Add Land Plot & My Plots 5-Step Status Tracker */}
          {user?.role === 'LANDOWNER' && (
            <div className="space-y-6">
              <AddLandPlotPanel projects={data.projects} onCreated={handlePlotCreated} />

              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">My Land Plots & Acquisition Tracker</h2>
                    <p className="text-xs text-slate-500">
                      Live stage progress across Submitted, Surveyed, Notified, Approved, and Paid milestones
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-mono-tabular text-slate-500">
                      {data.plots.length} {data.plots.length === 1 ? 'parcel' : 'parcels'}
                    </span>
                    <Link
                      to="/landowner/add-land"
                      className="px-2.5 py-1 text-xs font-medium bg-blue-700 text-white rounded hover:bg-blue-800"
                    >
                      Full Add Land Form
                    </Link>
                    <Link
                      to="/landowner/my-lands"
                      className="px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50 text-slate-700"
                    >
                      Open My Lands
                    </Link>
                  </div>
                </div>

                {data.plots.length === 0 ? (
                  <div className="border border-dashed border-slate-200 rounded-lg p-6 text-center space-y-2">
                    <p className="text-sm font-medium text-slate-800">You haven't added any land yet</p>
                    <p className="text-xs text-slate-500">
                      Use the quick form above or the full Add Land Details wizard to register your parcel.
                    </p>
                    <Link
                      to="/landowner/add-land"
                      className="inline-block px-3.5 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
                    >
                      Add Land
                    </Link>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {data.plots.map((plot) => {
                      const docCount = Array.isArray(plot.documentsJson) ? plot.documentsJson.length : 0;
                      const ownerShare = plot.owners?.[0]?.ownershipSharePct ?? 100;
                      return (
                        <div key={plot.id} className="py-4 first:pt-1 last:pb-1 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-tabular font-semibold text-sm text-slate-900">
                                  {plot.plotCode}
                                </span>
                                <span className="text-xs text-slate-700 font-medium">{plot.landType}</span>
                                <span className="text-xs text-slate-500">{plot.project.code}</span>
                              </div>
                              <p className="text-xs text-slate-600 mt-0.5">
                                {plot.village}, {plot.taluk}
                                {plot.district ? `, ${plot.district}` : ''} · Survey No.{' '}
                                <span className="font-mono-tabular font-medium text-slate-800">{plot.surveyNumber}</span>{' '}
                                · {plot.areaAcres ?? (plot.areaSqm / 4046.8564).toFixed(2)} acres (
                                {formatNumber(plot.areaSqm)} sqm) · Ownership {ownerShare}%
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-xs">
                              <div className="text-right">
                                <p className="text-[11px] text-slate-500">Land Value / Compensation</p>
                                <p className="font-mono-tabular font-semibold text-slate-900">
                                  {formatInr(plot.marketValueInr ?? 0)}{' '}
                                  <span className="text-emerald-700">/ {formatInr(plot.compensationAmountInr)}</span>
                                </p>
                              </div>
                              {docCount > 0 && (
                                <span className="inline-flex items-center gap-1 text-slate-600">
                                  <FileText className="w-3.5 h-3.5" />
                                  {docCount} {docCount === 1 ? 'doc' : 'docs'}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => handleSelectPlotForGrievance(plot)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50 font-medium text-slate-700"
                              >
                                <MessageSquareWarning className="w-3.5 h-3.5 text-amber-700" />
                                Raise Grievance
                              </button>
                            </div>
                          </div>

                          <PlotStatusTracker plot={plot} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* SUPER ADMIN: Live Recent Activity Feed & Integration Health (above the fold) */}
          {user?.role === 'SUPER_ADMIN' && data.adminExtras && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <RecentActivityFeed
                audits={data.adminExtras.recentAudits}
                openSecurityEventsCount={data.adminExtras.openSecurityEvents.length}
                streamConnected={streamConnected}
              />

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
            </div>
          )}

          {/* SURVEY OFFICER: Verify area & boundary, mark Surveyed or Mismatch Found */}
          {user?.role === 'SURVEY_OFFICER' && (
            <SurveyOfficerDesk surveys={data.surveys} onUpdated={loadDashboard} />
          )}

          {/* ACQUISITION OFFICER: Issue notice, approve acquisition, link plot to project & review surveys */}
          {(user?.role === 'ACQUISITION_OFFICER' || user?.role === 'SUPER_ADMIN') && (
            <AcquisitionOfficerDesk
              plots={data.plots}
              projects={data.projects}
              surveys={data.surveys}
              onUpdated={loadDashboard}
              onExportCsv={() => void handleExportCsv('/plots/export', 'acquisition-plots.csv')}
            />
          )}

          {/* FINANCE OFFICER: Calculate compensation, approve & mark Paid, pending payment list */}
          {(user?.role === 'FINANCE_OFFICER' || user?.role === 'SUPER_ADMIN') && (
            <FinanceOfficerDesk
              compensations={data.compensations}
              onUpdated={loadDashboard}
              onExportCsv={() => void handleExportCsv('/land-revenue/export', 'land-revenue-summary.csv')}
            />
          )}

          {/* GRIEVANCE OFFICER: Assign, escalate, resolve grievances with resolution note & date */}
          {user?.role === 'GRIEVANCE_OFFICER' && (
            <GrievanceOfficerDesk
              grievances={data.grievances}
              assignableOfficers={data.assignableOfficers ?? []}
              onUpdated={loadDashboard}
            />
          )}

          {/* LANDOWNER Grievance Operations */}
          {user?.role === 'LANDOWNER' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
                <h2 className="text-sm font-semibold text-slate-900">My Grievances & Tracking</h2>
                {data.grievances.length === 0 ? (
                  <p className="text-xs text-slate-500">No grievance tickets recorded.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {data.grievances.map((g) => (
                      <div key={g.id} className="py-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-tabular font-semibold text-slate-900">
                            {g.ticketNo} · {g.plot.plotCode} ({g.plot.village})
                          </span>
                          <span className="font-medium text-slate-700">
                            {g.priority ? `${g.priority} · ` : ''}
                            {g.status.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <p className="font-medium text-slate-800">{g.subject}</p>
                        <p className="text-slate-600">{g.description}</p>
                        <GrievanceStatusTracker status={g.status} ticketNo={g.ticketNo} />
                        {g.resolutionNotes && (
                          <p className="text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                            Officer Note: {g.resolutionNotes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section ref={grievanceFormRef} className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
                <h2 className="text-sm font-semibold text-slate-900">Submit New Grievance (My Parcels)</h2>
                <form onSubmit={handleCreateGrievance} className="space-y-3 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                            {p.plotCode} · {p.village} ({p.surveyNumber})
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
                        <option value="OTHER">Other</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="grv-priority" className="block font-medium text-slate-700 mb-1">
                        Priority
                      </label>
                      <select
                        id="grv-priority"
                        value={grievancePriority}
                        onChange={(e) =>
                          setGrievancePriority(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')
                        }
                        className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white"
                      >
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                        <option value="CRITICAL">Critical</option>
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
                      placeholder="e.g. Boundary peg verification requested"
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
                      placeholder="Describe the discrepancy or issue in detail..."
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
            </div>
          )}

          {/* Analytics Charts */}
          <ChartsPanel data={data} />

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
