'use client';

import { SourceRef } from '@/types/policyOnboarding';

export function SourcesDrawer({ sources }: { sources: SourceRef[] }) {
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">
      <summary className="cursor-pointer font-medium">View sources ({sources.length})</summary>
      <div className="mt-2 space-y-2">
        {sources.map((s, idx) => (
          <div key={idx} className="rounded border border-slate-200 bg-white p-2">
            <div className="font-semibold">{s.type}</div>
            <pre className="mt-1 whitespace-pre-wrap">{JSON.stringify(s, null, 2)}</pre>
          </div>
        ))}
      </div>
    </details>
  );
}
