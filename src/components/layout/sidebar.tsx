'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Inbox, Settings, Sparkles, WandSparkles, Workflow, Users, FileText, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const navItems = [
  { href: '/onboarding', label: 'Onboarding', icon: WandSparkles },
  { href: '/inbox', label: 'Status', icon: Inbox },
  { href: '/collaboration', label: 'Collaboration', icon: Users },
  { href: '/sop', label: 'SOP', icon: FileText },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ open, onClose }: { open?: boolean; onClose?: () => void }) {
  const pathname = usePathname();

  return (
    <>
      <div className={cn('fixed inset-0 z-30 bg-black/30 md:hidden', open ? 'block' : 'hidden')} onClick={onClose} />
      <aside
        className={cn(
          'fixed left-0 top-0 z-40 flex h-screen w-[260px] flex-col border-r border-white/10 bg-app-sidebar text-white transition-transform md:static md:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-slate-300" />
            <div className="text-3xl font-semibold tracking-tight">appzen</div>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-slate-300 hover:bg-white/10 md:hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-6 pt-2">
          <p className="text-xs text-slate-300">Inbox-AP Service Center</p>
        </div>
        <nav className="space-y-1.5 p-4">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={onClose}
              className={cn(
                'flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-slate-200 transition hover:bg-white/10',
                pathname === item.href && 'bg-white/15 text-white shadow-inner ring-1 ring-white/20'
              )}
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/10 p-4">
          <button className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/20 px-3 py-2 text-sm hover:bg-white/10 focus-visible:ring-offset-slate-900">
            <Workflow className="h-4 w-4" />
            Simulate Celebration
          </button>
        </div>
      </aside>
    </>
  );
}
