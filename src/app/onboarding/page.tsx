'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Download, FileText, Mail, Upload } from 'lucide-react';
import { LayerStatusCards } from '@/components/LayerStatusCards';
import { QuestionRow } from '@/components/QuestionRow';
import { Stepper } from '@/components/Stepper';
import { questionCatalog, layerLabels } from '@/lib/questionCatalog';
import {
  extractDocumentText,
  inferAnswersFromDocumentText,
  parseCoaCsv,
  parseCostCentersCsv,
  parseDoaCsv,
  parseSopConfigCsv,
} from '@/lib/prefillEngine';
import { applyScopeRules } from '@/lib/scopeRules';
import { useOnboardingStore } from '@/store/onboardingStore';
import { LayerNumber, Question } from '@/types/policyOnboarding';

const scopeSchema = z.object({
  companyName: z.string().min(1),
  rolloutTrack: z.enum(['Simple', 'Standard', 'Enterprise']),
  phased: z.boolean(),
  entityCountBand: z.enum(['1', '2-5', '6-20', '21+']),
  policyStandardization: z.enum(['global', 'global_overrides', 'per_entity']),
  apTeamSizeBand: z.enum(['1-5', '6-20', '21-50', '51-100', '100+']),
  invoiceVolumeBand: z.enum(['<1k', '1-10k', '10-50k', '50k+']),
  erpPrimary: z.enum(['SAP', 'OracleEBS', 'OracleFusion', 'NetSuite', 'Coupa', 'Workday']),
  procurementPlatform: z.enum(['same', 'coupa_ariba_other', 'none']),
  poUsageBand: z.enum(['none', '<25', '25-75', '>75']),
  poMatchTypes: z.array(z.string()),
  receiptsDiscipline: z.enum(['strong', 'mixed', 'weak']),
  vertical: z.enum(['manufacturing', 'distribution', 'services', 'saas', 'finserv', 'other']),
  approvalsModel: z.enum(['costCenterOwner', 'managerChain', 'roleGroups', 'mixed']),
  doaExists: z.enum(['yes', 'partial', 'no']),
});

type ScopeForm = z.infer<typeof scopeSchema>;

const steps = [
  'Get Started',
  'Uploads + Prefill',
  'Layer 1 Intake & Capture',
  'Layer 3 Non-PO Policy',
  'Layer 2 PO & Matching',
  'Layer 4 Coding Policy',
  'Layer 5 Approvals & Workflow',
  'Layer 6 Controls & Governance',
  'Layer 7 Integration & IT',
  'Review + Collaborate + Activate',
];

const stepToLayerMap: Partial<Record<number, LayerNumber>> = {
  2: 1,
  3: 3,
  4: 2,
  5: 4,
  6: 5,
  7: 6,
  8: 7,
};

const layerToStepMap: Record<LayerNumber, number> = {
  1: 2,
  2: 4,
  3: 3,
  4: 5,
  5: 6,
  6: 7,
  7: 8,
};

function fieldValueToText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value);
  return '';
}

