import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const ROOT = process.cwd();
const EXTRACTED_DIR = path.join(ROOT, 'data', 'extracted');
const SCHEMA_SECTIONS_JSON = path.join(EXTRACTED_DIR, 'schema_sections.json');
const DECK_AGENTS_JSON = path.join(EXTRACTED_DIR, 'agents_from_deck.json');

const SCHEMA_GENERATED_TS = path.join(ROOT, 'src', 'lib', 'schemaCatalog.generated.ts');
const AGENT_GENERATED_TS = path.join(ROOT, 'src', 'lib', 'agentCatalog.generated.ts');
const REPORT_MD = path.join(EXTRACTED_DIR, 'extraction_report.md');

interface ExtractedSchema {
  sourcePath: string;
  sectionCount: number;
}

interface DeckAgent {
  key: string;
  name: string;
  description: string;
  confidence: 'high' | 'medium' | 'low';
  evidenceLine: string;
}

interface ExtractedDeck {
  sourcePath: string;
  agents: DeckAgent[];
}

const schemaSeed = [
  {
    domainKey: 'supplier_master',
    label: 'Supplier Master',
    fields: [
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'mandatory',
        usedByAgents: [
          'payment_status_inquiry',
          'duplicate_invoice_detection',
          'vendor_statement_reconciliation',
          'bank_account_change_request',
          'tax_form_w9_compliance',
        ],
        impactIfMissing: {
          blocked: ['Agent cannot match supplier records across invoices, payments, and communication history.'],
        },
      },
      {
        key: 'supplier_name',
        label: 'Supplier Name',
        requirement: 'mandatory',
        usedByAgents: [
          'payment_status_inquiry',
          'duplicate_invoice_detection',
          'vendor_statement_reconciliation',
        ],
        impactIfMissing: {
          blocked: ['Supplier-facing responses may resolve to the wrong legal entity.'],
        },
      },
      {
        key: 'supplier_status',
        label: 'Supplier Status',
        requirement: 'recommended',
        usedByAgents: ['bank_account_change_request', 'tax_form_w9_compliance'],
        impactIfMissing: {
          degraded: ['Compliance prioritization degrades without active/inactive supplier state.'],
        },
      },
    ],
  },
  {
    domainKey: 'supplier_contacts',
    label: 'Supplier Contacts',
    fields: [
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'mandatory',
        usedByAgents: ['payment_status_inquiry', 'bank_account_change_request'],
        impactIfMissing: {
          blocked: ['Contact routing and identity verification cannot be completed.'],
        },
      },
      {
        key: 'contact_email',
        label: 'Contact Email',
        requirement: 'mandatory',
        usedByAgents: ['payment_status_inquiry', 'bank_account_change_request', 'tax_form_w9_compliance'],
        impactIfMissing: {
          blocked: ['Agent cannot validate sender or respond to trusted supplier contact.'],
        },
      },
      {
        key: 'contact_role',
        label: 'Contact Role',
        requirement: 'recommended',
        usedByAgents: ['bank_account_change_request'],
        impactIfMissing: {
          degraded: ['Fraud control confidence degrades when requestor role is unavailable.'],
        },
      },
    ],
  },
  {
    domainKey: 'supplier_banking',
    label: 'Supplier Banking',
    fields: [
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'mandatory',
        usedByAgents: ['bank_account_change_request', 'payment_status_inquiry'],
        impactIfMissing: {
          blocked: ['Bank account controls cannot map records to the requesting supplier.'],
        },
      },
      {
        key: 'bank_account_last4',
        label: 'Bank Account Last4',
        requirement: 'mandatory',
        usedByAgents: ['bank_account_change_request'],
        impactIfMissing: {
          blocked: ['Bank-change verification is blocked without baseline account identity.'],
        },
      },
      {
        key: 'bank_country',
        label: 'Bank Country',
        requirement: 'optional',
        usedByAgents: ['bank_account_change_request'],
        impactIfMissing: {
          restricted: ['Cross-border risk screening is limited without bank geography context.'],
        },
      },
    ],
  },
  {
    domainKey: 'invoice_header',
    label: 'Invoice Header',
    fields: [
      {
        key: 'invoice_id',
        label: 'Invoice ID',
        requirement: 'mandatory',
        usedByAgents: [
          'duplicate_invoice_detection',
          'invoice_hold_reason_explainer',
          'no_po_no_pay_policy',
          'vendor_statement_reconciliation',
          'payment_status_inquiry',
          'remittance_proof_of_payment',
        ],
        impactIfMissing: {
          blocked: ['Invoice-level joins are blocked for status, remittance, and hold use cases.'],
        },
      },
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'mandatory',
        usedByAgents: ['duplicate_invoice_detection', 'payment_status_inquiry', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          blocked: ['Cross-domain matching to supplier and payment records fails.'],
        },
      },
      {
        key: 'invoice_number',
        label: 'Invoice Number',
        requirement: 'mandatory',
        usedByAgents: ['duplicate_invoice_detection', 'payment_status_inquiry'],
        impactIfMissing: {
          blocked: ['Duplicate detection and supplier status response are blocked.'],
        },
      },
      {
        key: 'invoice_amount',
        label: 'Invoice Amount',
        requirement: 'recommended',
        usedByAgents: ['duplicate_invoice_detection', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          degraded: ['Matching precision degrades for duplicate and statement reconciliation checks.'],
        },
      },
      {
        key: 'invoice_date',
        label: 'Invoice Date',
        requirement: 'recommended',
        usedByAgents: ['duplicate_invoice_detection', 'payment_status_inquiry'],
        impactIfMissing: {
          degraded: ['Time-window matching and aging analysis degrades.'],
        },
      },
      {
        key: 'po_number',
        label: 'PO Number',
        requirement: 'recommended',
        usedByAgents: ['no_po_no_pay_policy', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          degraded: ['PO-policy checks degrade without direct invoice-to-PO linking.'],
        },
      },
    ],
  },
  {
    domainKey: 'invoice_lines',
    label: 'Invoice Lines',
    fields: [
      {
        key: 'invoice_id',
        label: 'Invoice ID',
        requirement: 'mandatory',
        usedByAgents: ['duplicate_invoice_detection', 'no_po_no_pay_policy'],
        impactIfMissing: {
          blocked: ['Line-level validation cannot attach to invoice header.'],
        },
      },
      {
        key: 'line_amount',
        label: 'Line Amount',
        requirement: 'recommended',
        usedByAgents: ['duplicate_invoice_detection', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          degraded: ['Variance checks and anomaly scoring degrade at line level.'],
        },
      },
      {
        key: 'line_description',
        label: 'Line Description',
        requirement: 'optional',
        usedByAgents: ['invoice_hold_reason_explainer'],
        impactIfMissing: {
          restricted: ['Hold explanation narratives are more generic without line context.'],
        },
      },
    ],
  },
  {
    domainKey: 'invoice_exceptions',
    label: 'Invoice Exceptions',
    fields: [
      {
        key: 'invoice_id',
        label: 'Invoice ID',
        requirement: 'mandatory',
        usedByAgents: ['invoice_hold_reason_explainer'],
        impactIfMissing: {
          blocked: ['Cannot retrieve exception details for hold analysis.'],
        },
      },
      {
        key: 'hold_reason_code',
        label: 'Hold Reason Code',
        requirement: 'mandatory',
        usedByAgents: ['invoice_hold_reason_explainer'],
        impactIfMissing: {
          blocked: ['Hold reason explainer is blocked without coded hold reason.'],
        },
      },
      {
        key: 'hold_reason_text',
        label: 'Hold Reason Text',
        requirement: 'recommended',
        usedByAgents: ['invoice_hold_reason_explainer'],
        impactIfMissing: {
          degraded: ['Human-readable hold explanation quality degrades.'],
        },
      },
    ],
  },
  {
    domainKey: 'purchase_orders',
    label: 'Purchase Orders',
    fields: [
      {
        key: 'po_number',
        label: 'PO Number',
        requirement: 'mandatory',
        usedByAgents: ['no_po_no_pay_policy', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          blocked: ['No PO No Pay policy checks are blocked without PO references.'],
        },
      },
      {
        key: 'po_status',
        label: 'PO Status',
        requirement: 'recommended',
        usedByAgents: ['no_po_no_pay_policy'],
        impactIfMissing: {
          degraded: ['Policy outcomes degrade for closed/open PO distinction.'],
        },
      },
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'recommended',
        usedByAgents: ['no_po_no_pay_policy'],
        impactIfMissing: {
          degraded: ['PO matching confidence declines when supplier linkage is absent.'],
        },
      },
    ],
  },
  {
    domainKey: 'goods_receipts',
    label: 'Goods Receipts',
    fields: [
      {
        key: 'po_number',
        label: 'PO Number',
        requirement: 'mandatory',
        usedByAgents: ['no_po_no_pay_policy'],
        impactIfMissing: {
          blocked: ['Cannot verify receipt linkage for No PO No Pay.'],
        },
      },
      {
        key: 'receipt_status',
        label: 'Receipt Status',
        requirement: 'recommended',
        usedByAgents: ['no_po_no_pay_policy'],
        impactIfMissing: {
          degraded: ['Policy decisions degrade for partial/in-transit receipt states.'],
        },
      },
    ],
  },
  {
    domainKey: 'payments',
    label: 'Payments',
    fields: [
      {
        key: 'payment_id',
        label: 'Payment ID',
        requirement: 'mandatory',
        usedByAgents: ['payment_status_inquiry', 'remittance_proof_of_payment'],
        impactIfMissing: {
          blocked: ['Payment tracking and proof retrieval are blocked.'],
        },
      },
      {
        key: 'invoice_id',
        label: 'Invoice ID',
        requirement: 'mandatory',
        usedByAgents: ['payment_status_inquiry', 'vendor_statement_reconciliation', 'remittance_proof_of_payment'],
        impactIfMissing: {
          blocked: ['Cannot map payments to invoice references.'],
        },
      },
      {
        key: 'payment_date',
        label: 'Payment Date',
        requirement: 'recommended',
        usedByAgents: ['payment_status_inquiry', 'remittance_proof_of_payment'],
        impactIfMissing: {
          degraded: ['Status responses lose timing details and SLA confidence.'],
        },
      },
      {
        key: 'payment_amount',
        label: 'Payment Amount',
        requirement: 'recommended',
        usedByAgents: ['payment_status_inquiry', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          degraded: ['Amount-level reconciliation confidence degrades.'],
        },
      },
    ],
  },
  {
    domainKey: 'payment_linking',
    label: 'Payment Linking',
    fields: [
      {
        key: 'payment_id',
        label: 'Payment ID',
        requirement: 'mandatory',
        usedByAgents: ['remittance_proof_of_payment', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          blocked: ['Remittance lineage from payment to invoice cannot be established.'],
        },
      },
      {
        key: 'invoice_id',
        label: 'Invoice ID',
        requirement: 'mandatory',
        usedByAgents: ['remittance_proof_of_payment', 'vendor_statement_reconciliation'],
        impactIfMissing: {
          blocked: ['Proof-of-payment cannot attach to invoice records.'],
        },
      },
      {
        key: 'remittance_reference',
        label: 'Remittance Reference',
        requirement: 'recommended',
        usedByAgents: ['remittance_proof_of_payment'],
        impactIfMissing: {
          degraded: ['Response quality degrades without remittance IDs for suppliers.'],
        },
      },
    ],
  },
  {
    domainKey: 'credits',
    label: 'Credits',
    fields: [
      {
        key: 'credit_id',
        label: 'Credit ID',
        requirement: 'optional',
        usedByAgents: ['vendor_statement_reconciliation'],
        impactIfMissing: {
          restricted: ['Credit memo offsets are limited in reconciliation outcomes.'],
        },
      },
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'optional',
        usedByAgents: ['vendor_statement_reconciliation'],
        impactIfMissing: {
          restricted: ['Credit matching confidence is limited without supplier linkage.'],
        },
      },
    ],
  },
  {
    domainKey: 'tax_documents',
    label: 'Tax Documents',
    fields: [
      {
        key: 'supplier_id',
        label: 'Supplier ID',
        requirement: 'mandatory',
        usedByAgents: ['tax_form_w9_compliance'],
        impactIfMissing: {
          blocked: ['Tax-document compliance cannot map to supplier entity.'],
        },
      },
      {
        key: 'tax_form_type',
        label: 'Tax Form Type',
        requirement: 'mandatory',
        usedByAgents: ['tax_form_w9_compliance'],
        impactIfMissing: {
          blocked: ['Cannot determine whether W-9 equivalent document was submitted.'],
        },
      },
      {
        key: 'tax_form_status',
        label: 'Tax Form Status',
        requirement: 'mandatory',
        usedByAgents: ['tax_form_w9_compliance'],
        impactIfMissing: {
          blocked: ['Compliance status workflow is blocked without document status.'],
        },
      },
      {
        key: 'expiration_date',
        label: 'Expiration Date',
        requirement: 'recommended',
        usedByAgents: ['tax_form_w9_compliance'],
        impactIfMissing: {
          degraded: ['Proactive renewal reminders and risk prioritization degrade.'],
        },
      },
    ],
  },
];

