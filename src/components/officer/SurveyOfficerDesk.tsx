import { useMemo, useState } from 'react';
import { CheckCircle2, AlertTriangle, Compass } from 'lucide-react';
import { api, formatNumber } from '../../services/api.ts';
import type { SurveyRecord } from '../../types/portal.ts';
import { useToast } from '../../context/ToastContext.tsx';

type SurveyQueueTab = 'PENDING' | 'COMPLETED' | 'ALL';

export function SurveyOfficerDesk({
  surveys,
  onUpdated,
}: {
  surveys: SurveyRecord[];
  onUpdated: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<SurveyQueueTab>('PENDING');
  const [activeSurvey, setActiveSurvey] = useState<SurveyRecord | null>(null);
  const [measuredAreaSqm, setMeasuredAreaSqm] = useState('');
  const [mismatchPct, setMismatchPct] = useState('0.2');
  const [areaVerified, setAreaVerified] = useState(true);
  const [boundaryVerified, setBoundaryVerified] = useState(true);
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pending = surveys.filter(
      (s) => s.status === 'ASSIGNED' || s.status === 'RETURNED' || s.status === 'MISMATCH_FOUND',
    ).length;
    const completed = surveys.filter((s) => s.status === 'SUBMITTED' || s.status === 'APPROVED').length;
    return { pending, completed, all: surveys.length };
  }, [surveys]);

  const filtered = useMemo(() => {
    if (tab === 'PENDING') {
      return surveys.filter(
        (s) => s.status === 'ASSIGNED' || s.status === 'RETURNED' || s.status === 'MISMATCH_FOUND',
      );
    }
    if (tab === 'COMPLETED') {
      return surveys.filter((s) => s.status === 'SUBMITTED' || s.status === 'APPROVED');
    }
    return surveys;
  }, [surveys, tab]);

  function openVerifyDrawer(s: SurveyRecord) {
    setErrorMsg(null);
    setActiveSurvey(s);
    setMeasuredAreaSqm(String(s.measuredAreaSqm ?? s.plot?.areaSqm ?? 4047));
    setMismatchPct(String(s.boundaryMismatchPct ?? 0.2));
    setAreaVerified(s.areaVerified ?? true);
    setBoundaryVerified(s.boundaryVerified ?? true);
    setRemarks(s.encroachmentNotes || s.revisionNotes || 'ETS cadastral area and boundary pegs verified on site.');
  }

  async function submitDecision(outcome: 'SURVEYED' | 'MISMATCH_FOUND') {
    if (!activeSurvey) return;
    const areaNum = Number(measuredAreaSqm);
    const mismatchNum = Number(mismatchPct);
    if (!Number.isFinite(areaNum) || areaNum <= 0) {
      setErrorMsg('Measured area must be greater than zero.');
      return;
    }
    if (!Number.isFinite(mismatchNum) || mismatchNum < 0 || mismatchNum > 100) {
      setErrorMsg('Mismatch percentage must be between 0 and 100.');
      return;
    }
    if (!remarks.trim() || remarks.trim().length < 3) {
      setErrorMsg('Please enter field verification remarks.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.post(`/surveys/${activeSurvey.id}/submit`, {
        measuredAreaSqm: areaNum,
        boundaryMismatchPct: mismatchNum,
        encroachmentNotes: remarks.trim(),
        areaVerified: outcome === 'SURVEYED' ? areaVerified : false,
        boundaryVerified: outcome === 'SURVEYED' ? boundaryVerified : false,
        outcome,
      });

      const plotCode = activeSurvey.plot?.plotCode ?? 'Parcel';
      showToast({
        title: outcome === 'MISMATCH_FOUND' ? `Mismatch flagged on ${plotCode}` : `${plotCode} marked Surveyed`,
        message:
          outcome === 'MISMATCH_FOUND'
            ? `Recorded ${mismatchNum}% boundary variance and logged audit trail.`
            : `Verified ${formatNumber(areaNum)} sqm and queued for CALA notice.`,
        tone: outcome === 'MISMATCH_FOUND' ? 'warning' : 'success',
      });
      setActiveSurvey(null);
      await onUpdated();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Failed to save survey verification.';
      setErrorMsg(msg);
      showToast({ title: 'Survey update failed', message: msg, tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Cadastral Field Verification Queue</h2>
          <p className="text-xs text-slate-500">
            Open any pending parcel, verify recorded area &amp; boundaries, and mark Surveyed or Mismatch Found
          </p>
        </div>

        <div className="flex items-center gap-1 border border-slate-200 rounded-md p-0.5 bg-slate-50 text-xs">
          <button
            type="button"
            onClick={() => setTab('PENDING')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
              tab === 'PENDING' ? 'bg-white text-slate-900 shadow-xs border border-slate-200' : 'text-slate-600'
            }`}
          >
            Pending &amp; Mismatches ({counts.pending})
          </button>
          <button
            type="button"
            onClick={() => setTab('COMPLETED')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
              tab === 'COMPLETED' ? 'bg-white text-slate-900 shadow-xs border border-slate-200' : 'text-slate-600'
            }`}
          >
            Surveyed ({counts.completed})
          </button>
          <button
            type="button"
            onClick={() => setTab('ALL')}
            className={`px-2.5 py-1 rounded font-medium whitespace-nowrap ${
              tab === 'ALL' ? 'bg-white text-slate-900 shadow-xs border border-slate-200' : 'text-slate-600'
            }`}
          >
            All ({counts.all})
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-md p-6 text-center text-xs text-slate-500">
          No parcels in this survey queue view.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Parcel &amp; Survey No.</th>
                <th className="py-2 pr-4 font-medium">Location &amp; Owner</th>
                <th className="py-2 pr-4 font-medium text-right">Recorded Area</th>
                <th className="py-2 pr-4 font-medium">Survey Status</th>
                <th className="py-2 pr-4 font-medium">Remarks</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 25).map((s) => {
                const ownerName = s.plot?.owners?.[0]?.user?.name;
                const statusColor =
                  s.status === 'MISMATCH_FOUND' || s.status === 'RETURNED'
                    ? 'text-rose-700'
                    : s.status === 'APPROVED' || s.status === 'SUBMITTED'
                      ? 'text-emerald-700'
                      : 'text-amber-700';
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <p className="font-mono-tabular font-semibold text-slate-900">{s.plot?.plotCode}</p>
                      <p className="font-mono-tabular text-slate-500">
                        {s.plot?.surveyNumber?.startsWith('Sy.') ? s.plot.surveyNumber : `Sy. ${s.plot?.surveyNumber ?? '-'}`}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="text-slate-800 font-medium">
                        {s.plot?.village}
                        {s.plot?.district ? `, ${s.plot.district}` : ''}
                      </p>
                      <p className="text-slate-500">
                        {ownerName ? ownerName : s.plot?.project?.code || '-'}
                      </p>
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono-tabular whitespace-nowrap">
                      {s.plot?.areaSqm ? `${formatNumber(s.plot.areaSqm)} sqm` : '-'}
                    </td>
                    <td className={`py-2.5 pr-4 font-medium whitespace-nowrap ${statusColor}`}>
                      {s.status.replace(/_/g, ' ')}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-600 max-w-xs truncate">
                      {s.encroachmentNotes || s.revisionNotes || 'Awaiting field inspection'}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openVerifyDrawer(s)}
                        className="px-2.5 py-1 bg-blue-700 text-white rounded font-medium hover:bg-blue-800 whitespace-nowrap"
                      >
                        {s.status === 'ASSIGNED' || s.status === 'RETURNED' || s.status === 'MISMATCH_FOUND'
                          ? 'Open & Verify'
                          : 'Re-Verify'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeSurvey && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="survey-verify-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 id="survey-verify-title" className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Compass className="w-4 h-4 text-blue-700" />
                  Verify Parcel · {activeSurvey.plot?.plotCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeSurvey.plot?.village}
                  {activeSurvey.plot?.taluk ? `, ${activeSurvey.plot.taluk}` : ''} · Survey No.{' '}
                  <span className="font-mono-tabular">{activeSurvey.plot?.surveyNumber}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSurvey(null)}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-md p-3">
              <div>
                <p className="text-slate-500">Recorded Extent</p>
                <p className="font-mono-tabular font-semibold text-slate-900">
                  {activeSurvey.plot?.areaSqm ? `${formatNumber(activeSurvey.plot.areaSqm)} sqm` : '-'}
                  {activeSurvey.plot?.areaAcres ? ` (${activeSurvey.plot.areaAcres} ac)` : ''}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Coordinates (GPS)</p>
                <p className="font-mono-tabular font-semibold text-slate-900">
                  {activeSurvey.plot?.latitude?.toFixed(4) ?? '-'}, {activeSurvey.plot?.longitude?.toFixed(4) ?? '-'}
                </p>
              </div>
            </div>

            {errorMsg && (
              <div role="alert" className="text-xs bg-red-50 border border-red-200 text-red-800 px-3 py-2 rounded">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="sv-measured-area" className="block font-medium text-slate-700 mb-1">
                  Measured Area (sqm)
                </label>
                <input
                  id="sv-measured-area"
                  type="number"
                  min="1"
                  value={measuredAreaSqm}
                  onChange={(e) => setMeasuredAreaSqm(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="sv-mismatch-pct" className="block font-medium text-slate-700 mb-1">
                  Boundary Variance (%)
                </label>
                <input
                  id="sv-mismatch-pct"
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={mismatchPct}
                  onChange={(e) => setMismatchPct(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-4 text-xs">
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={areaVerified}
                  onChange={(e) => setAreaVerified(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Area matches RoR / Pahani
              </label>
              <label className="inline-flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={boundaryVerified}
                  onChange={(e) => setBoundaryVerified(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Boundary pegs &amp; sketch verified
              </label>
            </div>

            <div className="text-xs">
              <label htmlFor="sv-remarks" className="block font-medium text-slate-700 mb-1">
                Surveyor Field Remarks
              </label>
              <textarea
                id="sv-remarks"
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Note boundary alignment, encroachment checks, or mismatch details..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setActiveSurvey(null)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision('MISMATCH_FOUND')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-rose-300 bg-rose-50 text-rose-800 rounded-md hover:bg-rose-100 disabled:opacity-50"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Mismatch found
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitDecision('SURVEYED')}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium bg-emerald-700 text-white rounded-md hover:bg-emerald-800 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Surveyed
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
