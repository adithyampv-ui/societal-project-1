import { Check, Circle } from 'lucide-react';
import { getGrievanceTrackerState, getPlotTrackerState } from '../utils/plotWorkflow.ts';

export function PlotStatusTracker({
  plot,
}: {
  plot: {
    plotCode?: string;
    acquisitionStage?: string;
    statusLabel?: string | null;
    compensationStatus?: string;
    surveys?: Array<{ status?: string }>;
  };
}) {
  const tracker = getPlotTrackerState(plot);

  return (
    <div
      className="w-full"
      aria-label={`Acquisition status tracker for ${plot.plotCode ?? 'plot'}: ${tracker.currentLabel}`}
      data-testid={plot.plotCode ? `tracker-${plot.plotCode}` : 'plot-status-tracker'}
    >
      <div className="flex items-center justify-between gap-1">
        {tracker.steps.map((step, idx) => {
          const isCompleted = step.state === 'completed';
          const isCurrent = step.state === 'current';
          return (
            <div key={step.label} className="flex-1 flex items-center min-w-0">
              <div className="flex flex-col items-center min-w-0 flex-1">
                <div className="flex items-center w-full">
                  <div
                    className={`h-0.5 flex-1 ${
                      idx === 0
                        ? 'bg-transparent'
                        : isCompleted || isCurrent
                          ? 'bg-emerald-600'
                          : 'bg-slate-200'
                    }`}
                  />
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                      isCompleted
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : isCurrent
                          ? 'bg-blue-700 border-blue-700 text-white ring-2 ring-blue-100'
                          : 'bg-white border-slate-300 text-slate-400'
                    }`}
                  >
                    {isCompleted ? <Check className="w-3 h-3" /> : <Circle className="w-2 h-2 fill-current" />}
                  </div>
                  <div
                    className={`h-0.5 flex-1 ${
                      idx === tracker.steps.length - 1
                        ? 'bg-transparent'
                        : isCompleted
                          ? 'bg-emerald-600'
                          : 'bg-slate-200'
                    }`}
                  />
                </div>
                <span
                  className={`mt-1 text-[10px] truncate max-w-full ${
                    isCompleted
                      ? 'font-medium text-emerald-800'
                      : isCurrent
                        ? 'font-semibold text-blue-800'
                        : 'text-slate-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GrievanceStatusTracker({ status, ticketNo }: { status: string; ticketNo?: string }) {
  const tracker = getGrievanceTrackerState(status);

  return (
    <div
      className="flex items-center gap-2 text-[11px]"
      aria-label={`Grievance ${ticketNo ?? ''} tracker`}
    >
      {tracker.steps.map((step, idx) => (
        <div key={step.label} className="flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium ${
              step.state === 'completed'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : step.state === 'current'
                  ? 'bg-blue-50 text-blue-800 border border-blue-200'
                  : 'bg-slate-50 text-slate-400 border border-slate-200'
            }`}
          >
            {step.state === 'completed' && <Check className="w-3 h-3" />}
            {step.label}
          </span>
          {idx < tracker.steps.length - 1 && <span className="text-slate-300">&gt;</span>}
        </div>
      ))}
    </div>
  );
}
