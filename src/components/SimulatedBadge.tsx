export function SimulatedBadge({ source, isSimulated = true }: { source?: string; isSimulated?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
      {source && <span className="font-medium text-slate-700">{source.replace(/_/g, ' ')}</span>}
      {isSimulated && (
        <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 whitespace-nowrap shrink-0">
          SIMULATED DATA
        </span>
      )}
    </span>
  );
}
