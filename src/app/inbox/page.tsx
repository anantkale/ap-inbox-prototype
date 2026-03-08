'use client';

import { useOnboardingStore } from '@/store/onboardingStore';
import { questionCatalog } from '@/lib/questionCatalog';

export default function InboxPage() {
  const { assignments } = useOnboardingStore();

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Inbox</h1>
        <p className="text-sm text-slate-600">Prototype activated. Collaboration requests appear below.</p>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        <div className="rounded-xl border bg-white p-4">
          <div className="text-xs text-slate-500">Collaboration requests</div>
          <div className="mt-1 text-2xl font-semibold">{assignments.length}</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-xs text-slate-500">Responded</div>
          <div className="mt-1 text-2xl font-semibold">{assignments.filter((a) => a.status === 'responded').length}</div>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <div className="text-xs text-slate-500">Accepted</div>
          <div className="mt-1 text-2xl font-semibold">{assignments.filter((a) => a.status === 'accepted').length}</div>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4">
        <div className="text-sm font-semibold">Collaboration Requests</div>
        <div className="mt-2 space-y-2">
          {assignments.map((a) => (
            <div key={a.id} className="rounded border border-slate-200 p-3 text-sm">
              <div className="font-medium">
                {questionCatalog.find((q) => q.policyKey === a.policyKey)?.title || 'Question'}
              </div>
              <div className="text-xs text-slate-500">{a.assignee.name} • {a.status}</div>
            </div>
          ))}
          {assignments.length === 0 ? <div className="text-xs text-slate-500">No collaboration requests yet.</div> : null}
        </div>
      </div>
    </div>
  );
}
