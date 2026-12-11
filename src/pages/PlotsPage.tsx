import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download } from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { PlotStatusTracker } from '../components/PlotStatusTracker.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { api, formatInr, formatNumber, formatStageLabel } from '../services/api.ts';
import type { Plot, Project } from '../types/portal.ts';

const STAGES = [
  'IDENTIFIED',
  'SECTION_4_NOTICE',
  'SECTION_11_PRELIM',
  'SURVEY_COMPLETED',
  'AWARD_DECLARED',
  'COMPENSATION_PAID',
  'POSSESSION_TAKEN',
];

export function PlotsPage() {
  const { user, eventTick } = useAuth();
  const { showToast } = useToast();
  const [searchParams] = useSearchParams();
  const [plots, setPlots] = useState<Plot[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState(() => searchParams.get('search') || '');
  const [stageFilter, setStageFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedPlot, setSelectedPlot] = useState<Plot | null>(null);
  const [linkPlot, setLinkPlot] = useState<Plot | null>(null);
  const [nextStage, setNextStage] = useState('');
  const [targetProjectId, setTargetProjectId] = useState('');
  const [remarks, setRemarks] = useState('');

  const loadPlots = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (stageFilter) params.set('stage', stageFilter);
      const [plotsRes, projRes] = await Promise.all([api.get(`/plots?${params.toString()}`), api.get('/projects')]);
      setPlots(plotsRes.data.plots || []);
      setProjects(projRes.data.projects || []);
    } finally {
      setLoading(false);
    }
  }, [search, stageFilter]);

  useEffect(() => {
    void loadPlots();
  }, [loadPlots, eventTick]);

  const canAdvanceStage = user?.role === 'SUPER_ADMIN' || user?.role === 'ACQUISITION_OFFICER';
  const canExport =
    user?.role === 'SUPER_ADMIN' || user?.role === 'ACQUISITION_OFFICER' || user?.role === 'FINANCE_OFFICER';

  async function handleStageUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPlot || !nextStage) return;
    await api.patch(`/plots/${selectedPlot.id}/stage`, { toStage: nextStage, remarks });
    showToast({
      title: `Plot ${selectedPlot.plotCode} updated`,
      message: `Stage set to ${formatStageLabel(nextStage)}.`,
      tone: 'success',
    });
    setSelectedPlot(null);
    setRemarks('');
    await loadPlots();
  }

  async function handleLinkProject(e: React.FormEvent) {
    e.preventDefault();
    if (!linkPlot || !targetProjectId) return;
    const res = await api.patch(`/plots/${linkPlot.id}/project`, { projectId: targetProjectId, remarks });
    showToast({
      title: `${linkPlot.plotCode} linked to ${res.data?.plot?.project?.code ?? 'project'}`,
      tone: 'success',
    });
    setLinkPlot(null);
    setRemarks('');
    await loadPlots();
  }

  async function handleExport() {
    const res = await api.get('/plots/export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'plots-export.csv';
    a.click();
    URL.revokeObjectURL(url);
    showToast({ title: 'Exported plots-export.csv', tone: 'info' });
  }

  return (
    <AppShell title="Plots, Co-Ownership & Surveys" onRefresh={() => void loadPlots()}>
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search plot code, village, survey no..."
            aria-label="Search plots"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-64"
          />
          <select
            aria-label="Filter by acquisition stage"
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="">All Stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>
                {formatStageLabel(s)}
              </option>
            ))}
          </select>
        </div>

        {canExport && (
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading parcels...</div>
        ) : plots.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No parcels match the current filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Plot / Project</th>
                  <th className="py-2.5 px-4 font-medium">Location & Survey No</th>
                  <th className="py-2.5 px-4 font-medium">Co-Owners (Masked ID)</th>
                  <th className="py-2.5 px-4 font-medium text-right">Area (sqm)</th>
                  <th className="py-2.5 px-4 font-medium">Acquisition Stage</th>
                  <th className="py-2.5 px-4 font-medium text-right">Award (INR)</th>
                  <th className="py-2.5 px-4 font-medium">External Portal Data</th>
                  {canAdvanceStage && <th className="py-2.5 px-4 text-right font-medium">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plots.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 align-top">
                    <td className="py-3 px-4">
                      <p className="font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">{p.plotCode}</p>
                      <p className="text-slate-500 whitespace-nowrap">{p.project.code}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-slate-800">
                        {p.village}, {p.taluk}
                      </p>
                      <p className="font-mono-tabular text-slate-500">{p.surveyNumber}</p>
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      {p.owners.map((o) => (
                        <div key={o.id} className="text-slate-700">
                          <span>{o.ownerName}</span>{' '}
                          <span className="font-mono-tabular text-slate-500">({o.ownershipSharePct}%)</span>
                          {o.aadhaarMasked && (
                            <span className="block font-mono-tabular text-[11px] text-slate-400">
                              {o.aadhaarMasked}
                            </span>
                          )}
                        </div>
                      ))}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatNumber(p.areaSqm)}</td>
                    <td className="py-3 px-4 font-medium text-slate-800 space-y-1.5 min-w-[230px]">
                      <div>{formatStageLabel(p.acquisitionStage)}</div>
                      <PlotStatusTracker plot={p} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular font-semibold">
                      {formatInr(p.compensationAmountInr)}
                    </td>
                    <td className="py-3 px-4 space-y-1">
                      {p.externalRecords.length === 0 ? (
                        <span className="text-slate-400">No external sync yet</span>
                      ) : (
                        p.externalRecords.slice(0, 2).map((er) => (
                          <div key={er.id} className="whitespace-nowrap">
                            <SimulatedBadge source={er.source} isSimulated={er.isSimulated} />
                          </div>
                        ))
                      )}
                    </td>
                    {canAdvanceStage && (
                      <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPlot(p);
                            setNextStage(p.acquisitionStage);
                          }}
                          className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Update Stage
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLinkPlot(p);
                            setTargetProjectId(p.projectId);
                            setRemarks(`Linked ${p.plotCode} to corridor project`);
                          }}
                          className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          Link Project
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedPlot && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={handleStageUpdate} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Update Stage · {selectedPlot.plotCode}
            </h2>
            <div>
              <label htmlFor="stage-sel" className="block text-xs font-medium text-slate-700 mb-1">
                Target Acquisition Stage
              </label>
              <select
                id="stage-sel"
                value={nextStage}
                onChange={(e) => setNextStage(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>
                    {formatStageLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="stage-rem" className="block text-xs font-medium text-slate-700 mb-1">
                Gazette / CALA Remarks
              </label>
              <input
                id="stage-rem"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Section 3D notification published"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedPlot(null)}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md">
                Save Stage
              </button>
            </div>
          </form>
        </div>
      )}

      {linkPlot && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={handleLinkProject} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-6 space-y-4">
            <h2 className="text-base font-semibold text-slate-900">
              Link Plot to Project · {linkPlot.plotCode}
            </h2>
            <div>
              <label htmlFor="link-proj-sel" className="block text-xs font-medium text-slate-700 mb-1">
                Corridor Project
              </label>
              <select
                id="link-proj-sel"
                value={targetProjectId}
                onChange={(e) => setTargetProjectId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {projects.map((proj) => (
                  <option key={proj.id} value={proj.id}>
                    {proj.code} — {proj.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="link-proj-rem" className="block text-xs font-medium text-slate-700 mb-1">
                Alignment Remarks
              </label>
              <input
                id="link-proj-rem"
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkPlot(null)}
                className="px-3.5 py-2 text-xs border border-slate-300 rounded-md"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 text-xs font-medium bg-blue-700 text-white rounded-md">
                Save Link
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
