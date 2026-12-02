import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api } from '../services/api.ts';
import type { IntegrationSourceRecord, SyncLogRecord } from '../types/portal.ts';

export function IntegrationsPage() {
  const { user, eventTick } = useAuth();
  const [sources, setSources] = useState<IntegrationSourceRecord[]>([]);
  const [logs, setLogs] = useState<SyncLogRecord[]>([]);
  const [syncingCode, setSyncingCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const res = await api.get('/integrations');
    setSources(res.data.sources || []);
    setLogs(res.data.recentLogs || []);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, eventTick]);

  const canTriggerSync = user?.role === 'SUPER_ADMIN' || user?.role === 'ACQUISITION_OFFICER';

  async function handleSync(source: string) {
    setSyncingCode(source);
    setNotice(null);
    try {
      await api.post('/integrations/sync', { source });
      setNotice(`Sync completed for ${source.replace(/_/g, ' ')}.`);
      await loadData();
    } finally {
      setSyncingCode(null);
    }
  }

  return (
    <AppShell title="Government Portal Integrations" onRefresh={() => void loadData()}>
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">External Portal Adapters</h2>
          <p className="text-xs text-slate-600">
            Adapters run in simulated mock mode until official government API credentials are provisioned.
          </p>
        </div>
        {canTriggerSync && (
          <button
            type="button"
            disabled={syncingCode !== null}
            onClick={() => void handleSync('ALL')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {syncingCode === 'ALL' ? 'Syncing All...' : 'Sync All Portals'}
          </button>
        )}
      </div>

      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs px-4 py-2.5 rounded-lg">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sources.map((src) => (
          <div key={src.id} className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{src.displayName}</h3>
                <span
                  className={`text-xs font-medium ${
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
              <SimulatedBadge isSimulated={src.mode === 'mock'} />
              <p className="text-xs text-slate-600">{src.adapterStatus?.message || 'Configured adapter'}</p>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
              <span className="font-mono-tabular text-slate-500">
                {src.lastSyncAt ? new Date(src.lastSyncAt).toLocaleString() : 'Never synced'}
              </span>
              {canTriggerSync && (
                <button
                  type="button"
                  disabled={syncingCode !== null}
                  onClick={() => void handleSync(src.code)}
                  className="px-2.5 py-1 border border-slate-300 rounded text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
                >
                  {syncingCode === src.code ? 'Syncing...' : 'Sync Now'}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">External Sync Execution Log</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-2.5 px-4 font-medium">Portal</th>
                <th className="py-2.5 px-4 font-medium">Mode</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-4 font-medium text-right">Records</th>
                <th className="py-2.5 px-4 font-medium">Started</th>
                <th className="py-2.5 px-4 font-medium">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-medium text-slate-900">{l.source}</td>
                  <td className="py-2.5 px-4">
                    <SimulatedBadge isSimulated={l.modeUsed === 'mock'} />
                  </td>
                  <td
                    className={`py-2.5 px-4 font-medium ${
                      l.status === 'SUCCESS' ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {l.status}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{l.recordsSynced}</td>
                  <td className="py-2.5 px-4 font-mono-tabular text-slate-500">
                    {new Date(l.startedAt).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-4 text-red-700 max-w-xs truncate">{l.errorMessage || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}
