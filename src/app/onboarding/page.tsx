'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  Info,
  Loader2,
  Plus,
  RefreshCcw,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { agentCatalog } from '@/lib/agentCatalog';
import { schemaCatalog } from '@/lib/schemaCatalog';
import { createTemplateCsv, getDomainHeaders } from '@/lib/csvTemplates';
import { downloadFile, downloadZip, objectsToCsv } from '@/lib/csvExport';
import { generateDemoDataset, validateDemoDataset } from '@/lib/demoDataGenerator';
import {
  computeAgentDomainCellStatus,
  computeAgentReadiness,
  computeDomainCoverage,
} from '@/lib/readinessEngine';
import { useOnboardingStore } from '@/lib/store/onboardingStore';
import { AgentCard } from '@/components/onboarding/agent-card';
import { CoverageTable } from '@/components/onboarding/coverage-table';
import { FileUploader, ParsedCsv } from '@/components/onboarding/file-uploader';
import { Stepper } from '@/components/onboarding/stepper';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';

const steps = [
  'Company Details',
  'Email Inboxes',
  'Connection Mode',
  'Agents',
  'Data',
  'Review & Activate',
];

const UI_DOMAIN_KEYS = [
  'supplier_master',
  'supplier_contacts',
  'supplier_banking',
  'invoice_header',
  'invoice_lines',
  'invoice_exceptions',
  'purchase_orders',
  'goods_receipts',
  'payments',
  'payment_linking',
  'credits',
  'tax_documents',
];

const industryMap: Record<string, string[]> = {
  Manufacturing: ['Industrial Equipment', 'Automotive Components', 'Electronics'],
  Healthcare: ['Providers', 'Medical Devices', 'Pharma'],
  Retail: ['E-commerce', 'CPG', 'Store Operations'],
  Technology: ['SaaS', 'Hardware', 'IT Services'],
};

const companySchema = z.object({
  legalName: z.string().min(1, 'Company legal name is required'),
  domain: z.string().min(1, 'Company domain is required'),
  country: z.string().min(1, 'Country is required'),
  industry: z.string().min(1, 'Industry is required'),
  subIndustry: z.string().min(1, 'Sub-industry is required'),
  erpSystem: z.enum(['SAP', 'Oracle', 'NetSuite', 'D365', 'CSV', 'Other']),
  multiEntity: z.boolean(),
  timezone: z.string().min(1, 'Timezone is required'),
});

const inboxItemSchema = z
  .object({
    id: z.string(),
    email: z.string().email('Valid inbox email is required'),
    friendlyName: z.string().min(1, 'Friendly name is required'),
    primaryUse: z.enum([
      'invoices',
      'payment inquiries',
      'statements',
      'tax forms',
      'bank changes',
      'general ap',
      'other',
    ]),
    primaryUseOther: z.string().optional(),
    notes: z.string().min(5, 'Add a short note describing this inbox'),
    allowSendingReplies: z.boolean(),
    replyFromAddress: z.string().optional(),
    allowedSenderDomainsInput: z.string().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.allowSendingReplies && !value.replyFromAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Reply-from address is required when sending replies is disabled',
        path: ['replyFromAddress'],
      });
    }
  });

const inboxSchema = z.object({
  inboxes: z.array(inboxItemSchema).min(1),
});

type CompanyFormValues = z.infer<typeof companySchema>;
type InboxFormValues = z.infer<typeof inboxSchema>;

const hashInbox = (email: string): string => {
  let hash = 0;
  for (let i = 0; i < email.length; i += 1) {
    hash = (hash << 5) - hash + email.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36).slice(0, 6);
};

const slugify = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20) || 'company';

