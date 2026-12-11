import { Link } from 'react-router-dom';
import { Activity, ArrowRight } from 'lucide-react';
import type { AuditLogRecord } from '../../types/portal.ts';
import { formatAuditActivity } from '../../utils/plotWorkflow.ts';

export function RecentActivityFeed({
  audits,
  openSecurityEventsCount,
  streamConnected,
}: {
  audits: AuditLogRecord[];
  openSecurityEventsCount: number;
  streamConnected: boolean;
}) {
  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4" data-testid="recent-activity-feed">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-700" />
            Recent Activity Feed
          </h2>
          <p className="text-xs text-slate-500">
            Live officer &amp; landowner actions (who, what, when) ·{' '}
            <span className={streamConnected ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {streamConnected ? 'Live Updates Active' : 'Connecting'}
            </span>{' '}
            · {openSecurityEventsCount} open security alerts
          </p>
        </div>
        <Link
          to="/audit-logs"
          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0"
        >
          Full Audit Log
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {audits.length === 0 ? (
        <div className="border border-dashed border-slate-200 rounded-md p-6 text-center text-xs text-slate-500">
          No recent activity recorded yet.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
          {audits.slice(0, 20).map((log) => {
            const parsed = formatAuditActivity(log);
            const severityColor =
              log.severity === 'CRITICAL'
                ? 'text-red-700'
                : log.severity === 'WARNING'
                  ? 'text-amber-700'
                  : 'text-slate-500';
            return (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-medium text-slate-900 leading-snug">{parsed.what}</p>
                  <p className="text-slate-500 truncate">
                    <span className="font-medium text-slate-700">{parsed.whoName}</span>{' '}
                    <span>({parsed.whoRole})</span> · <span className="font-mono-tabular">{log.action}</span>
                  </p>
                </div>
                <div className="text-right font-mono-tabular shrink-0 whitespace-nowrap">
                  <p className="text-slate-700">{new Date(log.createdAt).toLocaleTimeString()}</p>
                  <p className={`text-[11px] ${severityColor}`}>{new Date(log.createdAt).toLocaleDateString()}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
