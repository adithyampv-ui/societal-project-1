import { useMemo, useState } from 'react';
import { AlertOctagon, CheckCircle2, UserCheck } from 'lucide-react';
import { api } from '../../services/api.ts';
import type { GrievanceRecord } from '../../types/portal.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { GrievanceStatusTracker } from '../PlotStatusTracker.tsx';

type GrievanceTab = 'ACTIVE' | 'ESCALATED' | 'RESOLVED' | 'ALL';

export function GrievanceOfficerDesk({
  grievances,
  assignableOfficers,
  onUpdated,
}: {
  grievances: GrievanceRecord[];
  assignableOfficers: Array<{ id: string; name: string; role: string; districtScope: string }>;
  onUpdated: () => Promise<void>;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<GrievanceTab>('ACTIVE');
  const [search, setSearch] = useState('');
  const [assignDraft, setAssignDraft] = useState<Record<string, string>>({});
  const [resolveTarget, setResolveTarget] = useState<GrievanceRecord | null>(null);
  const [escalateTarget, setEscalateTarget] = useState<GrievanceRecord | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [resolvedDate, setResolvedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [escalatePriority, setEscalatePriority] = useState<'HIGH' | 'CRITICAL'>('HIGH');
  const [escalateNote, setEscalateNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const counts = useMemo(() => {
    const active = grievances.filter((g) => g.status === 'OPEN' || g.status === 'UNDER_REVIEW' || g.status === 'ESCALATED').length;
    const escalated = grievances.filter((g) => g.status === 'ESCALATED').length;
    const resolved = grievances.filter((g) => g.status === 'RESOLVED' || g.status === 'REJECTED').length;
    return { active, escalated, resolved, all: grievances.length };
  }, [grievances]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return grievances.filter((g) => {
      if (q) {
        const hit =
          g.ticketNo.toLowerCase().includes(q) ||
          g.plot.plotCode.toLowerCase().includes(q) ||
          g.subject.toLowerCase().includes(q) ||
          g.plot.village.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (tab === 'ACTIVE') return g.status === 'OPEN' || g.status === 'UNDER_REVIEW' || g.status === 'ESCALATED';
      if (tab === 'ESCALATED') return g.status === 'ESCALATED';
      if (tab === 'RESOLVED') return g.status === 'RESOLVED' || g.status === 'REJECTED';
      return true;
    });
  }, [grievances, search, tab]);

  async function handleAssign(g: GrievanceRecord) {
    const officerId = assignDraft[g.id] ?? g.assignedToId ?? assignableOfficers[0]?.id;
    if (!officerId) return;
    setSubmitting(true);
    try {
      const res = await api.patch(`/grievances/${g.id}`, {
        assignedToId: officerId,
        status: g.status === 'OPEN' ? 'UNDER_REVIEW' : g.status,
      });
      const assigneeName = res.data?.grievance?.assignedTo?.name ?? 'Officer';
      showToast({
        title: `Assigned ${g.ticketNo} to ${assigneeName}`,
        message: `${g.plot.plotCode} moved to ${res.data?.grievance?.status?.replace(/_/g, ' ') || 'Under Review'}.`,
        tone: 'success',
      });
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to assign grievance', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmEscalate(e: React.FormEvent) {
    e.preventDefault();
    if (!escalateTarget) return;
    setSubmitting(true);
    try {
      await api.patch(`/grievances/${escalateTarget.id}`, {
        status: 'ESCALATED',
        priority: escalatePriority,
        resolutionNotes: escalateNote.trim() || 'Escalated to District Collector / CALA supervisory bench',
      });
      showToast({
        title: `Escalated ${escalateTarget.ticketNo}`,
        message: `Flagged at ${escalatePriority} priority and logged in audit trail.`,
        tone: 'warning',
      });
      setEscalateTarget(null);
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to escalate grievance', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmResolve(e: React.FormEvent) {
    e.preventDefault();
    if (!resolveTarget) return;
    if (resolutionNotes.trim().length < 3) {
      showToast({ title: 'Enter a resolution note before resolving', tone: 'error' });
      return;
    }
    setSubmitting(true);
    try {
      await api.patch(`/grievances/${resolveTarget.id}`, {
        status: 'RESOLVED',
        resolutionNotes: resolutionNotes.trim(),
        resolvedAt: resolvedDate,
      });
      showToast({
        title: `Resolved ${resolveTarget.ticketNo}`,
        message: `Closed on ${resolvedDate} with official resolution note.`,
        tone: 'success',
      });
      setResolveTarget(null);
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to resolve grievance', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Grievance Redressal Operations Desk</h2>
          <p className="text-xs text-slate-500">
            Assign officers, escalate critical objections, and resolve tickets with resolution notes &amp; date
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search ticket, plot ID, subject..."
          aria-label="Filter grievances"
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-60"
        />
      </div>

      <div className="flex flex-wrap items-center gap-1 border border-slate-200 rounded-md p-0.5 bg-slate-50 text-xs w-fit">
        {(
          [
            ['ACTIVE', `Active Queue (${counts.active})`],
            ['ESCALATED', `Escalated (${counts.escalated})`],
            ['RESOLVED', `Resolved (${counts.resolved})`],
            ['ALL', `All (${counts.all})`],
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

      {filtered.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-md p-6 text-center text-xs text-slate-500">
          No grievance tickets in this queue filter.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 text-xs">
          {filtered.slice(0, 20).map((g) => {
            const selectedOfficer = assignDraft[g.id] ?? g.assignedToId ?? assignableOfficers[0]?.id ?? '';
            const priorityTone =
              g.priority === 'CRITICAL'
                ? 'text-rose-700'
                : g.priority === 'HIGH'
                  ? 'text-amber-700'
                  : 'text-slate-600';
            const statusTone =
              g.status === 'RESOLVED'
                ? 'text-emerald-700'
                : g.status === 'ESCALATED'
                  ? 'text-rose-700'
                  : 'text-amber-700';

            return (
              <div key={g.id} className="py-3.5 first:pt-1 last:pb-1 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-semibold text-slate-900">{g.ticketNo}</span>
                      <span className="font-mono-tabular text-slate-600">
                        {g.plot.plotCode} · {g.plot.village}
                      </span>
                      <span className={`font-semibold ${priorityTone}`}>{g.priority || 'MEDIUM'}</span>
                      <span className={`font-semibold ${statusTone}`}>{g.status.replace(/_/g, ' ')}</span>
                    </div>
                    <p className="font-medium text-slate-900 mt-1">{g.subject}</p>
                    <p className="text-slate-600 mt-0.5">{g.description}</p>
                  </div>
                  <div className="text-right font-mono-tabular text-[11px] text-slate-500 shrink-0">
                    <p>Raised {new Date(g.createdAt).toLocaleDateString()}</p>
                    <p>Assignee: {g.assignedTo?.name ?? 'Unassigned'}</p>
                    {g.resolvedAt && <p className="text-emerald-700">Resolved {new Date(g.resolvedAt).toLocaleDateString()}</p>}
                  </div>
                </div>

                <GrievanceStatusTracker status={g.status} ticketNo={g.ticketNo} />

                {g.resolutionNotes && (
                  <p className="text-[11px] text-slate-700 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                    Note: {g.resolutionNotes}
                  </p>
                )}

                {g.status !== 'RESOLVED' && g.status !== 'REJECTED' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Assign officer for ${g.ticketNo}`}
                        value={selectedOfficer}
                        onChange={(e) => setAssignDraft((prev) => ({ ...prev, [g.id]: e.target.value }))}
                        className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                      >
                        {assignableOfficers.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.name} ({o.role.replace(/_/g, ' ')})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={submitting || !selectedOfficer}
                        onClick={() => void handleAssign(g)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-50 font-medium text-slate-700 whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        Assign
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      {g.status !== 'ESCALATED' && (
                        <button
                          type="button"
                          onClick={() => {
                            setEscalateTarget(g);
                            setEscalatePriority(g.priority === 'CRITICAL' ? 'CRITICAL' : 'HIGH');
                            setEscalateNote('Escalated to District Collector review due to acquisition deadline impact.');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 border border-rose-300 bg-rose-50 text-rose-800 rounded hover:bg-rose-100 font-medium whitespace-nowrap"
                        >
                          <AlertOctagon className="w-3.5 h-3.5" />
                          Escalate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setResolveTarget(g);
                          setResolutionNotes('Verified RoR records and field measurement with claimant.');
                          setResolvedDate(new Date().toISOString().slice(0, 10));
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800 font-medium whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Resolve
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Escalate Dialog */}
      {escalateTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grv-escalate-title"
        >
          <form onSubmit={handleConfirmEscalate} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <h3 id="grv-escalate-title" className="text-sm font-semibold text-slate-900">
              Escalate Grievance · {escalateTarget.ticketNo}
            </h3>
            <div>
              <label htmlFor="grv-esc-pri" className="block font-medium text-slate-700 mb-1">
                Escalation Priority
              </label>
              <select
                id="grv-esc-pri"
                value={escalatePriority}
                onChange={(e) => setEscalatePriority(e.target.value as 'HIGH' | 'CRITICAL')}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
              >
                <option value="HIGH">High Priority</option>
                <option value="CRITICAL">Critical Priority</option>
              </select>
            </div>
            <div>
              <label htmlFor="grv-esc-note" className="block font-medium text-slate-700 mb-1">
                Escalation Reason
              </label>
              <textarea
                id="grv-esc-note"
                rows={3}
                required
                value={escalateNote}
                onChange={(e) => setEscalateNote(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setEscalateTarget(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-rose-700 text-white font-medium rounded-md hover:bg-rose-800 disabled:opacity-50"
              >
                Confirm Escalate
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Resolve Dialog */}
      {resolveTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="grv-resolve-title"
        >
          <form onSubmit={handleConfirmResolve} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <h3 id="grv-resolve-title" className="text-sm font-semibold text-slate-900">
              Resolve Grievance · {resolveTarget.ticketNo}
            </h3>
            <div>
              <label htmlFor="grv-res-date" className="block font-medium text-slate-700 mb-1">
                Resolution Date
              </label>
              <input
                id="grv-res-date"
                type="date"
                required
                value={resolvedDate}
                onChange={(e) => setResolvedDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono-tabular"
              />
            </div>
            <div>
              <label htmlFor="grv-res-note" className="block font-medium text-slate-700 mb-1">
                Resolution Note
              </label>
              <textarea
                id="grv-res-note"
                rows={3}
                required
                minLength={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Document final order / verification findings..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-emerald-700 text-white font-medium rounded-md hover:bg-emerald-800 disabled:opacity-50"
              >
                Confirm Resolve
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
