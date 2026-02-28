'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { agentCatalog } from '@/lib/agentCatalog';
import { ONBOARDING_STORAGE_KEY } from '@/lib/storage';
import {
  AgentConfig,
  CompanyDetails,
  InboxConfig,
  InboxTask,
  OnboardingState,
  UploadedDomainData,
} from '@/types/onboarding';

interface OnboardingStore extends OnboardingState {
  setCompany: (company: CompanyDetails) => void;
  setInboxes: (inboxes: InboxConfig[]) => void;
  updateInbox: (inboxId: string, updater: (inbox: InboxConfig) => InboxConfig) => void;
  addInbox: () => void;
  removeInbox: (inboxId: string) => void;
  setAgentEnabled: (agentId: AgentConfig['id'], enabled: boolean) => void;
  setUploadedData: (uploadedData: UploadedDomainData[]) => void;
  upsertUploadedDomain: (domain: UploadedDomainData) => void;
  setCurrentStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  activate: () => void;
  addInboxTask: (task: Omit<InboxTask, 'id' | 'createdAt'>) => void;
  seedDemo: () => void;
  resetAll: () => void;
}

const defaultCompany: CompanyDetails = {
  legalName: '',
  domain: '',
  country: '',
  industry: '',
  subIndustry: '',
  erpSystem: 'SAP',
  multiEntity: false,
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
};

const createBlankInbox = (index = 1): InboxConfig => ({
  id: crypto.randomUUID(),
  email: '',
  friendlyName: `AP Inbox ${index}`,
  primaryUse: 'invoices',
  primaryUseOther: '',
  notes: '',
  allowSendingReplies: true,
  replyFromAddress: '',
  allowedSenderDomains: [],
  connection: {
    mode: 'test',
    provider: 'Google Workspace',
    oauthClientId: '',
    imapHost: '',
    imapPort: '993',
    permissions: {
      readEmails: true,
      readAttachments: true,
      sendEmails: true,
    },
    forwardingAddress: '',
    forwardingEnabled: false,
  },
});

const baseState = (): OnboardingState => ({
  currentStep: 1,
  company: defaultCompany,
  inboxes: [createBlankInbox(1)],
  agents: agentCatalog.map((agent) => ({ id: agent.key as AgentConfig['id'], enabled: true })),
  uploadedData: [],
  inboxTasks: [],
});