function LayerQuestions({
  layer,
  autoSuggestPersona,
}: {
  layer: LayerNumber;
  autoSuggestPersona?: boolean;
}) {
  const {
    scopeProfile,
    answers,
    referenceData,
    upsertAnswer,
    confirmAnswer,
    assignQuestion,
  } = useOnboardingStore();

  const questions = useMemo(
    () =>
      questionCatalog
        .filter((q) => q.layer === layer && scopeProfile.questionRules[q.policyKey]?.visible)
        .sort((a, b) => Number(scopeProfile.questionRules[b.policyKey]?.required) - Number(scopeProfile.questionRules[a.policyKey]?.required)),
    [layer, scopeProfile]
  );

  const grouped = questions.reduce<Record<string, Question[]>>((acc, question) => {
    const section = question.section || 'General';
    if (!acc[section]) acc[section] = [];
    acc[section].push(question);
    return acc;
  }, {});

  useEffect(() => {
    questions.forEach((question) => {
      const hasAnswer = Boolean(answers[question.policyKey]);
      if (hasAnswer || question.defaultValue === undefined) return;
      upsertAnswer(question.policyKey, question.defaultValue, 'prefilled_needs_confirmation', {
        type: 'manual',
        note: 'Best-practice default',
      }, 0.9);
    });
  }, [answers, questions, upsertAnswer]);

  return (
    <div className="space-y-5">
      {Object.entries(grouped).map(([section, sectionQuestions]) => (
        <div key={section} className="space-y-3">
          <div className="text-sm font-semibold text-slate-700">{section}</div>
          {sectionQuestions.map((question) => {
            const answer = answers[question.policyKey];
            return (
              <QuestionRow
                key={question.policyKey}
                question={question}
                value={answer?.value}
                status={answer?.status || 'unanswered'}
                confidence={answer?.confidence}
                onChange={(next) =>
                  upsertAnswer(question.policyKey, next, answer?.status === 'confirmed' ? 'confirmed' : 'prefilled_needs_confirmation', {
                    type: 'manual',
                    note: 'Manual edit',
                  })
                }
                onConfirm={() => confirmAnswer(question.policyKey)}
                onAssign={(payload) => {
                  const assignment = assignQuestion({
                    policyKey: question.policyKey,
                    assignee: { name: payload.name, email: payload.email, persona: payload.persona },
                    message: payload.message,
                    dueDate: payload.dueDate,
                    createdBy: { name: 'Controller', email: 'controller@appzen.example' },
                  });
                  const link = `${window.location.origin}/collaboration/respond?assignmentId=${assignment.id}&token=${assignment.token}`;
                  const emailText = `Subject: AP Onboarding Input Needed - ${question.title}\n\n${payload.message}\n\nRespond: ${link}`;
                  navigator.clipboard.writeText(emailText).catch(() => undefined);
                  alert(`Assignment created. Email text copied.\n\nmailto:${payload.email}?subject=${encodeURIComponent(`AP Onboarding Input Needed - ${question.title}`)}\n\nShare link:\n${link}`);
                }}
                sources={answer?.sources || []}
                history={answer?.history || []}
                accounts={referenceData.coa?.accounts || []}
                costCenters={referenceData.costCenters?.items || []}
              />
            );
          })}
        </div>
      ))}

      {autoSuggestPersona ? (
        <button
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
          onClick={() => {
            questions.forEach((q) => {
              const a = answers[q.policyKey];
              if (!a || a.status === 'unanswered') {
                assignQuestion({
                  policyKey: q.policyKey,
                  assignee: {
                    name: `${q.ownerPersona} Owner`,
                    email: `${q.ownerPersona.toLowerCase().replace(/[^a-z]/g, '')}@example.com`,
                    persona: q.ownerPersona,
                  },
                  message: `Please provide policy answer for ${q.title}`,
                  createdBy: { name: 'Controller', email: 'controller@appzen.example' },
                });
              }
            });
          }}
        >
          Assign remaining to suggested personas
        </button>
      ) : null}
    </div>
  );
}