const groupMissingByDomain = <T extends { domainLabel: string }>(items: T[]): Record<string, T[]> =>
  items.reduce<Record<string, T[]>>((acc, item) => {
    const key = item.domainLabel || 'General';
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

export default function OnboardingPage() {
  const router = useRouter();
  const {
    currentStep,
    company,
    inboxes,
    agents,
    uploadedData,
    setCompany,
    setInboxes,
    setAgentEnabled,
    upsertUploadedDomain,
    nextStep,
    prevStep,
    setCurrentStep,
    updateInbox,
    addInbox,
    removeInbox,
    addInboxTask,
    seedDemo,
    activate,
    resetAll,
  } = useOnboardingStore();

  const [pendingFiles, setPendingFiles] = useState<(ParsedCsv & { domainId?: string })[]>([]);
  const [templateIncludeOptional, setTemplateIncludeOptional] = useState(false);
  const [isPreparingDownload, setIsPreparingDownload] = useState(false);
  const [demoVersion, setDemoVersion] = useState(1);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const uiDomains = useMemo(
    () => schemaCatalog.filter((domain) => UI_DOMAIN_KEYS.includes(domain.domainKey)),
    []
  );

  const companyForm = useForm<CompanyFormValues>({
    resolver: zodResolver(companySchema),
    defaultValues: company,
  });
  const watchedIndustry = useWatch({ control: companyForm.control, name: 'industry' });

  useEffect(() => {
    companyForm.reset(company);
  }, [company, companyForm]);

  const inboxForm = useForm<InboxFormValues>({
    resolver: zodResolver(inboxSchema),
    defaultValues: {
      inboxes: inboxes.map((item) => ({
        id: item.id,
        email: item.email,
        friendlyName: item.friendlyName,
        primaryUse: item.primaryUse,
        primaryUseOther: item.primaryUseOther,
        notes: item.notes,
        allowSendingReplies: item.allowSendingReplies,
        replyFromAddress: item.replyFromAddress,
        allowedSenderDomainsInput: item.allowedSenderDomains.join(', '),
      })),
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: inboxForm.control,
    name: 'inboxes',
  });
  const watchedInboxes = useWatch({ control: inboxForm.control, name: 'inboxes' });

  useEffect(() => {
    inboxForm.reset({
      inboxes: inboxes.map((item) => ({
        id: item.id,
        email: item.email,
        friendlyName: item.friendlyName,
        primaryUse: item.primaryUse,
        primaryUseOther: item.primaryUseOther,
        notes: item.notes,
        allowSendingReplies: item.allowSendingReplies,
        replyFromAddress: item.replyFromAddress,
        allowedSenderDomainsInput: item.allowedSenderDomains.join(', '),
      })),
    });
  }, [inboxes, inboxForm]);

  const readiness = useMemo(
    () => computeAgentReadiness(uploadedData, { uiDomainKeys: UI_DOMAIN_KEYS }),
    [uploadedData]
  );

  const hasReplyEnabledInbox = inboxes.some((item) => item.allowSendingReplies);

  const onCompanySubmit = (data: CompanyFormValues) => {
    setCompany(data);
    nextStep();
  };

  const onInboxesSubmit = (data: InboxFormValues) => {
    const mapped = data.inboxes.map((formInbox) => {
      const existing = inboxes.find((item) => item.id === formInbox.id);
      const companySlug = slugify(company.domain || company.legalName);
      const forwardingAddress = `${companySlug}+${hashInbox(formInbox.email)}@forward.appzen.example`;
      return {
        ...(existing ?? inboxes[0]),
        id: formInbox.id,
        email: formInbox.email,
        friendlyName: formInbox.friendlyName,
        primaryUse: formInbox.primaryUse,
        primaryUseOther: formInbox.primaryUseOther ?? '',
        notes: formInbox.notes,
        allowSendingReplies: formInbox.allowSendingReplies,
        replyFromAddress: formInbox.replyFromAddress ?? '',
        allowedSenderDomains: (formInbox.allowedSenderDomainsInput ?? '')
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean),
        connection: {
          ...(existing?.connection ?? inboxes[0].connection),
          forwardingAddress,
          permissions: {
            ...(existing?.connection.permissions ?? {
              readEmails: true,
              readAttachments: true,
              sendEmails: true,
            }),
            sendEmails: formInbox.allowSendingReplies,
          },
        },
      };
    });

    setInboxes(mapped);
    nextStep();
  };

  const renderStep1 = () => {
    const subIndustries = industryMap[watchedIndustry ?? ''] ?? [];

    return (
      <Card>
        <CardHeader>
          <CardTitle>Company Details</CardTitle>
          <CardDescription>Provide your AP service centre profile for environment setup.</CardDescription>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 md:grid-cols-2" onSubmit={companyForm.handleSubmit(onCompanySubmit)}>
            <div className="md:col-span-2">
              <Label>Company legal name</Label>
              <Input {...companyForm.register('legalName')} />
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.legalName?.message}</p>
            </div>
            <div>
              <Label>Company domain</Label>
              <Input placeholder="example.com" {...companyForm.register('domain')} />
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.domain?.message}</p>
            </div>
            <div>
              <Label>Country</Label>
              <Input {...companyForm.register('country')} />
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.country?.message}</p>
            </div>
            <div>
              <Label>Industry</Label>
              <select
                className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm"
                {...companyForm.register('industry')}
              >
                <option value="">Select industry</option>
                {Object.keys(industryMap).map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.industry?.message}</p>
            </div>
            <div>
              <Label>Sub-industry</Label>
              <select
                className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm"
                {...companyForm.register('subIndustry')}
              >
                <option value="">Select sub-industry</option>
                {subIndustries.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.subIndustry?.message}</p>
            </div>
            <div>
              <Label>ERP system</Label>
              <select className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm" {...companyForm.register('erpSystem')}>
                <option value="SAP">SAP</option>
                <option value="Oracle">Oracle</option>
                <option value="NetSuite">NetSuite</option>
                <option value="D365">D365</option>
                <option value="CSV">CSV</option>
                <option value="Other">Other</option>
              </select>
            </div>
            <div>
              <Label>Timezone</Label>
              <Input placeholder="America/Chicago" {...companyForm.register('timezone')} />
              <p className="mt-1 text-xs text-rose-700">{companyForm.formState.errors.timezone?.message}</p>
            </div>
            <div className="md:col-span-2 flex justify-end">
              <Button type="submit">Save and Continue</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  };

  const renderStep2 = () => {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Email Inboxes</CardTitle>
          <CardDescription>
            Capture every shared mailbox and inbox the AP Inbox Agent will access.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={inboxForm.handleSubmit(onInboxesSubmit)}>
            {fields.map((field, index) => {
              const allowSendingReplies = watchedInboxes?.[index]?.allowSendingReplies;
              const emailValue = watchedInboxes?.[index]?.email ?? '';
              return (
                <Card key={field.id} className="border-dashed">
                  <CardContent className="grid gap-3 p-4 md:grid-cols-2">
                    <div>
                      <Label>Email address</Label>
                      <Input {...inboxForm.register(`inboxes.${index}.email`)} placeholder="ap@company.com" />
                      <p className="mt-1 text-xs text-rose-700">
                        {inboxForm.formState.errors.inboxes?.[index]?.email?.message}
                      </p>
                    </div>
                    <div>
                      <Label>Friendly name</Label>
                      <Input {...inboxForm.register(`inboxes.${index}.friendlyName`)} placeholder="AP Payments" />
                    </div>
                    <div>
                      <Label>Primary use</Label>
                      <select
                        className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm"
                        {...inboxForm.register(`inboxes.${index}.primaryUse`)}
                      >
                        <option value="invoices">Invoices</option>
                        <option value="payment inquiries">Payment inquiries</option>
                        <option value="statements">Statements</option>
                        <option value="tax forms">Tax forms</option>
                        <option value="bank changes">Bank changes</option>
                        <option value="general ap">General AP</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="md:col-span-2">
                      <Label>Notes / description</Label>
                      <Textarea
                        {...inboxForm.register(`inboxes.${index}.notes`)}
                        placeholder="What is this inbox used for primarily?"
                      />
                      <p className="mt-1 text-xs text-rose-700">
                        {inboxForm.formState.errors.inboxes?.[index]?.notes?.message}
                      </p>
                    </div>
                    <div className="md:col-span-2 flex items-center gap-3">
                      <Switch
                        checked={allowSendingReplies}
                        onCheckedChange={(value) =>
                          inboxForm.setValue(`inboxes.${index}.allowSendingReplies`, value)
                        }
                      />
                      <p className="text-sm">Allow sending replies from this inbox?</p>
                    </div>
                    {!allowSendingReplies && (
                      <div className="md:col-span-2">
                        <Label>Reply-from email address</Label>
                        <Input {...inboxForm.register(`inboxes.${index}.replyFromAddress`)} />
                        <p className="mt-1 text-xs text-rose-700">
                          {inboxForm.formState.errors.inboxes?.[index]?.replyFromAddress?.message}
                        </p>
                      </div>
                    )}
                    <div className="md:col-span-2">
                      <Label>Allowed sender domains list (comma-separated)</Label>
                      <Input
                        {...inboxForm.register(`inboxes.${index}.allowedSenderDomainsInput`)}
                        placeholder="supplier.com, partner.org"
                      />
                    </div>
                    {emailValue.includes('shared') && (
                      <p className="md:col-span-2 text-xs text-amber-700">
                        Shared mailbox detected. Tenant admin permissions may be required for delegated API access.
                      </p>
                    )}
                    <div className="md:col-span-2 flex justify-end">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        onClick={() => {
                          if (fields.length === 1) return;
                          remove(index);
                          removeInbox(field.id);
                        }}
                      >
                        <Trash2 className="h-4 w-4" /> Remove inbox
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}

            <div className="flex items-center justify-between">
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const id = crypto.randomUUID();
                  append({
                    id,
                    email: '',
                    friendlyName: '',
                    primaryUse: 'invoices',
                    primaryUseOther: '',
                    notes: '',
                    allowSendingReplies: true,
                    replyFromAddress: '',
                    allowedSenderDomainsInput: '',
                  });
                  addInbox();
                }}
              >
                <Plus className="h-4 w-4" /> Add inbox configuration
              </Button>
              <Button type="submit">Save and Continue</Button>
            </div>
          </form>
        </CardContent>
      </Card>
    );
  };

  const renderStep3 = () => {
    return (
      <div className="space-y-4">
        {inboxes.map((inbox) => (
          <Card key={inbox.id}>
            <CardHeader>
              <CardTitle>{inbox.friendlyName || inbox.email || 'Inbox Configuration'}</CardTitle>
              <CardDescription>{inbox.email || 'Set email in step 2 first.'}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <Label>Connection mode</Label>
                  <select
                    className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm"
                    value={inbox.connection.mode}
                    onChange={(event) =>
                      updateInbox(inbox.id, (item) => ({
                        ...item,
                        connection: { ...item.connection, mode: event.target.value as 'live' | 'test' },
                      }))
                    }
                  >
                    <option value="live">Live API connection</option>
                    <option value="test">Test mode (auto-forward)</option>
                  </select>
                </div>
                <div>
                  <Label>Provider</Label>
                  <select
                    className="h-10 w-full rounded-md border border-app-border bg-white px-3 text-sm"
                    value={inbox.connection.provider}
                    onChange={(event) =>
                      updateInbox(inbox.id, (item) => ({
                        ...item,
                        connection: {
                          ...item.connection,
                          provider: event.target.value as
                            | 'Google Workspace'
                            | 'Microsoft 365'
                            | 'IMAP'
                            | 'Other',
                        },
                      }))
                    }
                  >
                    <option value="Google Workspace">Google Workspace</option>
                    <option value="Microsoft 365">Microsoft 365</option>
                    <option value="IMAP">IMAP</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              {inbox.connection.mode === 'live' ? (
                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <Label>OAuth / Client ID (placeholder)</Label>
                    <Input
                      value={inbox.connection.oauthClientId}
                      onChange={(event) =>
                        updateInbox(inbox.id, (item) => ({
                          ...item,
                          connection: { ...item.connection, oauthClientId: event.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <Label>IMAP host / port (placeholder)</Label>
                    <div className="grid grid-cols-3 gap-2">
                      <Input
                        className="col-span-2"
                        placeholder="imap.example.com"
                        value={inbox.connection.imapHost}
                        onChange={(event) =>
                          updateInbox(inbox.id, (item) => ({
                            ...item,
                            connection: { ...item.connection, imapHost: event.target.value },
                          }))
                        }
                      />
                      <Input
                        placeholder="993"
                        value={inbox.connection.imapPort}
                        onChange={(event) =>
                          updateInbox(inbox.id, (item) => ({
                            ...item,
                            connection: { ...item.connection, imapPort: event.target.value },
                          }))
                        }
                      />
                    </div>
                  </div>
                  <div className="md:col-span-2 space-y-2 rounded-lg border border-app-border bg-slate-50 p-3 text-sm">
                    <div className="font-medium">Permissions checklist</div>
                    <div className="flex items-center gap-2">
                      <Checkbox checked={inbox.connection.permissions.readEmails} /> read emails
                    </div>
                    <div className="flex items-center gap-2">
                      <Checkbox checked={inbox.connection.permissions.readAttachments} /> read attachments
                    </div>
                    <div className="flex items-center gap-2">
                      <Checkbox checked={inbox.connection.permissions.sendEmails} /> send emails
                    </div>
                  </div>
                  <div className="md:col-span-2 text-right">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        updateInbox(inbox.id, (item) => ({
                          ...item,
                          connection: { ...item.connection, lastTestResult: 'pass' },
                        }))
                      }
                    >
                      Test connection (simulated)
                    </Button>
                    {inbox.connection.lastTestResult && (
                      <span className="ml-3 text-xs text-emerald-700">Connection test passed</span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3 rounded-lg border border-app-border bg-slate-50 p-4 text-sm">
                  <p>
                    Set up auto-forwarding from <strong>{inbox.email || 'your inbox'}</strong> to{' '}
                    <strong>{inbox.connection.forwardingAddress || 'generated-forward-address'}</strong>
                  </p>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={inbox.connection.forwardingEnabled}
                      onCheckedChange={(value) =>
                        updateInbox(inbox.id, (item) => ({
                          ...item,
                          connection: { ...item.connection, forwardingEnabled: Boolean(value) },
                        }))
                      }
                    />
                    I have enabled forwarding
                  </div>
                  <div className="text-right">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        addInboxTask({
                          title: `Test inbound email received (${inbox.friendlyName})`,
                          description: `Simulated forwarding message routed from ${inbox.email}.`,
                          category: 'Submitted',
                          inboxLabel: inbox.friendlyName || inbox.email,
                        })
                      }
                    >
                      <Send className="h-4 w-4" /> Send test email (simulated)
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    );
  };

  const renderStep4 = () => {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {agents.map((agent) => {
            const readinessItem = readiness.find((item) => item.agentKey === agent.id);
            const agentMeta = agentCatalog.find((item) => item.key === agent.id);
            const emailWarning =
              agentMeta?.emailCapabilities?.needsSend && !hasReplyEnabledInbox
                ? 'No inbox is configured to send replies. Vendor response capabilities will be limited.'
                : undefined;
            if (!readinessItem) return null;
            const effectiveEnabled = readinessItem.status === 'blocked' ? false : agent.enabled;
            const toggleDisabled = readinessItem.status === 'blocked';
            const toggleWarning =
              readinessItem.status === 'blocked'
                ? 'Cannot activate: missing mandatory data'
                : readinessItem.status === 'degraded'
                ? 'Will run in degraded mode: missing recommended data'
                : undefined;
            return (
              <AgentCard
                key={agent.id}
                agentId={agent.id}
                enabled={effectiveEnabled}
                status={readinessItem.status}
                missingMandatory={readinessItem.missingMandatory}
                missingRecommended={readinessItem.missingRecommended}
                missingOptional={readinessItem.missingOptional}
                notes={readinessItem.notes}
                emailWarning={emailWarning}
                toggleDisabled={toggleDisabled}
                toggleWarning={toggleWarning}
                onToggle={(enabled) => setAgentEnabled(agent.id, enabled)}
              />
            );
          })}
        </div>
      </div>
    );
  };

  const renderStep5 = () => {
    const showToast = (type: 'success' | 'error', message: string) => {
      setToast({ type, message });
      window.setTimeout(() => setToast(null), 3000);
    };

    const domainFilenameMap: Record<string, string> = {
      supplier_master: 'supplier.csv',
      supplier_contacts: 'supplier_contacts.csv',
      supplier_banking: 'supplier_banking.csv',
      invoice_header: 'invoice_header.csv',
      invoice_lines: 'invoice_lines.csv',
      invoice_exceptions: 'invoice_exceptions.csv',
      payments: 'payments.csv',
      credits: 'credits.csv',
    };

    const handleDownloadTemplates = async () => {
      setIsPreparingDownload(true);
      try {
        const files = schemaCatalog.map((domain) => ({
          name: `${domain.domainKey}_template.csv`,
          content: createTemplateCsv(domain.domainKey, templateIncludeOptional),
        }));
        await downloadZip('appzen_csv_templates.zip', files);
        showToast('success', `Downloaded ${files.length} CSV templates.`);
      } catch (error) {
        console.error('Template download failed', error);
        showToast('error', 'Template download failed. Please try again.');
      } finally {
        setIsPreparingDownload(false);
      }
    };

    const handleDataDemoDownload = async () => {
      setIsPreparingDownload(true);
      try {
        const dataset = generateDemoDataset(demoVersion);
        const validation = validateDemoDataset(dataset);
        if (!validation.valid) {
          console.error('Demo dataset validation failed', validation.errors);
          showToast('error', 'Data Demo generation failed validation. See console for details.');
          return;
        }

        const demoDomainRows: Record<string, Array<Record<string, unknown>>> = {
          supplier_master: dataset.suppliers,
          supplier_contacts: dataset.supplierContacts,
          supplier_banking: dataset.supplierBanking,
          invoice_header: dataset.invoiceHeaders,
          invoice_lines: dataset.invoiceLines,
          invoice_exceptions: dataset.invoiceExceptions,
          payments: dataset.payments,
          credits: dataset.credits,
        };

        const files = Object.entries(domainFilenameMap).map(([domainKey, fileName]) => {
          const headers = getDomainHeaders(domainKey, true);
          const rows = demoDomainRows[domainKey] ?? [];
          return {
            name: fileName,
            content: objectsToCsv(headers, rows),
          };
        });

        try {
          await downloadZip('appzen_data_demo.zip', files);
          showToast('success', `Data Demo v${demoVersion} downloaded as ZIP.`);
        } catch (zipError) {
          console.error('ZIP export failed, falling back to individual files.', zipError);
          for (const file of files) {
            downloadFile(file.name, file.content);
          }
          showToast('success', `Data Demo v${demoVersion} downloaded as individual CSV files.`);
        }
      } catch (error) {
        console.error('Data demo download failed', error);
        showToast('error', 'Data Demo download failed. Please try again.');
      } finally {
        setIsPreparingDownload(false);
      }
    };

    const handleTemplateDownload = (domainId: string) => {
      const domain = schemaCatalog.find((item) => item.domainKey === domainId);
      if (!domain) return;
      const csv = createTemplateCsv(domain.domainKey, templateIncludeOptional);
      downloadFile(`${domain.domainKey}_template.csv`, csv);
    };

    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Templates & Demo Data</CardTitle>
            <CardDescription>
              Download schema-driven templates and deterministic cross-domain demo datasets.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 text-sm">
              <Checkbox
                checked={templateIncludeOptional}
                onCheckedChange={(value) => setTemplateIncludeOptional(Boolean(value))}
              />
              Include optional fields in template headers
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void handleDownloadTemplates()} disabled={isPreparingDownload}>
                {isPreparingDownload ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                Download Templates
              </Button>
              <Button
                variant="secondary"
                onClick={() => void handleDataDemoDownload()}
                disabled={isPreparingDownload}
              >
                {isPreparingDownload ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileArchive className="h-4 w-4" />
                )}
                Data Demo
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setDemoVersion((value) => value + 1);
                  showToast('success', `Data Demo version bumped to v${demoVersion + 1}.`);
                }}
              >
                <RefreshCcw className="h-4 w-4" />
                Regenerate
              </Button>
            </div>
            <p className="text-xs text-app-muted">
              Data Demo v{demoVersion}: deterministic dataset with referential integrity across 8 domains.
            </p>
          </CardContent>
        </Card>

        <FileUploader onParsed={(files) => setPendingFiles((prev) => [...prev, ...files])} />

        {pendingFiles.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Map Uploaded Files to Schema Domains</CardTitle>
              <CardDescription>Select which domain each CSV represents before importing.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {pendingFiles.map((file, index) => (
                <div key={`${file.fileName}-${index}`} className="grid gap-3 rounded-lg border border-app-border p-3 md:grid-cols-4">
                  <div className="md:col-span-2 text-sm">
                    <div className="font-medium">{file.fileName}</div>
                    <div className="text-xs text-app-muted">{file.recordCount} records</div>
                  </div>
                  <div>
                    <Select
                      value={file.domainId}
                      onValueChange={(value) =>
                        setPendingFiles((items) =>
                          items.map((item, itemIndex) =>
                            itemIndex === index ? { ...item, domainId: value } : item
                          )
                        )
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select domain" />
                      </SelectTrigger>
                      <SelectContent>
                        {uiDomains.map((domain) => (
                          <SelectItem key={domain.domainKey} value={domain.domainKey}>
                            {domain.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="text-right">
                    <Button
                      variant="secondary"
                      disabled={!file.domainId}
                      onClick={() => {
                        if (!file.domainId) return;
                        upsertUploadedDomain({
                          domainId: file.domainId,
                          fileName: file.fileName,
                          headers: file.headers,
                          recordCount: file.recordCount,
                          lastUploadAt: Date.now(),
                        });
                        setPendingFiles((items) => items.filter((_, itemIndex) => itemIndex !== index));
                      }}
                    >
                      Import
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Sample CSV Templates</CardTitle>
            <CardDescription>Download domain templates to prepare your source exports.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {uiDomains.map((domain) => (
              <Button
                key={domain.domainKey}
                variant="secondary"
                size="sm"
                onClick={() => handleTemplateDownload(domain.domainKey)}
              >
                <Download className="h-4 w-4" /> {domain.label}
              </Button>
            ))}
          </CardContent>
        </Card>

        {uploadedData.map((domainUpload) => {
          const domain = schemaCatalog.find((item) => item.domainKey === domainUpload.domainId);
          if (!domain) return null;
          const coverage = computeDomainCoverage(domain.domainKey, uploadedData);
          if (!coverage) return null;
          return (
            <div key={domain.domainKey} className="space-y-2">
              <div className="text-sm text-app-muted">
                {domainUpload.fileName} • {domainUpload.recordCount} records • Last upload{' '}
                {new Date(domainUpload.lastUploadAt).toLocaleString()}
              </div>
              <CoverageTable title={domain.label} rows={coverage} />
            </div>
          );
        })}

        <Card>
          <CardHeader>
            <CardTitle>Agent Eligibility Matrix</CardTitle>
            <CardDescription>Cells show how each domain affects each agent (check/warn/block).</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-app-border text-app-muted">
                    <th className="pb-2 text-left">Agent</th>
                    {uiDomains.map((domain) => (
                      <th key={domain.domainKey} className="pb-2 text-left">
                        {domain.label}
                      </th>
                    ))}
                    <th className="pb-2 text-left">Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {agentCatalog.map((agent) => {
                    const summary = readiness.find((item) => item.agentKey === agent.key);
                    if (!summary) return null;
                    const optionalByDomain = groupMissingByDomain(summary.missingOptional);
                    const mandatoryByDomain = groupMissingByDomain(summary.missingMandatory);
                    const recommendedByDomain = groupMissingByDomain(summary.missingRecommended);
                    return (
                      <tr key={agent.key} className="border-b border-app-border/60 align-top">
                        <td className="py-2 font-medium">{agent.name}</td>
                        {uiDomains.map((domain) => {
                          const status = computeAgentDomainCellStatus(
                            agent.key,
                            domain.domainKey,
                            uploadedData
                          );
                          const label =
                            status === 'na'
                              ? '-'
                              : status === 'ready'
                              ? 'check'
                              : status === 'degraded'
                              ? 'warn'
                              : 'block';
                          const className =
                            status === 'ready'
                              ? 'text-emerald-700'
                              : status === 'degraded'
                              ? 'text-orange-700'
                              : status === 'blocked'
                              ? 'text-rose-700'
                              : 'text-slate-400';
                          return (
                            <td key={domain.domainKey} className={`py-2 ${className}`}>
                              {label}
                            </td>
                          );
                        })}
                        <td className="py-2">
                          <div className="space-y-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${
                                summary.status === 'ready'
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                  : summary.status === 'degraded'
                                  ? 'border-orange-200 bg-orange-50 text-orange-700'
                                  : 'border-rose-200 bg-rose-50 text-rose-700'
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  summary.status === 'ready'
                                    ? 'bg-emerald-600'
                                    : summary.status === 'degraded'
                                    ? 'bg-orange-500'
                                    : 'bg-rose-600'
                                }`}
                              />
                              {summary.status === 'ready'
                                ? 'GREEN / Ready'
                                : summary.status === 'degraded'
                                ? 'ORANGE / Degraded'
                                : 'RED / Blocked'}
                            </span>
                            <details>
                              <summary className="cursor-pointer text-xs text-app-blue">Details</summary>
                              <div className="mt-2 space-y-2 text-xs">
                                <div className="text-rose-700">
                                  <div className="font-semibold">Missing Mandatory</div>
                                  {summary.missingMandatory.length === 0 && <div>None</div>}
                                  {Object.entries(mandatoryByDomain).map(([domainLabel, fields]) => (
                                    <div key={`m-${agent.key}-${domainLabel}`}>
                                      {domainLabel}: {fields.map((field) => field.label).join(', ')}
                                    </div>
                                  ))}
                                </div>
                                <div className="text-orange-700">
                                  <div className="font-semibold">Missing Recommended</div>
                                  {summary.missingRecommended.length === 0 && <div>None</div>}
                                  {Object.entries(recommendedByDomain).map(([domainLabel, fields]) => (
                                    <div key={`r-${agent.key}-${domainLabel}`}>
                                      {domainLabel}: {fields.map((field) => field.label).join(', ')}
                                    </div>
                                  ))}
                                </div>
                                <div className="text-slate-600">
                                  <div className="font-semibold">Nice-to-have / Optional</div>
                                  {summary.missingOptional.length === 0 && <div>None</div>}
                                  {Object.entries(optionalByDomain).map(([domainLabel, fields]) => (
                                    <div key={`o-${agent.key}-${domainLabel}`}>
                                      {domainLabel}: {fields.map((field) => field.label).join(', ')}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </details>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
        {toast && (
          <div
            className={`fixed bottom-4 right-4 z-50 rounded-lg border px-4 py-3 text-sm shadow-soft ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4" />
              {toast.message}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderStep6 = () => {
    const enabledAgents = agents.filter((item) => {
      const summary = readiness.find((entry) => entry.agentKey === item.id);
      return item.enabled && summary?.status !== 'blocked';
    });

    return (
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Review & Activate</CardTitle>
            <CardDescription>Validate setup summary before activation.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <h4 className="text-sm font-semibold">Company details</h4>
              <p className="text-sm text-app-muted">
                {company.legalName || 'N/A'} • {company.country || 'N/A'} • {company.industry || 'N/A'} /{' '}
                {company.subIndustry || 'N/A'}
              </p>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Inboxes and connection modes</h4>
              <div className="mt-2 space-y-2">
                {inboxes.map((inbox) => (
                  <div key={inbox.id} className="rounded-md border border-app-border p-3 text-sm">
                    <div className="font-medium">{inbox.friendlyName}</div>
                    <div className="text-app-muted">
                      {inbox.email} • {inbox.connection.mode === 'live' ? 'Live API' : 'Test mode'}
                    </div>
                    {inbox.connection.mode === 'test' && (
                      <div className="text-app-muted">Forwarding: {inbox.connection.forwardingAddress}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Agents enabled + readiness</h4>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {enabledAgents.map((agent) => {
                  const readinessItem = readiness.find((item) => item.agentKey === agent.id);
                  return (
                    <div key={agent.id} className="flex items-center justify-between rounded-md border border-app-border p-3 text-sm">
                      <span>{agentCatalog.find((item) => item.key === agent.id)?.name}</span>
                      <Badge
                        variant={
                          readinessItem?.status === 'ready'
                            ? 'success'
                            : readinessItem?.status === 'degraded'
                            ? 'warning'
                            : 'danger'
                        }
                      >
                        {readinessItem?.status.toUpperCase()}
                      </Badge>
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold">Uploaded data coverage summary</h4>
              <p className="text-sm text-app-muted">{uploadedData.length} domains uploaded</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  activate();
                  router.push('/inbox');
                }}
              >
                Activate
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  const exportPayload = {
                    exportedAt: new Date().toISOString(),
                    company,
                    inboxes,
                    agents,
                    uploadedData,
                  };
                  const blob = new Blob([JSON.stringify(exportPayload, null, 2)], {
                    type: 'application/json',
                  });
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement('a');
                  link.href = url;
                  link.download = 'appzen-onboarding-config.json';
                  link.click();
                  URL.revokeObjectURL(url);
                }}
              >
                Export config
              </Button>
              <Button
                variant="destructive"
                onClick={() => {
                  resetAll();
                  setPendingFiles([]);
                }}
              >
                Reset onboarding
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <TooltipProvider>
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Inbox-AP Service Center</h1>
            <p className="mt-1 text-sm text-app-muted">
              Configure inbox access, data coverage, and AI agent readiness before activation.
            </p>
          </div>
          <Button variant="secondary" onClick={() => seedDemo()}>
            <Sparkles className="h-4 w-4" />
            Demo Seed
          </Button>
        </div>

        <Stepper currentStep={currentStep} onStepChange={setCurrentStep} />

        <Card className="border-blue-100 bg-blue-50">
          <CardContent className="flex items-center gap-2 p-3.5 text-sm font-medium text-blue-800">
            <Info className="h-4 w-4" />
            Step {currentStep} of 6: {steps[currentStep - 1]}
          </CardContent>
        </Card>

        {currentStep === 1 && renderStep1()}
        {currentStep === 2 && renderStep2()}
        {currentStep === 3 && renderStep3()}
        {currentStep === 4 && renderStep4()}
        {currentStep === 5 && renderStep5()}
        {currentStep === 6 && renderStep6()}

        {currentStep > 2 && (
          <div className="flex justify-between">
            <Button variant="secondary" onClick={prevStep}>
              Back
            </Button>
            {currentStep < 6 && (
              <Button onClick={nextStep}>
                Next <CheckCircle2 className="h-4 w-4" />
              </Button>
            )}
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Reference Views</CardTitle>
            <CardDescription>Quickly inspect onboarding outputs by route.</CardDescription>
          </CardHeader>
          <CardContent>
            <Tabs defaultValue="inbox">
              <TabsList>
                <TabsTrigger value="inbox">Inbox Preview</TabsTrigger>
                <TabsTrigger value="data">Data Readiness</TabsTrigger>
              </TabsList>
              <TabsContent value="inbox" className="text-sm text-app-muted">
                /inbox renders summary cards, task tabs, and simulated work items.
              </TabsContent>
              <TabsContent value="data" className="text-sm text-app-muted">
                Step 5 coverage and matrix are computed from uploaded CSV headers per schema domain.
              </TabsContent>
            </Tabs>
            <div className="mt-3 text-xs text-app-muted">
              <Tooltip>
                <TooltipTrigger className="underline">How readiness is computed</TooltipTrigger>
                <TooltipContent>
                  Missing mandatory fields = blocked. Missing recommended fields = degraded.
                </TooltipContent>
              </Tooltip>
            </div>
          </CardContent>
        </Card>
      </div>
    </TooltipProvider>
  );
}
