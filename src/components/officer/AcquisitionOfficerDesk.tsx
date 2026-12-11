import { useMemo, useState } from 'react';
import { CheckCircle2, Download, FileBadge2, Link2 } from 'lucide-react';
import { api, formatInr, formatNumber, formatStageLabel } from '../../services/api.ts';
import type { Plot, Project, SurveyRecord } from '../../types/portal.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { getDisplayStatusBadge } from '../../utils/plotWorkflow.ts';

type AcquisitionTab = 'SURVEYED' | 'NOTIFIED' | 'APPROVED' | 'ALL';

type ModalMode =
  | { kind: 'NOTICE'; plot: Plot }
  | { kind: 'APPROVE'; plot: Plot }
  | { kind: 'LINK_PROJECT'; plot: Plot }
  | null;

export function AcquisitionOfficerDesk({
  plots,
  projects,
  surveys,
  onUpdated,
  onExportCsv,
}: {
  plots: Plot[];
  projects: Project[];
  surveys: SurveyRecord[];
  onUpdated: () => Promise<void>;
  onExportCsv: () => void;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<AcquisitionTab>('SURVEYED');
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<ModalMode>(null);
  const [noticeStage, setNoticeStage] = useState<'SECTION_4_NOTICE' | 'SECTION_11_PRELIM'>('SECTION_4_NOTICE');
  const [gazetteRef, setGazetteRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [targetProjectId, setTargetProjectId] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reviewQueue = useMemo(
    () => surveys.filter((s) => s.status === 'SUBMITTED' || s.status === 'MISMATCH_FOUND'),
    [surveys],
  );

  const filteredPlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plots.filter((p) => {
      if (q) {
        const matches =
          p.plotCode.toLowerCase().includes(q) ||
          p.village.toLowerCase().includes(q) ||
          p.surveyNumber.toLowerCase().includes(q) ||
          p.project.code.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (tab === 'SURVEYED') {
        const badge = getDisplayStatusBadge(p).label;
        return badge === 'Surveyed' || badge === 'Submitted' || p.acquisitionStage === 'SURVEY_COMPLETED';
      }
      if (tab === 'NOTIFIED') {
        return p.acquisitionStage === 'SECTION_4_NOTICE' || p.acquisitionStage === 'SECTION_11_PRELIM';
      }
      if (tab === 'APPROVED') {
        return p.acquisitionStage === 'AWARD_DECLARED' || p.acquisitionStage === 'COMPENSATION_PAID' || p.acquisitionStage === 'POSSESSION_TAKEN';
      }
      return true;
    });
  }, [plots, search, tab]);

  async function handleReviewSurvey(surveyId: string, plotCode: string, decision: 'APPROVED' | 'RETURNED') {
    setSubmitting(true);
    try {
      await api.post(`/surveys/${surveyId}/review`, {
        decision,
        ...(decision === 'RETURNED' ? { revisionNotes: 'Re-verify boundary pegs and re-submit ETS sketch.' } : {}),
      });
      showToast({
        title: decision === 'APPROVED' ? `Survey approved for ${plotCode}` : `Survey returned for ${plotCode}`,
        message: decision === 'APPROVED' ? 'Parcel is ready for Section 4 notice.' : 'Sent back to Survey Officer queue.',
        tone: decision === 'APPROVED' ? 'success' : 'warning',
      });
      await onUpdated();
    } catch {
      showToast({ title: 'Survey review failed', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  function openModal(kind: 'NOTICE' | 'APPROVE' | 'LINK_PROJECT', plot: Plot) {
    setModal({ kind, plot });
    setTargetProjectId(plot.projectId);
    if (kind === 'NOTICE') {
      setNoticeStage(plot.acquisitionStage === 'SECTION_4_NOTICE' ? 'SECTION_11_PRELIM' : 'SECTION_4_NOTICE');
      setGazetteRef(`GAZ-KA-2026-${plot.plotCode.replace(/[^0-9]/g, '') || '101'}`);
      setRemarks('RFCTLARR statutory notice issued by CALA office');
    } else if (kind === 'APPROVE') {
      setGazetteRef(`AWARD-CALA-${plot.plotCode.replace(/[^0-9]/g, '') || '101'}`);
      setRemarks('Acquisition award declared and sanctioned for compensation disbursement');
    } else {
      setRemarks(`Aligned ${plot.plotCode} to acquisition corridor project`);
    }
  }

  async function handleModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!modal) return;
    setSubmitting(true);
    try {
      if (modal.kind === 'LINK_PROJECT') {
        const res = await api.patch(`/plots/${modal.plot.id}/project`, {
          projectId: targetProjectId,
          remarks,
        });
        const nextCode = res.data?.plot?.project?.code ?? 'selected project';
        showToast({
          title: `${modal.plot.plotCode} linked to ${nextCode}`,
          message: 'Project corridor assignment saved and recorded in audit log.',
          tone: 'success',
        });
      } else {
        const toStage = modal.kind === 'NOTICE' ? noticeStage : 'AWARD_DECLARED';
        await api.patch(`/plots/${modal.plot.id}/stage`, {
          toStage,
          gazetteRef: gazetteRef.trim() || undefined,
          remarks: remarks.trim() || undefined,
        });
        showToast({
          title:
            modal.kind === 'NOTICE'
              ? `Notice issued for ${modal.plot.plotCode}`
              : `Acquisition approved for ${modal.plot.plotCode}`,
          message: `Moved parcel to ${formatStageLabel(toStage)}.`,
          tone: 'success',
        });
      }
      setModal(null);
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to update parcel', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Parcel Acquisition Action Desk */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">CALA Acquisition Action Desk</h2>
            <p className="text-xs text-slate-500">
              Issue statutory notices for surveyed plots, approve acquisition awards, and link plots to corridors
            </p>
          </div>
          <button
            type="button"
            onClick={onExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 border border-slate-200 rounded-md p-0.5 bg-slate-50 text-xs">
            {(
              [
                ['SURVEYED', 'Surveyed / Ready'],
                ['NOTIFIED', 'Notified'],
                ['APPROVED', 'Approved / Paid'],
                ['ALL', 'All Parcels'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
                  tab === key ? 'bg-white text-slate-900 shadow-xs border border-slate-200' : 'text-slate-600'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter plot ID, village, corridor..."
            aria-label="Filter acquisition parcels"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-60"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Plot / Corridor</th>
                <th className="py-2 pr-4 font-medium">Location &amp; Survey</th>
                <th className="py-2 pr-4 font-medium text-right">Area (sqm)</th>
                <th className="py-2 pr-4 font-medium text-right">Est. Award</th>
                <th className="py-2 pr-4 font-medium">Stage &amp; Status</th>
                <th className="py-2 text-right font-medium">CALA Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPlots.slice(0, 20).map((p) => {
                const badge = getDisplayStatusBadge(p);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <p className="font-mono-tabular font-semibold text-slate-900">{p.plotCode}</p>
                      <p className="text-slate-500">{p.project.code}</p>
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="text-slate-800 font-medium">
                        {p.village}, {p.taluk}
                      </p>
                      <p className="font-mono-tabular text-slate-500">
                        {p.surveyNumber.startsWith('Sy.') ? p.surveyNumber : `Sy. ${p.surveyNumber}`}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular">{formatNumber(p.areaSqm)}</td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular font-semibold">
                      {formatInr(p.compensationAmountInr)}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{badge.label}</p>
                      <p className="text-[11px] text-slate-500">{formatStageLabel(p.acquisitionStage)}</p>
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openModal('NOTICE', p)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-amber-300 bg-amber-50 text-amber-900 rounded hover:bg-amber-100 font-medium"
                        >
                          <FileBadge2 className="w-3 h-3" />
                          Issue Notice
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal('APPROVE', p)}
                          className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800 font-medium"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          Approve Acquisition
                        </button>
                        <button
                          type="button"
                          onClick={() => openModal('LINK_PROJECT', p)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 text-slate-700 rounded hover:bg-slate-100 font-medium"
                        >
                          <Link2 className="w-3 h-3" />
                          Link Project
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPlots.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No parcels match the current stage or search filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Cadastral Survey Review Queue */}
      {reviewQueue.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Submitted Survey Review Queue</h2>
            <p className="text-xs text-slate-500">Approve verified ETS reports or return flagged parcels to Surveyor</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Plot</th>
                  <th className="py-2 pr-4 font-medium text-right">Measured Area</th>
                  <th className="py-2 pr-4 font-medium text-right">Mismatch</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 font-medium">Survey Notes</th>
                  <th className="py-2 text-right font-medium">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {reviewQueue.slice(0, 15).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                      {s.plot?.plotCode} · {s.plot?.village}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular whitespace-nowrap">
                      {s.measuredAreaSqm ? `${formatNumber(s.measuredAreaSqm)} sqm` : '-'}
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular whitespace-nowrap">
                      {s.boundaryMismatchPct !== null ? `${s.boundaryMismatchPct}%` : '-'}
                    </td>
                    <td className="py-2.5 pr-4 font-medium whitespace-nowrap">
                      {s.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 max-w-xs truncate">
                      {s.encroachmentNotes || s.revisionNotes || '-'}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewSurvey(s.id, s.plot?.plotCode ?? 'Parcel', 'APPROVED')}
                        className="px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800"
                      >
                        Approve Survey
                      </button>
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => void handleReviewSurvey(s.id, s.plot?.plotCode ?? 'Parcel', 'RETURNED')}
                        className="px-2.5 py-1 border border-amber-400 text-amber-800 rounded hover:bg-amber-50"
                      >
                        Return
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {modal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="acq-modal-title"
        >
          <form onSubmit={handleModalSubmit} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <h3 id="acq-modal-title" className="text-sm font-semibold text-slate-900">
              {modal.kind === 'NOTICE'
                ? `Issue Acquisition Notice · ${modal.plot.plotCode}`
                : modal.kind === 'APPROVE'
                  ? `Approve Acquisition · ${modal.plot.plotCode}`
                  : `Link Plot to Project Corridor · ${modal.plot.plotCode}`}
            </h3>

            {modal.kind === 'NOTICE' && (
              <div>
                <label htmlFor="acq-notice-stage" className="block font-medium text-slate-700 mb-1">
                  Notification Stage
                </label>
                <select
                  id="acq-notice-stage"
                  value={noticeStage}
                  onChange={(e) => setNoticeStage(e.target.value as 'SECTION_4_NOTICE' | 'SECTION_11_PRELIM')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  <option value="SECTION_4_NOTICE">Section 4 Preliminary Notice</option>
                  <option value="SECTION_11_PRELIM">Section 11 / 3A Gazette Notice</option>
                </select>
              </div>
            )}

            {modal.kind === 'LINK_PROJECT' && (
              <div>
                <label htmlFor="acq-target-project" className="block font-medium text-slate-700 mb-1">
                  Acquisition Corridor Project
                </label>
                <select
                  id="acq-target-project"
                  value={targetProjectId}
                  onChange={(e) => setTargetProjectId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                >
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.code} — {proj.name} ({proj.corridorType})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(modal.kind === 'NOTICE' || modal.kind === 'APPROVE') && (
              <div>
                <label htmlFor="acq-gazette-ref" className="block font-medium text-slate-700 mb-1">
                  Gazette / Award Reference
                </label>
                <input
                  id="acq-gazette-ref"
                  type="text"
                  value={gazetteRef}
                  onChange={(e) => setGazetteRef(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            )}

            <div>
              <label htmlFor="acq-remarks" className="block font-medium text-slate-700 mb-1">
                CALA Official Remarks
              </label>
              <textarea
                id="acq-remarks"
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setModal(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                {modal.kind === 'NOTICE'
                  ? 'Confirm Issue Notice'
                  : modal.kind === 'APPROVE'
                    ? 'Confirm Approve Acquisition'
                    : 'Link to Project'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
