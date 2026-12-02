import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { AppShell } from '../components/AppShell.tsx';
import { SimulatedBadge } from '../components/SimulatedBadge.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { api, formatInr } from '../services/api.ts';
import type { LandRevenueRecord } from '../types/portal.ts';

export function LandRevenuePage() {
  const { user, eventTick } = useAuth();
  const [records, setRecords] = useState<LandRevenueRecord[]>([]);
  const [arrearsOnly, setArrearsOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<LandRevenueRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(`/land-revenue?arrearsOnly=${arrearsOnly}`);
      setRecords(res.data.records || []);
    } finally {
      setLoading(false);
    }
  }, [arrearsOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData, eventTick]);

  const canSyncOrExport =
    user?.role === 'SUPER_ADMIN' || user?.role === 'FINANCE_OFFICER' || user?.role === 'ACQUISITION_OFFICER';

  async function handleSyncStatePortal() {
    setSyncing(true);
    setNotice(null);
    try {
      await api.post('/land-revenue/sync');
      setNotice('State Land Records sync completed.');
      await loadData();
    } finally {
      setSyncing(false);
    }
  }

  async function handleExport() {
    const res = await api.get('/land-revenue/export', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'land-revenue-ledger.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalAssessment = records.reduce((s, r) => s + r.revenueAssessment, 0);
  const totalCess = records.reduce((s, r) => s + r.cessAmount, 0);
  const totalArrears = records.reduce((s, r) => s + r.arrears, 0);

  return (
    <AppShell title="Land Revenue Ledger (Khata / Khasra / RTC)" onRefresh={() => void loadData()}>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Annual Revenue Assessment</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">{formatInr(totalAssessment)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Cess Total</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-slate-900">{formatInr(totalCess)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <p className="text-xs text-slate-500">Outstanding Arrears</p>
          <p className="mt-1 text-2xl font-bold font-mono-tabular text-amber-700">{formatInr(totalArrears)}</p>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700">
          <input
            type="checkbox"
            checked={arrearsOnly}
            onChange={(e) => setArrearsOnly(e.target.checked)}
          />
          Show parcels with arrears only
        </label>

        {canSyncOrExport && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSyncStatePortal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-700 text-white rounded-md hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {syncing ? 'Syncing...' : 'Sync State Land Records'}
            </button>
            <button
              type="button"
              onClick={() => void handleExport()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className="border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs px-4 py-2.5 rounded-lg">
          {notice}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {loading ? (
          <div className="p-6 text-xs text-slate-500">Loading land revenue records...</div>
        ) : records.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No land revenue records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2.5 px-4 font-medium">Plot / RoR Ref</th>
                  <th className="py-2.5 px-4 font-medium">Khata / Khasra</th>
                  <th className="py-2.5 px-4 font-medium">Land Use</th>
                  <th className="py-2.5 px-4 font-medium">FY</th>
                  <th className="py-2.5 px-4 font-medium text-right">Assessment</th>
                  <th className="py-2.5 px-4 font-medium text-right">Cess</th>
                  <th className="py-2.5 px-4 font-medium text-right">Arrears</th>
                  <th className="py-2.5 px-4 font-medium">Source</th>
                  <th className="py-2.5 px-4 text-right font-medium">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <p className="font-mono-tabular font-semibold text-slate-900">{r.plot.plotCode}</p>
                      <p className="font-mono-tabular text-[11px] text-slate-500">{r.rorRef || '-'}</p>
                    </td>
                    <td className="py-3 px-4 font-mono-tabular">
                      <p>{r.khataNo}</p>
                      <p className="text-[11px] text-slate-500">{r.khasraNo}</p>
                    </td>
                    <td className="py-3 px-4">{r.landUse}</td>
                    <td className="py-3 px-4 font-mono-tabular">{r.financialYear}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatInr(r.revenueAssessment)}</td>
                    <td className="py-3 px-4 text-right font-mono-tabular">{formatInr(r.cessAmount)}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono-tabular font-semibold ${
                        r.arrears > 0 ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {formatInr(r.arrears)}
                    </td>
                    <td className="py-3 px-4">
                      <SimulatedBadge source={r.source} isSimulated={r.isSimulated} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setActiveRecord(r)}
                        className="px-2.5 py-1 border border-slate-300 rounded hover:bg-slate-100 whitespace-nowrap"
                      >
                        View Receipts
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {activeRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-lg max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">
                Payment History · {activeRecord.plot.plotCode} ({activeRecord.khataNo})
              </h2>
              <button
                type="button"
                onClick={() => setActiveRecord(null)}
                className="text-xs text-slate-600 hover:text-slate-900"
              >
                Close
              </button>
            </div>
            <SimulatedBadge source={activeRecord.source} isSimulated={activeRecord.isSimulated} />
            <div className="divide-y divide-slate-100 text-xs">
              {(activeRecord.paymentHistory || []).map((ph) => (
                <div key={ph.receiptNo} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-semibold font-mono-tabular">{ph.receiptNo}</p>
                    <p className="text-slate-500">
                      FY {ph.financialYear} · Paid {ph.paidOn}
                    </p>
                  </div>
                  <span className="font-mono-tabular font-semibold text-emerald-700">
                    {formatInr(ph.amountPaid)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