const agentSeed = [
  {
    key: 'payment_status_inquiry',
    name: 'Payment Status Inquiry',
    description:
      'Reads supplier payment queries, checks payment state in ERP-linked data, and drafts status responses.',
    defaultInstructions:
      'Resolve payment status inquiries by matching supplier, invoice, payment, and remittance records and drafting a supplier-ready summary.',
    dependsOnDomains: ['supplier_master', 'supplier_contacts', 'invoice_header', 'payments', 'payment_linking'],
    dependsOnFields: ['supplier_id', 'contact_email', 'invoice_number', 'invoice_id', 'payment_id'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'duplicate_invoice_detection',
    name: 'Duplicate Invoice Detection',
    description:
      'Detects probable duplicate submissions using invoice number, supplier, amount, and timing heuristics.',
    defaultInstructions:
      'Compare incoming invoices against historical headers/lines and flag likely duplicates with confidence and rationale.',
    dependsOnDomains: ['supplier_master', 'invoice_header', 'invoice_lines'],
    dependsOnFields: ['supplier_id', 'invoice_number', 'invoice_id', 'invoice_amount', 'invoice_date'],
    emailCapabilities: { needsRead: true, needsSend: false },
  },
  {
    key: 'tax_form_w9_compliance',
    name: 'Tax Form (W-9) Compliance',
    description:
      'Tracks tax document completeness and identifies suppliers missing required W-9 data.',
    defaultInstructions:
      'Monitor tax-document status per supplier and generate follow-up tasks for missing or expiring forms.',
    dependsOnDomains: ['supplier_master', 'supplier_contacts', 'tax_documents'],
    dependsOnFields: ['supplier_id', 'contact_email', 'tax_form_type', 'tax_form_status'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'vendor_statement_reconciliation',
    name: 'Vendor Statement Reconciliation',
    description:
      'Reconciles statements against open invoices, credits, and linked payments to detect mismatches.',
    defaultInstructions:
      'Reconcile vendor statement items against invoices, credits, and linked payments; produce exception list and proposed actions.',
    dependsOnDomains: ['supplier_master', 'invoice_header', 'payments', 'payment_linking', 'credits', 'purchase_orders'],
    dependsOnFields: ['supplier_id', 'invoice_id', 'payment_id', 'credit_id', 'po_number'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'bank_account_change_request',
    name: 'Bank Account Change Request',
    description:
      'Processes bank account change requests with supplier/contact verification and control checks.',
    defaultInstructions:
      'Validate sender identity, compare existing banking details, and route high-risk bank-change requests for confirmation.',
    dependsOnDomains: ['supplier_master', 'supplier_contacts', 'supplier_banking'],
    dependsOnFields: ['supplier_id', 'contact_email', 'bank_account_last4'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'no_po_no_pay_policy',
    name: 'No PO No Pay Policy',
    description:
      'Checks invoice compliance against PO and receipt policy requirements before processing.',
    defaultInstructions:
      'Evaluate invoices against PO and goods receipt policy; explain whether the invoice is compliant or blocked.',
    dependsOnDomains: ['invoice_header', 'invoice_lines', 'purchase_orders', 'goods_receipts'],
    dependsOnFields: ['invoice_id', 'po_number', 'receipt_status'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'invoice_hold_reason_explainer',
    name: 'Invoice Hold Reason Explainer',
    description:
      'Explains hold reasons using invoice exception records and supporting context from lines.',
    defaultInstructions:
      'Use invoice exception records to explain hold causes and recommend next steps for AP and suppliers.',
    dependsOnDomains: ['invoice_header', 'invoice_exceptions', 'invoice_lines'],
    dependsOnFields: ['invoice_id', 'hold_reason_code', 'hold_reason_text'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
  {
    key: 'remittance_proof_of_payment',
    name: 'Remittance & Proof-of-Payment Assistant',
    description:
      'Provides remittance and payment proof details for supplier follow-up requests.',
    defaultInstructions:
      'Retrieve remittance references and payment-to-invoice links and draft proof-of-payment responses.',
    dependsOnDomains: ['invoice_header', 'payments', 'payment_linking'],
    dependsOnFields: ['invoice_id', 'payment_id', 'remittance_reference'],
    emailCapabilities: { needsRead: true, needsSend: true },
  },
] as const;

const readJsonOrThrow = async <T>(filePath: string): Promise<T> => {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw) as T;
};

async function main() {
  const schemaData = await readJsonOrThrow<ExtractedSchema>(SCHEMA_SECTIONS_JSON);
  const deckData = await readJsonOrThrow<ExtractedDeck>(DECK_AGENTS_JSON);

  const deckAgentLookup = new Map(deckData.agents.map((agent) => [agent.key, agent]));

  const generatedAgents = agentSeed.map((agent) => {
    const extracted = deckAgentLookup.get(agent.key);
    return {
      ...agent,
      description: extracted?.description && extracted.description.length > 10 ? extracted.description : agent.description,
      sourceRef: {
        pdf: 'deck',
        note: extracted?.evidenceLine || 'Mapped via canonical agent list and manual review seed.',
      },
    };
  });

  const generatedSchema = schemaSeed.map((domain) => ({
    ...domain,
    fields: domain.fields.map((field) => ({
      ...field,
      description: `Field used in ${domain.label}.`,
      sourceRef: {
        pdf: 'schema',
        note: 'Parsed from schema PDF text with manual normalization.',
      },
    })),
  }));

  const schemaFile = `// Auto-generated by scripts/buildCatalogs.ts.\n// Do not edit directly; update seeds or extraction scripts.\n\nimport type { SchemaDomain } from '@/lib/catalogTypes';\n\nexport const generatedSchemaCatalog: SchemaDomain[] = ${JSON.stringify(generatedSchema, null, 2)};\n`;

  const agentFile = `// Auto-generated by scripts/buildCatalogs.ts.\n// Do not edit directly; update seeds or extraction scripts.\n\nimport type { AgentDefinition } from '@/lib/catalogTypes';\n\nexport const generatedAgentCatalog: AgentDefinition[] = ${JSON.stringify(generatedAgents, null, 2)};\n`;

  await fs.writeFile(SCHEMA_GENERATED_TS, schemaFile, 'utf8');
  await fs.writeFile(AGENT_GENERATED_TS, agentFile, 'utf8');

  const lowConfidence = deckData.agents.filter((agent) => agent.confidence === 'low');
  const report = `# Extraction Report\n\nGenerated: ${new Date().toISOString()}\n\n## Inputs\n- Schema PDF: ${schemaData.sourcePath}\n- Deck PDF: ${deckData.sourcePath}\n\n## What Was Extracted\n- Schema sections detected: ${schemaData.sectionCount}\n- Deck agents detected: ${deckData.agents.length}\n- Canonical agents mapped into catalog: ${generatedAgents.length}\n- Schema domains mapped into catalog: ${generatedSchema.length}\n\n## Confidence Notes\n- High-confidence deck matches: ${deckData.agents.filter((a) => a.confidence === 'high').length}\n- Medium-confidence deck matches: ${deckData.agents.filter((a) => a.confidence === 'medium').length}\n- Low-confidence deck matches: ${lowConfidence.length}\n\n## Manual Review Checklist\n1. Validate each field requirement level (mandatory/recommended/optional) against the schema PDF table.\n2. Confirm every field's \`usedByAgents\` list matches the schema \"Used for Agent(s)\" column.\n3. Review \`impactIfMissing\` wording and severity bucket (blocked/degraded/restricted).\n4. For low-confidence deck agents, verify name/description from slide headings and adjust \`sourceRef\`.\n5. If a schema field appears with variant names across exports, normalize to one key convention (snake_case).\n\n## TODO: Manual Mapping Required\n${lowConfidence.length === 0 ? '- None detected from deck heuristics.' : lowConfidence.map((a) => `- ${a.name}: ${a.evidenceLine}`).join('\n')}\n\n## Key Normalization Convention\n- Domain keys: lowercase snake_case (e.g., \`invoice_header\`)\n- Field keys: lowercase snake_case (e.g., \`payment_id\`)\n- Agent keys: lowercase snake_case (e.g., \`payment_status_inquiry\`)\n`;

  await fs.writeFile(REPORT_MD, report, 'utf8');

  console.log(`Wrote ${SCHEMA_GENERATED_TS}`);
  console.log(`Wrote ${AGENT_GENERATED_TS}`);
  console.log(`Wrote ${REPORT_MD}`);
}

main().catch((error) => {
  console.error('[buildCatalogs] Failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
