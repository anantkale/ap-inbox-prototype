'use client';

import { ChangeEvent } from '@/types/policyOnboarding';

export function HistoryDrawer({ events }: { events: ChangeEvent[] }) {
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">
      <summary className="cursor-pointer font-medium">View history ({events.length})</summary>
      <div className="mt-2 space-y-2">
        {events.map((ev, idx) => (
          <div key={idx} className="rounded border border-slate-200 bg-white p-2">
            <div className="font-semibold">{new Date(ev.timestamp).toLocaleString()}</div>
            <div>{ev.changedBy.name} ({ev.changedBy.email})</div>
            <div className="mt-1">Reason: {ev.reason || 'n/a'}</div>
          </div>
        ))}
      </div>
    </details>
  );
}
