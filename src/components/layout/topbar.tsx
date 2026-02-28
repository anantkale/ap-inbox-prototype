'use client';

import { Bell, ChevronDown, Sparkles } from 'lucide-react';

export function Topbar() {
  return (
    <header className="flex h-16 items-center justify-end border-b border-app-border bg-[#f8f9fb] px-6">
      <div className="mr-6 flex items-center gap-1.5 text-sm font-medium text-app-blue">
        <Sparkles className="h-4 w-4" />
        Ask Aimee
      </div>
      <Bell className="mr-6 h-4 w-4 text-app-muted" />
      <div className="flex items-center gap-2 text-sm">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100">J</div>
        John Smith
        <ChevronDown className="h-4 w-4 text-app-muted" />
      </div>
    </header>
  );
}
