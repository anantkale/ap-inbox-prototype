'use client';

import { LayerStatus } from '@/types/policyOnboarding';
import { layerLabels } from '@/lib/questionCatalog';

const tone = {
  Complete: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Partial: 'bg-amber-100 text-amber-800 border-amber-200',
  Pending: 'bg-slate-100 text-slate-700 border-slate-200',
};

export function LayerStatusCards({ statuses }: { statuses: LayerStatus[] }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
      {statuses.map((s) => (
        <div key={s.layer} className="rounded-xl border bg-white p-4">
          <div className="text-sm font-semibold">{layerLabels[s.layer]}</div>
          <div className={`mt-2 inline-flex rounded-full border px-2 py-1 text-xs ${tone[s.status]}`}>{s.status}</div>
          <div className="mt-2 text-xs text-slate-600">
            {s.requiredConfirmed}/{s.requiredTotal} confirmed • {s.needsConfirmationCount} needs confirmation
          </div>
        </div>
      ))}
    </div>
  );
}