const demoSeed = (): OnboardingState => ({
  currentStep: 6,
  activatedAt: undefined,
  company: {
    legalName: 'Acme Industrial Components, Inc.',
    domain: 'acme-industrial.com',
    country: 'United States',
    industry: 'Manufacturing',
    subIndustry: 'Industrial Equipment',
    erpSystem: 'SAP',
    multiEntity: true,
    timezone: 'America/Chicago',
  },
  inboxes: [
    {
      id: crypto.randomUUID(),
      email: 'ap-invoices@acme-industrial.com',
      friendlyName: 'AP Invoices',
      primaryUse: 'invoices',
      primaryUseOther: '',
      notes: 'Central AP invoice intake mailbox.',
      allowSendingReplies: true,
      replyFromAddress: 'ap@acme-industrial.com',
      allowedSenderDomains: ['keysuppliers.com', 'freightco.com'],
      connection: {
        mode: 'test',
        provider: 'Microsoft 365',
        oauthClientId: '',
        imapHost: '',
        imapPort: '993',
        permissions: {
          readEmails: true,
          readAttachments: true,
          sendEmails: true,
        },
        forwardingAddress: 'acme-industrial+apinv@forward.appzen.example',
        forwardingEnabled: true,
        lastTestResult: 'pass',
      },
    },
    {
      id: crypto.randomUUID(),
      email: 'ap-payments@acme-industrial.com',
      friendlyName: 'AP Payments',
      primaryUse: 'payment inquiries',
      primaryUseOther: '',
      notes: 'Vendor payment status and remittance inbox.',
      allowSendingReplies: true,
      replyFromAddress: 'ap-payments@acme-industrial.com',
      allowedSenderDomains: ['keysuppliers.com'],
      connection: {
        mode: 'live',
        provider: 'Microsoft 365',
        oauthClientId: 'demo-client-id-12345',
        imapHost: '',
        imapPort: '993',
        permissions: {
          readEmails: true,
          readAttachments: true,
          sendEmails: true,
        },
        forwardingAddress: '',
        forwardingEnabled: false,
        lastTestResult: 'pass',
      },
    },
  ],
  agents: agentCatalog.map((agent) => ({ id: agent.key as AgentConfig['id'], enabled: true })),
  uploadedData: [
    {
      domainId: 'supplier_master',
      fileName: 'supplier_master.csv',
      headers: ['supplier_id', 'supplier_name', 'supplier_status'],
      recordCount: 1520,
      lastUploadAt: Date.now(),
    },
    {
      domainId: 'supplier_contacts',
      fileName: 'supplier_contacts.csv',
      headers: ['supplier_id', 'contact_email', 'contact_role'],
      recordCount: 2800,
      lastUploadAt: Date.now(),
    },
    {
      domainId: 'invoice_header',
      fileName: 'invoice_header.csv',
      headers: ['invoice_id', 'supplier_id', 'invoice_number', 'invoice_amount', 'po_number'],
      recordCount: 18450,
      lastUploadAt: Date.now(),
    },
    {
      domainId: 'payments',
      fileName: 'payments.csv',
      headers: ['payment_id', 'invoice_id', 'payment_date', 'payment_amount'],
      recordCount: 16240,
      lastUploadAt: Date.now(),
    },
    {
      domainId: 'tax_documents',
      fileName: 'tax_documents.csv',
      headers: ['supplier_id', 'tax_form_type', 'tax_form_status'],
      recordCount: 1502,
      lastUploadAt: Date.now(),
    },
  ],
  inboxTasks: [
    {
      id: crypto.randomUUID(),
      title: 'Respond to supplier payment inquiry',
      description: 'Vendor requests status for INV-55210.',
      category: 'Input Needed',
      inboxLabel: 'AP Payments',
      createdAt: Date.now(),
    },
    {
      id: crypto.randomUUID(),
      title: 'Tax form follow-up required',
      description: 'W-9 status missing for supplier SUP-1182.',
      category: 'Confirmation',
      inboxLabel: 'AP Invoices',
      createdAt: Date.now() - 3600 * 1000,
    },
  ],
});

export const useOnboardingStore = create<OnboardingStore>()(
  persist(
    (set, get) => ({
      ...baseState(),
      setCompany: (company) => set({ company }),
      setInboxes: (inboxes) => set({ inboxes }),
      updateInbox: (inboxId, updater) =>
        set({
          inboxes: get().inboxes.map((inbox) => (inbox.id === inboxId ? updater(inbox) : inbox)),
        }),
      addInbox: () =>
        set({
          inboxes: [...get().inboxes, createBlankInbox(get().inboxes.length + 1)],
        }),
      removeInbox: (inboxId) =>
        set({ inboxes: get().inboxes.filter((inbox) => inbox.id !== inboxId) }),
      setAgentEnabled: (agentId, enabled) =>
        set({
          agents: get().agents.map((agent) => (agent.id === agentId ? { ...agent, enabled } : agent)),
        }),
      setUploadedData: (uploadedData) => set({ uploadedData }),
      upsertUploadedDomain: (domain) => {
        const current = get().uploadedData;
        const next = current.some((item) => item.domainId === domain.domainId)
          ? current.map((item) => (item.domainId === domain.domainId ? domain : item))
          : [...current, domain];
        set({ uploadedData: next });
      },
      setCurrentStep: (step) => set({ currentStep: step }),
      nextStep: () => set({ currentStep: Math.min(6, get().currentStep + 1) }),
      prevStep: () => set({ currentStep: Math.max(1, get().currentStep - 1) }),
      activate: () => set({ activatedAt: Date.now() }),
      addInboxTask: (task) =>
        set({
          inboxTasks: [
            {
              ...task,
              id: crypto.randomUUID(),
              createdAt: Date.now(),
            },
            ...get().inboxTasks,
          ],
        }),
      seedDemo: () => set({ ...demoSeed() }),
      resetAll: () => set({ ...baseState() }),
    }),
    {
      name: ONBOARDING_STORAGE_KEY,
      version: 1,
    }
  )
);