export default function OnboardingPage() {
  const router = useRouter();
  const {
    scopeProfile,
    currentStep,
    answers,
    uploads,
    assignments,
    setCurrentStep,
    setScopeProfile,
    recalculateScope,
    bulkUpsertPrefilled,
    setReferenceData,
    addUploadMeta,
    upsertAnswer,
    exportPackage,
    getLayerStatuses,
  } = useOnboardingStore();

  const [uploadType, setUploadType] = useState('SOP Config CSV');
  const [uploadMessage, setUploadMessage] = useState('');

  const scopeForm = useForm<ScopeForm>({
    resolver: zodResolver(scopeSchema),
    defaultValues: {
      companyName: scopeProfile.companyName,
      rolloutTrack: scopeProfile.rolloutTrack,
      phased: scopeProfile.phased,
      entityCountBand: scopeProfile.entityCountBand,
      policyStandardization: scopeProfile.policyStandardization,
      apTeamSizeBand: scopeProfile.apTeamSizeBand,
      invoiceVolumeBand: scopeProfile.invoiceVolumeBand,
      erpPrimary: scopeProfile.erpPrimary,
      procurementPlatform: scopeProfile.procurementPlatform,
      poUsageBand: scopeProfile.poUsageBand,
      poMatchTypes: scopeProfile.poMatchTypes,
      receiptsDiscipline: scopeProfile.receiptsDiscipline,
      vertical: scopeProfile.vertical,
      approvalsModel: scopeProfile.approvalsModel,
      doaExists: scopeProfile.doaExists,
    },
  });

  const layerStatuses = getLayerStatuses();

  const stepItems = steps.map((label, idx) => {
    if (idx < 2 || idx > 8) return { id: idx, label };
    const layer = stepToLayerMap[idx] as LayerNumber;
    const state = layerStatuses.find((x) => x.layer === layer)?.status || 'Pending';
    return { id: idx, label, chip: state };
  });

  const handleUpload = async (file: File) => {
    const text = await file.text();
    addUploadMeta({ filename: file.name, fileType: uploadType, uploadedAt: Date.now() });

    try {
      if (uploadType === 'SOP Config CSV') {
        const prefilled = parseSopConfigCsv(text, file.name);
        bulkUpsertPrefilled(prefilled);
        setUploadMessage(`Imported ${Object.keys(prefilled).length} SOP config answers.`);
      } else if (uploadType === 'CoA CSV') {
        setReferenceData({ coa: parseCoaCsv(text, file.name) });
        setUploadMessage('Imported Chart of Accounts for accountPicker questions.');
      } else if (uploadType === 'Cost Center CSV') {
        setReferenceData({ costCenters: parseCostCentersCsv(text, file.name) });
        setUploadMessage('Imported Cost Centers for costCenterPicker questions.');
      } else if (uploadType === 'DoA CSV/XLSX') {
        const rows = parseDoaCsv(text);
        upsertAnswer('l5.approvals.doa.matrix', rows, 'prefilled_needs_confirmation', {
          type: 'sop_csv',
          filename: file.name,
          rowId: 'all',
        });
        setUploadMessage(`Imported ${rows.length} DoA rows.`);
      } else {
        const raw = file.name.toLowerCase().endsWith('.docx') || file.name.toLowerCase().endsWith('.pdf') ? await extractDocumentText(file) : text;
        const inferred = inferAnswersFromDocumentText(raw, file.name);
        bulkUpsertPrefilled(inferred);
        setUploadMessage(`Extracted ${Object.keys(inferred).length} suggested answers from document.`);
      }
    } catch (error) {
      setUploadMessage(`Upload parse failed: ${String(error)}`);
    }
  };

  const prefilledEntries = Object.values(answers).filter((a) => a.status === 'prefilled_needs_confirmation');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Policy-Driven Autonomous AP Onboarding</h1>
        <p className="mt-1 text-sm text-slate-600">Tailored 7-layer questionnaire with prefill, collaboration, and SOP generation.</p>
      </div>

      <Stepper steps={stepItems} currentStep={currentStep} onStepClick={setCurrentStep} />

      {currentStep === 0 ? (
        <section className="space-y-4 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">Step 0: Get Started</h2>
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={scopeForm.handleSubmit((values) => {
              const nextScope = applyScopeRules({
                ...scopeProfile,
                ...values,
              });
              setScopeProfile(nextScope);
              recalculateScope();
              setCurrentStep(1);
            })}
          >
            <div className="space-y-1">
              <label htmlFor="companyName" className="text-xs font-medium text-slate-700">Company Name</label>
              <input id="companyName" className="w-full rounded border px-3 py-2 text-sm" placeholder="Company" {...scopeForm.register('companyName')} />
            </div>
            <div className="space-y-1">
              <label htmlFor="rolloutTrack" className="text-xs font-medium text-slate-700">Rollout Track</label>
              <select id="rolloutTrack" className="w-full rounded border px-3 py-2 text-sm" {...scopeForm.register('rolloutTrack')}>
                <option>Simple</option><option>Standard</option><option>Enterprise</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="erpPrimary" className="text-xs font-medium text-slate-700">ERP/P2P System</label>
              <select id="erpPrimary" className="w-full rounded border px-3 py-2 text-sm" {...scopeForm.register('erpPrimary')}>
                <option value="SAP">SAP</option>
                <option value="OracleEBS">Oracle EBS</option>
                <option value="OracleFusion">Oracle Fusion</option>
                <option value="NetSuite">NetSuite</option>
                <option value="Coupa">Coupa</option>
                <option value="Workday">Workday</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="poUsageBand" className="text-xs font-medium text-slate-700">PO Usage Band</label>
              <select id="poUsageBand" className="w-full rounded border px-3 py-2 text-sm" {...scopeForm.register('poUsageBand')}>
                <option value="none">none</option><option value="<25">&lt;25</option><option value="25-75">25-75</option><option value=">75">&gt;75</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="apTeamSizeBand" className="text-xs font-medium text-slate-700">AP Team Size</label>
              <select id="apTeamSizeBand" className="w-full rounded border px-3 py-2 text-sm" {...scopeForm.register('apTeamSizeBand')}>
                <option>1-5</option><option>6-20</option><option>21-50</option><option>51-100</option><option>100+</option>
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="vertical" className="text-xs font-medium text-slate-700">Industry Vertical</label>
              <select id="vertical" className="w-full rounded border px-3 py-2 text-sm" {...scopeForm.register('vertical')}>
                <option>manufacturing</option><option>distribution</option><option>services</option><option>saas</option><option>finserv</option><option>other</option>
              </select>
            </div>
            <div className="md:col-span-2 flex justify-end">
              <button className="rounded-md bg-blue-600 px-4 py-2 text-sm text-white" type="submit">Apply Tailoring</button>
            </div>
          </form>
          <div className="rounded border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            Enabled layers: {Object.entries(scopeProfile.layersEnabled).filter(([, v]) => v).map(([k]) => k.toUpperCase()).join(', ')}
            <br />
            Compliance modules: VAT {scopeProfile.complianceModules.vat ? 'on' : 'off'} | GST {scopeProfile.complianceModules.indiaGst ? 'on' : 'off'}
          </div>
        </section>
      ) : null}

      {currentStep === 1 ? (
        <section className="space-y-4 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">Step 1: Policy & Data Uploads + Prefill Review</h2>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <label htmlFor="uploadType" className="text-xs font-medium text-slate-700">Upload Type</label>
              <select id="uploadType" value={uploadType} onChange={(e) => setUploadType(e.target.value)} className="w-full rounded border px-3 py-2 text-sm">
                {['Accounting Policy', 'AP SOP', 'Procurement Policy', 'DoA CSV/XLSX', 'SOP Config CSV', 'CoA CSV', 'Cost Center CSV', 'Other'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label htmlFor="uploadFile" className="text-xs font-medium text-slate-700">File</label>
              <label htmlFor="uploadFile" className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm">
                <Upload className="h-4 w-4" /> Upload file
              </label>
              <input
                id="uploadFile"
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                }}
              />
            </div>
            <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">{uploadMessage || 'No uploads yet'}</div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded border p-3">
              <div className="text-sm font-semibold">Prefill Review</div>
              <div className="mt-2 space-y-2">
                {prefilledEntries.slice(0, 15).map((entry) => (
                  <div key={entry.policyKey} className="rounded border border-slate-200 p-2 text-xs">
                    <div className="font-semibold">
                      {questionCatalog.find((q) => q.policyKey === entry.policyKey)?.title || 'Question'}
                    </div>
                    <div className="text-slate-600">{fieldValueToText(entry.value)}</div>
                    <div className="mt-1 flex gap-2">
                      <button className="rounded border px-2 py-1" onClick={() => useOnboardingStore.getState().confirmAnswer(entry.policyKey)}>Accept</button>
                    </div>
                  </div>
                ))}
                {prefilledEntries.length === 0 ? <div className="text-xs text-slate-500">No prefilled answers yet.</div> : null}
              </div>
            </div>

            <div className="rounded border p-3">
              <div className="text-sm font-semibold">Imported assets</div>
              <div className="mt-2 space-y-2 text-xs">
                <div>CoA: {useOnboardingStore.getState().referenceData.coa?.accounts.length || 0} accounts</div>
                <div>Cost Centers: {useOnboardingStore.getState().referenceData.costCenters?.items.length || 0}</div>
                <div>Uploads: {uploads.length}</div>
                {uploads.slice(0, 5).map((u, idx) => (
                  <div key={`${u.filename}-${idx}`}>{u.filename} ({u.fileType})</div>
                ))}
              </div>
            </div>
          </div>

          <div>
            <button
              className="rounded-md border border-slate-300 px-3 py-2 text-sm"
              onClick={() => {
                prefilledEntries
                  .filter((e) => (e.confidence || 0) >= 0.8)
                  .forEach((e) => useOnboardingStore.getState().confirmAnswer(e.policyKey));
              }}
            >
              Bulk accept high confidence (&gt;=0.8)
            </button>
          </div>
        </section>
      ) : null}

      {currentStep >= 2 && currentStep <= 8 ? (
        <section className="space-y-4 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">Step {currentStep}: {steps[currentStep]}</h2>
          {currentStep === 4 && !scopeProfile.layersEnabled.l2 ? (
            <div className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800">
              Layer 2 is hidden because PO usage is set to &quot;none&quot; in Step 0.
            </div>
          ) : (
            <LayerQuestions layer={stepToLayerMap[currentStep] as LayerNumber} />
          )}
        </section>
      ) : null}

      {currentStep === 9 ? (
        <section className="space-y-4 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">Step 9: Review + Collaborate + Activate</h2>
          <LayerStatusCards statuses={layerStatuses} />

          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-slate-600">
                <tr>
                  <th className="px-3 py-2">Layer</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Counts</th>
                  <th className="px-3 py-2">Actions</th>
                </tr>
              </thead>
              <tbody>
                {layerStatuses.map((s) => (
                  <tr key={s.layer} className="border-t">
                    <td className="px-3 py-2">{layerLabels[s.layer]}</td>
                    <td className="px-3 py-2">{s.status}</td>
                    <td className="px-3 py-2 text-xs">
                      Confirmed {s.requiredConfirmed}/{s.requiredTotal} • Needs conf {s.needsConfirmationCount} • Assigned {s.assignedCount}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-2">
                        <button className="rounded border px-2 py-1 text-xs" onClick={() => setCurrentStep(layerToStepMap[s.layer])}>Review missing</button>
                        <button className="rounded border px-2 py-1 text-xs" onClick={() => setCurrentStep(layerToStepMap[s.layer])}>Assign remaining</button>
                        <button className="rounded border px-2 py-1 text-xs" onClick={() => router.push('/sop')}>View SOP section</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <button
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm"
              onClick={() => {
                const payload = exportPackage();
                const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                const safeCompany = scopeProfile.companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
                a.download = `onboarding_package_${safeCompany}_${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              <Download className="h-4 w-4" /> Export onboarding package JSON
            </button>
            <button className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm" onClick={() => router.push('/collaboration')}>
              <Mail className="h-4 w-4" /> Open collaboration dashboard ({assignments.length})
            </button>
            <button className="inline-flex items-center justify-center gap-2 rounded-md bg-blue-600 px-3 py-2 text-sm text-white" onClick={() => router.push('/inbox')}>
              <FileText className="h-4 w-4" /> Activate
            </button>
          </div>
        </section>
      ) : null}

      <div className="flex justify-between">
        <button className="rounded border px-3 py-2 text-sm" disabled={currentStep === 0} onClick={() => setCurrentStep(Math.max(0, currentStep - 1))}>Back</button>
        <button className="rounded bg-slate-900 px-3 py-2 text-sm text-white" disabled={currentStep === 9} onClick={() => setCurrentStep(Math.min(9, currentStep + 1))}>Next</button>
      </div>
    </div>
  );
}
