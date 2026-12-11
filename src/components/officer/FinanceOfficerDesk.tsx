import { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, CreditCard, Download } from 'lucide-react';
import { api, formatInr, formatNumber } from '../../services/api.ts';
import type { CompensationRecord } from '../../types/portal.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SimulatedBadge } from '../SimulatedBadge.tsx';
import { calculateCompensationPreview } from '../../utils/plotWorkflow.ts';

type PaymentTab = 'PENDING' | 'APPROVED' | 'PAID' | 'ALL';

export function FinanceOfficerDesk({
  compensations,
  onUpdated,
  onExportCsv,
}: {
  compensations: CompensationRecord[];
  onUpdated: () => Promise<void>;
  onExportCsv: () => void;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<PaymentTab>('PENDING');
  const [search, setSearch] = useState('');
  const [calcTarget, setCalcTarget] = useState<CompensationRecord | null>(null);
  const [payTarget, setPayTarget] = useState<CompensationRecord | null>(null);
  const [marketValueInr, setMarketValueInr] = useState('0');
  const [multiplier, setMultiplier] = useState('2');
  const [solatiumPct, setSolatiumPct] = useState('100');
  const [calcRemarks, setCalcRemarks] = useState('');
  const [paymentMode, setPaymentMode] = useState<'PFMS_DBT' | 'NEFT' | 'RTGS' | 'CHEQUE'>('PFMS_DBT');
  const [pfmsRef, setPfmsRef] = useState('');
  const [payRemarks, setPayRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const summary = useMemo(() => {
    const pendingList = compensations.filter((c) => c.status === 'PENDING' || c.status === 'DISPUTED' || c.status === 'FAILED');
    const approvedList = compensations.filter((c) => c.status === 'SANCTIONED');
    const paidList = compensations.filter((c) => c.status === 'DISBURSED');
    return {
      pendingCount: pendingList.length,
      pendingSum: pendingList.reduce((acc, c) => acc + c.amountInr, 0),
      approvedCount: approvedList.length,
      approvedSum: approvedList.reduce((acc, c) => acc + c.amountInr, 0),
      paidCount: paidList.length,
      paidSum: paidList.reduce((acc, c) => acc + c.amountInr, 0),
    };
  }, [compensations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return compensations.filter((c) => {
      if (q) {
        const hit =
          c.plot.plotCode.toLowerCase().includes(q) ||
          c.beneficiary.name.toLowerCase().includes(q) ||
          c.plot.village.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (tab === 'PENDING') return c.status === 'PENDING' || c.status === 'DISPUTED' || c.status === 'FAILED';
      if (tab === 'APPROVED') return c.status === 'SANCTIONED';
      if (tab === 'PAID') return c.status === 'DISBURSED';
      return true;
    });
  }, [compensations, search, tab]);

  const ownerSharePct = useMemo(() => {
    if (!calcTarget) return 100;
    const match = calcTarget.plot.owners?.find((o) => o.userId === calcTarget.beneficiaryUserId);
    return match?.ownershipSharePct ?? 100;
  }, [calcTarget]);

  const preview = useMemo(
    () =>
      calculateCompensationPreview({
        marketValueInr: Number(marketValueInr) || 0,
        multiplier: Number(multiplier) || 0,
        solatiumPct: Number(solatiumPct) || 0,
        ownershipSharePct: ownerSharePct,
      }),
    [marketValueInr, multiplier, solatiumPct, ownerSharePct],
  );

  function openCalculator(c: CompensationRecord) {
    setCalcTarget(c);
    const mv = c.marketValueInr || c.plot.marketValueInr || Math.round(c.amountInr / 1.85);
    setMarketValueInr(String(mv));
    setMultiplier(String(c.multiplier ?? 1.5));
    setSolatiumPct(String(c.solatiumPct ?? 100));
    setCalcRemarks('RFCTLARR 2013 award calculated (Market Value × Multiplier + Solatium)');
  }

  function openPayModal(c: CompensationRecord) {
    setPayTarget(c);
    setPaymentMode((c.paymentMode as 'PFMS_DBT' | 'NEFT' | 'RTGS' | 'CHEQUE') || 'PFMS_DBT');
    setPfmsRef(c.pfmsRef || `PFMS-${c.plot.plotCode.replace(/[^A-Z0-9]/gi, '')}-${Date.now().toString().slice(-4)}`);
    setPayRemarks('Approved payment disbursed to beneficiary masked bank account');
  }

  async function handleSaveCalculation(e: React.FormEvent) {
    e.preventDefault();
    if (!calcTarget) return;
    setSubmitting(true);
    try {
      const res = await api.post(`/compensations/${calcTarget.id}/calculate`, {
        marketValueInr: Number(marketValueInr),
        multiplier: Number(multiplier),
        solatiumPct: Number(solatiumPct),
        remarks: calcRemarks.trim() || undefined,
      });
      const nextAmt = res.data?.payment?.amountInr ?? preview.ownerPayableInr;
      showToast({
        title: `Compensation calculated for ${calcTarget.plot.plotCode}`,
        message: `Award updated to ${formatInr(nextAmt)} (Owner share ${ownerSharePct}%).`,
        tone: 'success',
      });
      setCalcTarget(null);
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to calculate compensation', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApprovePayment(c: CompensationRecord) {
    setSubmitting(true);
    try {
      await api.patch(`/compensations/${c.id}`, {
        status: 'SANCTIONED',
        remarks: 'Sanctioned by Finance Officer pending treasury release',
      });
      showToast({
        title: `Payment approved for ${c.plot.plotCode}`,
        message: `${formatInr(c.amountInr)} sanctioned for ${c.beneficiary.name}.`,
        tone: 'success',
      });
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to approve compensation', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkPaid(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setSubmitting(true);
    try {
      await api.patch(`/compensations/${payTarget.id}`, {
        status: 'DISBURSED',
        paymentMode,
        pfmsRef: pfmsRef.trim() || undefined,
        remarks: payRemarks.trim() || undefined,
      });
      showToast({
        title: `Payment marked Paid for ${payTarget.plot.plotCode}`,
        message: `${formatInr(payTarget.amountInr)} transferred via ${paymentMode}.`,
        tone: 'success',
      });
      setPayTarget(null);
      await onUpdated();
    } catch {
      showToast({ title: 'Failed to mark payment Paid', tone: 'error' });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">PFMS Compensation &amp; Payment Disbursement Desk</h2>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
            <SimulatedBadge source="PFMS" isSimulated />
            <span>· Formula: Market Value × Multiplier + Solatium</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onExportCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          Export Revenue CSV
        </button>
      </div>

      {/* Pending / Approved / Paid queue strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="border border-slate-200 rounded-md px-3.5 py-2.5 bg-slate-50">
          <p className="text-slate-500">Pending Payment Queue</p>
          <p className="mt-0.5 text-base font-bold font-mono-tabular text-amber-700" data-testid="finance-pending-count">
            {summary.pendingCount} records · {formatInr(summary.pendingSum)}
          </p>
        </div>
        <div className="border border-slate-200 rounded-md px-3.5 py-2.5 bg-slate-50">
          <p className="text-slate-500">Approved / Sanctioned</p>
          <p className="mt-0.5 text-base font-bold font-mono-tabular text-blue-700">
            {summary.approvedCount} records · {formatInr(summary.approvedSum)}
          </p>
        </div>
        <div className="border border-slate-200 rounded-md px-3.5 py-2.5 bg-slate-50">
          <p className="text-slate-500">Paid &amp; Settled</p>
          <p className="mt-0.5 text-base font-bold font-mono-tabular text-emerald-700">
            {summary.paidCount} records · {formatInr(summary.paidSum)}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 border border-slate-200 rounded-md p-0.5 bg-slate-50 text-xs">
          {(
            [
              ['PENDING', `Pending Payments (${summary.pendingCount})`],
              ['APPROVED', `Approved (${summary.approvedCount})`],
              ['PAID', `Paid (${summary.paidCount})`],
              ['ALL', `All (${compensations.length})`],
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
          placeholder="Search plot ID, beneficiary, village..."
          aria-label="Filter compensation queue"
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-md w-60"
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 pr-4 font-medium">Plot &amp; Location</th>
              <th className="py-2 pr-4 font-medium">Beneficiary &amp; Bank</th>
              <th className="py-2 pr-4 font-medium text-right">Market Value</th>
              <th className="py-2 pr-4 font-medium text-right">Payable Award</th>
              <th className="py-2 pr-4 font-medium">Status</th>
              <th className="py-2 text-right font-medium">Finance Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.slice(0, 25).map((c) => {
              const mv = c.marketValueInr ?? c.plot.marketValueInr ?? 0;
              const statusTone =
                c.status === 'DISBURSED'
                  ? 'text-emerald-700'
                  : c.status === 'SANCTIONED'
                    ? 'text-blue-700'
                    : 'text-amber-700';
              return (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="py-2.5 pr-4 whitespace-nowrap">
                    <p className="font-mono-tabular font-semibold text-slate-900">{c.plot.plotCode}</p>
                    <p className="text-slate-500">{c.plot.village}</p>
                  </td>
                  <td className="py-2.5 pr-4">
                    <p className="font-medium text-slate-900">{c.beneficiary.name}</p>
                    <p className="font-mono-tabular text-slate-500">
                      {c.beneficiary.bankAccountMasked || '-'}
                      {c.beneficiary.ifscCode ? ` · ${c.beneficiary.ifscCode}` : ''}
                    </p>
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono-tabular text-slate-600 whitespace-nowrap">
                    {mv > 0 ? formatInr(mv) : '-'}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                    <p>{formatInr(c.amountInr)}</p>
                    {c.multiplier && (
                      <p className="text-[11px] font-normal text-slate-500">
                        {c.multiplier}× + {c.solatiumPct ?? 100}% sol.
                      </p>
                    )}
                  </td>
                  <td className={`py-2.5 pr-4 font-medium whitespace-nowrap ${statusTone}`}>
                    <p>{c.statusLabel || c.status}</p>
                    {c.pfmsRef && <p className="font-mono-tabular text-[11px] text-slate-500">{c.pfmsRef}</p>}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    {c.status !== 'DISBURSED' ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCalculator(c)}
                          className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 text-slate-700 rounded hover:bg-slate-100 font-medium"
                        >
                          <Calculator className="w-3 h-3" />
                          Calculate
                        </button>
                        {c.status !== 'SANCTIONED' && (
                          <button
                            type="button"
                            disabled={submitting}
                            onClick={() => void handleApprovePayment(c)}
                            className="inline-flex items-center gap-1 px-2 py-1 border border-blue-300 bg-blue-50 text-blue-800 rounded hover:bg-blue-100 font-medium"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openPayModal(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-700 text-white rounded hover:bg-emerald-800 font-medium"
                        >
                          <CreditCard className="w-3 h-3" />
                          Mark Paid
                        </button>
                      </div>
                    ) : (
                      <span className="font-mono-tabular text-slate-500">
                        {c.paymentMode || 'PFMS_DBT'} · Settled
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="py-6 text-center text-slate-500">
                  No compensation records in this queue filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Compensation Calculator Dialog */}
      {calcTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comp-calc-title"
        >
          <form onSubmit={handleSaveCalculation} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <h3 id="comp-calc-title" className="text-sm font-semibold text-slate-900">
              Calculate RFCTLARR Award · {calcTarget.plot.plotCode}
            </h3>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 sm:col-span-1">
                <label htmlFor="calc-mv" className="block font-medium text-slate-700 mb-1">
                  Market Value (INR)
                </label>
                <input
                  id="calc-mv"
                  type="number"
                  min="1"
                  required
                  value={marketValueInr}
                  onChange={(e) => setMarketValueInr(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="calc-mult" className="block font-medium text-slate-700 mb-1">
                  Multiplier (×)
                </label>
                <input
                  id="calc-mult"
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="5"
                  required
                  value={multiplier}
                  onChange={(e) => setMultiplier(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
              <div>
                <label htmlFor="calc-sol" className="block font-medium text-slate-700 mb-1">
                  Solatium (%)
                </label>
                <input
                  id="calc-sol"
                  type="number"
                  min="0"
                  max="200"
                  required
                  value={solatiumPct}
                  onChange={(e) => setSolatiumPct(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div className="border border-slate-200 bg-slate-50 rounded-md p-3 space-y-1.5 font-mono-tabular">
              <div className="flex justify-between text-slate-600">
                <span>Base (Market Value × {multiplier || 0})</span>
                <span>{formatInr(preview.baseAmountInr)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Solatium (+{solatiumPct || 0}%)</span>
                <span>{formatInr(preview.solatiumInr)}</span>
              </div>
              <div className="flex justify-between font-semibold text-slate-900 pt-1 border-t border-slate-200">
                <span>Payable ({formatNumber(ownerSharePct)}% Share)</span>
                <span className="text-emerald-700" data-testid="calc-payable-preview">
                  {formatInr(preview.ownerPayableInr)}
                </span>
              </div>
            </div>

            <div>
              <label htmlFor="calc-rem" className="block font-medium text-slate-700 mb-1">
                Valuation Note
              </label>
              <input
                id="calc-rem"
                type="text"
                value={calcRemarks}
                onChange={(e) => setCalcRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setCalcTarget(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-blue-700 text-white font-medium rounded-md hover:bg-blue-800 disabled:opacity-50"
              >
                Save Calculation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Mark Paid Modal */}
      {payTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="comp-pay-title"
        >
          <form onSubmit={handleMarkPaid} className="bg-white border border-slate-200 rounded-lg max-w-md w-full p-5 space-y-4 text-xs">
            <h3 id="comp-pay-title" className="text-sm font-semibold text-slate-900">
              Mark Compensation Paid · {payTarget.plot.plotCode}
            </h3>
            <p className="text-slate-600">
              Releasing <strong className="font-mono-tabular text-slate-900">{formatInr(payTarget.amountInr)}</strong> to{' '}
              <strong>{payTarget.beneficiary.name}</strong> ({payTarget.beneficiary.bankAccountMasked || 'PFMS'})
            </p>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="pay-mode" className="block font-medium text-slate-700 mb-1">
                  Payment Mode
                </label>
                <select
                  id="pay-mode"
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value as 'PFMS_DBT' | 'NEFT' | 'RTGS' | 'CHEQUE')}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white"
                >
                  <option value="PFMS_DBT">PFMS DBT</option>
                  <option value="NEFT">NEFT</option>
                  <option value="RTGS">RTGS</option>
                  <option value="CHEQUE">Cheque</option>
                </select>
              </div>
              <div>
                <label htmlFor="pay-ref" className="block font-medium text-slate-700 mb-1">
                  UTR / PFMS Reference
                </label>
                <input
                  id="pay-ref"
                  type="text"
                  required
                  value={pfmsRef}
                  onChange={(e) => setPfmsRef(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono-tabular"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pay-notes" className="block font-medium text-slate-700 mb-1">
                Disbursement Remarks
              </label>
              <input
                id="pay-notes"
                type="text"
                value={payRemarks}
                onChange={(e) => setPayRemarks(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setPayTarget(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-1.5 bg-emerald-700 text-white font-medium rounded-md hover:bg-emerald-800 disabled:opacity-50"
              >
                Confirm Mark Paid
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
