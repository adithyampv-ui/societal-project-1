import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Download,
  Edit3,
  Eye,
  FileDown,
  Lock,
  MessageSquareWarning,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { MapContainer, Polygon, TileLayer } from 'react-leaflet';
import { AppShell } from '../components/AppShell.tsx';
import { PlotStatusTracker } from '../components/PlotStatusTracker.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api, formatInr, formatNumber } from '../services/api.ts';
import type { DashboardData, Plot } from '../types/portal.ts';
import { getDisplayStatusBadge, isLandownerPlotEditable } from '../utils/plotWorkflow.ts';

export function MyLandsPage() {
  const { eventTick } = useAuth();
  const navigate = useNavigate();

  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [villageFilter, setVillageFilter] = useState('');

  const [selectedPlot, setSelectedPlot] = useState<Plot | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Grievance drawer form
  const [grievancePlot, setGrievancePlot] = useState<Plot | null>(null);
  const [grvCategory, setGrvCategory] = useState('COMPENSATION_AMOUNT');
  const [grvSubject, setGrvSubject] = useState('');
  const [grvDesc, setGrvDesc] = useState('');

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const res = await api.get('/dashboard');
      setDashboard(res.data);
      if (selectedPlot) {
        const refreshed = (res.data.plots as Plot[]).find((p) => p.id === selectedPlot.id);
        if (refreshed) setSelectedPlot(refreshed);
      }
    } catch {
      setError('Unable to load your land records.');
    } finally {
      setLoading(false);
    }
  }, [selectedPlot]);

  useEffect(() => {
    void loadData();
  }, [loadData, eventTick]);

  const plots = dashboard?.plots ?? [];

  const villageOptions = useMemo(
    () => Array.from(new Set(plots.map((p) => p.village))).sort(),
    [plots],
  );

  const filteredPlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plots.filter((p) => {
      const badge = getDisplayStatusBadge(p).label;
      if (statusFilter && badge !== statusFilter) return false;
      if (villageFilter && p.village !== villageFilter) return false;
      if (q) {
        const matches =
          p.plotCode.toLowerCase().includes(q) ||
          p.surveyNumber.toLowerCase().includes(q) ||
          p.village.toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [plots, search, statusFilter, villageFilter]);

  const summary = useMemo(() => {
    const totalAreaAcres = plots.reduce(
      (s, p) => s + (p.areaAcres && p.areaAcres > 0 ? p.areaAcres : p.areaSqm / 4046.8564224),
      0,
    );
    const totalValue = plots.reduce((s, p) => s + (p.marketValueInr || 0), 0);
    const received = dashboard?.kpis.compensation.disbursedInr ?? 0;
    const pending =
      (dashboard?.kpis.compensation.pendingInr ?? 0) +
      (dashboard?.kpis.compensation.sanctionedInr ?? 0);
    return {
      totalPlots: plots.length,
      totalAreaAcres: totalAreaAcres.toFixed(2),
      totalValue,
      received,
      pending,
    };
  }, [plots, dashboard]);

  async function handleDownloadRecordPdf() {
    setError(null);
    try {
      const res = await api.get('/plots/my-record.pdf', { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'my-land-records.pdf';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Failed to download PDF record.');
    }
  }

  async function handleDownloadDoc(docId: string, fileName: string) {
    setError(null);
    try {
      const res = await api.get(`/documents/${docId}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('Unable to download supporting document.');
    }
  }

  async function handleDeletePlot(plotId: string) {
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/plots/${plotId}`);
      setConfirmDeleteId(null);
      if (selectedPlot?.id === plotId) setSelectedPlot(null);
      setNotice('Parcel deleted successfully.');
      await loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Cannot delete this parcel.');
    }
  }

  async function handleRaiseGrievance(e: React.FormEvent) {
    e.preventDefault();
    if (!grievancePlot) return;
    setError(null);
    try {
      const res = await api.post('/grievances', {
        plotId: grievancePlot.id,
        category: grvCategory,
        priority: 'MEDIUM',
        subject: grvSubject,
        description: grvDesc,
      });
      setNotice(`Grievance ${res.data.grievance?.ticketNo ?? ''} filed for ${grievancePlot.plotCode}.`);
      setGrievancePlot(null);
      setGrvSubject('');
      setGrvDesc('');
      await loadData();
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setError(msg || 'Failed to file grievance.');
    }
  }

  return (
    <AppShell
      title="My Lands"
      lastSyncedAt={dashboard?.generatedAt}
      onRefresh={() => void loadData()}
    >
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

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Total Plots</p>
          <p className="mt-1 text-xl font-bold font-mono-tabular text-slate-900">
            {formatNumber(summary.totalPlots)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Total Area</p>
          <p className="mt-1 text-xl font-bold font-mono-tabular text-slate-900">
            {summary.totalAreaAcres} ac
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Estimated Land Value</p>
          <p className="mt-1 text-xl font-bold font-mono-tabular text-slate-900">
            {formatInr(summary.totalValue)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Compensation Received</p>
          <p className="mt-1 text-xl font-bold font-mono-tabular text-emerald-700">
            {formatInr(summary.received)}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Compensation Pending</p>
          <p className="mt-1 text-xl font-bold font-mono-tabular text-amber-700">
            {formatInr(summary.pending)}
          </p>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-xs">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Plot ID, Survey No., Village..."
              aria-label="Search my lands"
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="">All Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Submitted">Submitted</option>
            <option value="Surveyed">Surveyed</option>
            <option value="Notified">Notified</option>
            <option value="Approved">Approved</option>
            <option value="Paid">Paid</option>
          </select>
          <select
            aria-label="Filter by village"
            value={villageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="">All Villages</option>
            {villageOptions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadRecordPdf()}
            data-testid="download-record-pdf-btn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md bg-white hover:bg-slate-50 text-slate-700"
          >
            <Download className="w-3.5 h-3.5" />
            Download my land record as PDF
          </button>
          <Link
            to="/landowner/add-land"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Land
          </Link>
        </div>
      </div>

      {/* Empty State or Table */}
      {loading ? (
        <div className="h-48 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : plots.length === 0 ? (
        <div
          data-testid="my-lands-empty-state"
          className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-3"
        >
          <p className="text-base font-semibold text-slate-900">You haven't added any land yet</p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Register your land parcel with survey numbers, boundaries, and RTC/deed documents to track acquisition notices and compensation.
          </p>
          <Link
            to="/landowner/add-land"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Land
          </Link>
        </div>
      ) : (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Plot ID</th>
                  <th className="py-2.5 px-4 font-medium">Survey No.</th>
                  <th className="py-2.5 px-4 font-medium">Village</th>
                  <th className="py-2.5 px-4 font-medium">Area</th>
                  <th className="py-2.5 px-4 font-medium">Land Use</th>
                  <th className="py-2.5 px-4 font-medium">Status</th>
                  <th className="py-2.5 px-4 font-medium">Last Updated</th>
                  <th className="py-2.5 px-4 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPlots.map((plot) => {
                  const badge = getDisplayStatusBadge(plot);
                  const editable = isLandownerPlotEditable(plot);
                  return (
                    <tr
                      key={plot.id}
                      className="hover:bg-slate-50 cursor-pointer"
                      onClick={() => setSelectedPlot(plot)}
                    >
                      <td className="py-2.5 px-4 font-mono-tabular font-semibold text-slate-900">
                        {plot.plotCode}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-700">
                        {plot.surveyNumber}
                        {plot.subDivision ? `/${plot.subDivision}` : ''}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {plot.village}
                        {plot.district ? `, ${plot.district}` : ''}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-700">
                        {plot.areaAcres ?? (plot.areaSqm / 4046.8564).toFixed(2)} ac
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{plot.landType}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-medium ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-500 whitespace-nowrap">
                        {plot.updatedAt ? new Date(plot.updatedAt).toLocaleDateString() : '-'}
                      </td>
                      <td
                        className="py-2.5 px-4 text-right space-x-1.5 whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedPlot(plot)}
                          title="View Details"
                          className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 rounded hover:bg-slate-100 text-slate-700"
                        >
                          <Eye className="w-3 h-3" />
                          View
                        </button>
                        {editable ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/landowner/add-land?edit=${plot.id}`, { state: { editPlot: plot } })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 border border-blue-300 rounded hover:bg-blue-50 text-blue-700"
                            >
                              <Edit3 className="w-3 h-3" />
                              Edit
                            </button>
                            {confirmDeleteId === plot.id ? (
                              <button
                                type="button"
                                onClick={() => void handleDeletePlot(plot.id)}
                                className="px-2 py-1 bg-red-700 text-white rounded hover:bg-red-800"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(plot.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 border border-red-200 rounded hover:bg-red-50 text-red-700"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setGrievancePlot(plot)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-amber-300 rounded hover:bg-amber-50 text-amber-800"
                          >
                            <MessageSquareWarning className="w-3 h-3" />
                            Grievance
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Plot Detail Drawer */}
      {selectedPlot && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
          role="dialog"
          aria-label={`Details for ${selectedPlot.plotCode}`}
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto p-6 space-y-5 shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold font-mono-tabular text-slate-900">
                    {selectedPlot.plotCode}
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded border text-xs font-medium ${getDisplayStatusBadge(selectedPlot).className}`}
                  >
                    {getDisplayStatusBadge(selectedPlot).label}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Survey No. {selectedPlot.surveyNumber}
                  {selectedPlot.subDivision ? `/${selectedPlot.subDivision}` : ''} · {selectedPlot.village},{' '}
                  {selectedPlot.taluk}
                  {selectedPlot.district ? `, ${selectedPlot.district}` : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close drawer"
                onClick={() => setSelectedPlot(null)}
                className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isLandownerPlotEditable(selectedPlot) && (
              <div className="border border-amber-200 bg-amber-50 text-amber-900 text-xs px-3.5 py-2.5 rounded-md flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Parcel is locked for editing after entering {getDisplayStatusBadge(selectedPlot).label} stage.
                </span>
                <button
                  type="button"
                  onClick={() => setGrievancePlot(selectedPlot)}
                  className="px-2.5 py-1 bg-white border border-amber-300 rounded font-medium hover:bg-amber-100"
                >
                  Raise Grievance
                </button>
              </div>
            )}

            {/* 5-step Timeline */}
            <div className="border border-slate-200 rounded-lg p-4 space-y-2">
              <h3 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                Acquisition Timeline
              </h3>
              <PlotStatusTracker plot={selectedPlot} />
            </div>

            {/* Parcel Map */}
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-800">Parcel Boundary</span>
                <span className="font-mono-tabular text-slate-500">
                  {selectedPlot.latitude.toFixed(5)}, {selectedPlot.longitude.toFixed(5)}
                </span>
              </div>
              <div className="h-48">
                <MapContainer
                  center={[selectedPlot.latitude, selectedPlot.longitude]}
                  zoom={15}
                  className="h-full w-full"
                >
                  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                  {selectedPlot.geometryGeoJson?.coordinates?.[0] && (
                    <Polygon
                      positions={selectedPlot.geometryGeoJson.coordinates[0].map(
                        ([lng, lat]) => [lat, lng] as [number, number],
                      )}
                      pathOptions={{ color: '#1d4ed8', fillColor: '#3b82f6', fillOpacity: 0.3 }}
                    />
                  )}
                </MapContainer>
              </div>
            </div>

            {/* Compensation & Details Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Estimated Value</p>
                <p className="font-mono-tabular font-semibold text-slate-900 mt-0.5">
                  {formatInr(selectedPlot.marketValueInr || 0)}
                </p>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Total Award (1.85x)</p>
                <p className="font-mono-tabular font-semibold text-emerald-700 mt-0.5">
                  {formatInr(selectedPlot.compensationAmountInr)}
                </p>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Compensation Status</p>
                <p className="font-semibold text-slate-900 mt-0.5">{selectedPlot.compensationStatus}</p>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Soil / Irrigation</p>
                <p className="font-medium text-slate-800 mt-0.5">
                  {selectedPlot.soilType || '-'} · {selectedPlot.irrigationSource || '-'}
                </p>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Current Crop / Income</p>
                <p className="font-medium text-slate-800 mt-0.5">
                  {selectedPlot.currentCrop || '-'} ({formatInr(selectedPlot.annualCropRevenueInr || 0)}/yr)
                </p>
              </div>
              <div className="border border-slate-200 rounded p-3">
                <p className="text-slate-500">Loan / Encumbrance</p>
                <p className="font-medium text-slate-800 mt-0.5">
                  {selectedPlot.hasLoan
                    ? `${selectedPlot.loanBank || 'Yes'} (${formatInr(selectedPlot.loanAmountInr || 0)})`
                    : 'Clear / None'}
                </p>
              </div>
            </div>

            {/* Uploaded Documents */}
            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-slate-800 uppercase tracking-wider">Uploaded Documents</h3>
              {(selectedPlot.plotDocuments?.length ?? 0) > 0 ? (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {selectedPlot.plotDocuments!.map((doc) => (
                    <li key={doc.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-slate-900">{doc.fileName}</p>
                        <p className="text-[11px] text-slate-500">
                          {doc.docType} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleDownloadDoc(doc.id, doc.fileName)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-medium text-slate-700"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        Download
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (selectedPlot.documentsJson?.length ?? 0) > 0 ? (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {selectedPlot.documentsJson!.map((d, i) => (
                    <li key={i} className="px-3.5 py-2 text-slate-700">
                      {d.name} ({d.category || d.docType || 'Document'})
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-slate-500">No documents attached to this parcel.</p>
              )}
            </div>

            {/* Official Notices / Stage History */}
            <div className="space-y-2 text-xs">
              <h3 className="font-semibold text-slate-800 uppercase tracking-wider">
                Official Notices & Stage History
              </h3>
              {(selectedPlot.stageHistory?.length ?? 0) === 0 ? (
                <p className="text-slate-500">No statutory notices issued yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-200 rounded-md">
                  {selectedPlot.stageHistory!.map((h) => (
                    <li key={h.id} className="px-3.5 py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900">{h.toStage.replace(/_/g, ' ')}</span>
                        <span className="font-mono-tabular text-slate-400">
                          {new Date(h.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      {h.remarks && <p className="text-slate-600">{h.remarks}</p>}
                      {h.gazetteRef && (
                        <p className="font-mono-tabular text-blue-700">Gazette Ref: {h.gazetteRef}</p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Raise Grievance Modal */}
      {grievancePlot && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
          role="dialog"
          aria-label="Raise Grievance"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm font-semibold text-slate-900">
                Raise Grievance — {grievancePlot.plotCode}
              </h3>
              <button
                type="button"
                onClick={() => setGrievancePlot(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRaiseGrievance} className="space-y-3">
              <div>
                <label htmlFor="ml-grv-cat" className="block font-medium text-slate-700 mb-1">
                  Category
                </label>
                <select
                  id="ml-grv-cat"
                  value={grvCategory}
                  onChange={(e) => setGrvCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="COMPENSATION_AMOUNT">Compensation Amount</option>
                  <option value="SURVEY_BOUNDARY">Survey Boundary</option>
                  <option value="OWNERSHIP_DISPUTE">Ownership Share</option>
                  <option value="DOCUMENT_VERIFICATION">Document Verification</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>
              <div>
                <label htmlFor="ml-grv-subj" className="block font-medium text-slate-700 mb-1">
                  Subject
                </label>
                <input
                  id="ml-grv-subj"
                  type="text"
                  required
                  minLength={5}
                  value={grvSubject}
                  onChange={(e) => setGrvSubject(e.target.value)}
                  placeholder="Summary of objection or correction"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label htmlFor="ml-grv-desc" className="block font-medium text-slate-700 mb-1">
                  Details
                </label>
                <textarea
                  id="ml-grv-desc"
                  rows={3}
                  required
                  minLength={10}
                  value={grvDesc}
                  onChange={(e) => setGrvDesc(e.target.value)}
                  placeholder="Provide full details for officer review..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setGrievancePlot(null)}
                  className="px-3 py-1.5 border border-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800"
                >
                  Submit Grievance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
