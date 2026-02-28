'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Clock3,
  HandCoins,
  Search,
  SlidersHorizontal,
  WalletCards,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOnboardingStore } from '@/lib/store/onboardingStore';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const tabs = ['All Tasks', 'Input Needed', 'Confirmation', 'Submitted', 'Payments'] as const;

export default function InboxPage() {
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]>('All Tasks');
  const { inboxTasks, agents } = useOnboardingStore();

  const filtered = useMemo(() => {
    return inboxTasks.filter((task) => {
      const matchesTab = activeTab === 'All Tasks' ? true : task.category === activeTab;
      const q = query.trim().toLowerCase();
      const matchesQuery =
        q.length === 0 ||
        task.title.toLowerCase().includes(q) ||
        task.description.toLowerCase().includes(q) ||
        task.inboxLabel.toLowerCase().includes(q);
      return matchesTab && matchesQuery;
    });
  }, [activeTab, inboxTasks, query]);

  const activeAgents = agents.filter((item) => item.enabled).length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[44px] font-semibold leading-none tracking-tight">Status</h1>
        <p className="mt-1 text-[27px] text-app-muted">Your transactions and action items in one place</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex-row items-start justify-between pb-1">
            <div>
            <CardDescription>Steps Completed</CardDescription>
            <CardTitle className="mt-1 text-4xl">6 / 6</CardTitle>
            </div>
            <div className="rounded-full bg-amber-50 p-2 text-amber-600">
              <AlertTriangle className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="text-sm text-app-muted">Onboarding finalized</CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-start justify-between pb-1">
            <div>
            <CardDescription>Pending Information</CardDescription>
            <CardTitle className="mt-1 text-4xl">{Math.max(0, 8 - inboxTasks.length)}</CardTitle>
            </div>
            <div className="rounded-full bg-blue-50 p-2 text-app-blue">
              <Clock3 className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="text-sm text-app-muted">Outstanding requests in workflow</CardContent>
        </Card>
        <Card>
          <CardHeader className="flex-row items-start justify-between pb-1">
            <div>
            <CardDescription>Agents Activated</CardDescription>
            <CardTitle className="mt-1 text-4xl">{activeAgents}</CardTitle>
            </div>
            <div className="rounded-full bg-emerald-50 p-2 text-emerald-600">
              <WalletCards className="h-4 w-4" />
            </div>
          </CardHeader>
          <CardContent className="text-sm text-app-muted">Across AP Inbox automations</CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-app-muted" />
          <Input
            className="pl-9"
            placeholder="Search tasks..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <Button variant="secondary">
          <SlidersHorizontal className="h-4 w-4" />
          All Categories
        </Button>
      </div>

      <div className="rounded-xl border border-app-border bg-white p-1">
          {tabs.map((tab) => (
            <button
              key={tab}
              className={`rounded-lg px-4 py-2 text-sm ${
                activeTab === tab ? 'bg-slate-100 font-medium text-app-text' : 'text-app-muted'
              }`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
      </div>

      <div className="space-y-3">
        {filtered.length === 0 && (
          <Card>
            <CardContent className="p-6 text-sm text-app-muted">
              No tasks yet. Create simulated inbound messages from Onboarding Step 3.
            </CardContent>
          </Card>
        )}
        {filtered.map((task) => (
          <Card key={task.id}>
            <CardContent className="flex flex-col justify-between gap-3 p-5 md:flex-row md:items-center">
              <div>
                <h3 className="text-base font-semibold">{task.title}</h3>
                <p className="text-sm text-app-muted">{task.description}</p>
                <p className="mt-1 text-xs text-app-muted">
                  {task.inboxLabel} • {new Date(task.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <Badge
                  variant={
                    task.category === 'Input Needed'
                      ? 'warning'
                      : task.category === 'Payments'
                      ? 'success'
                      : 'default'
                  }
                >
                  {task.category}
                </Badge>
                {task.category === 'Payments' ? (
                  <HandCoins className="h-4 w-4 text-emerald-600" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-app-muted" />
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
