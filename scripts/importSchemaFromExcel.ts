import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import xlsx from 'xlsx';

interface RawRow {
  domain: string;
  fieldName: string;
  mandatory: string;
  description: string;
  usedForAgents: string;
  impact: string;
  notes: string;
}

const OUT_PATH = path.join(process.cwd(), 'data', 'schema_from_excel.json');
const CANDIDATES = [
  process.env.SCHEMA_XLSX_PATH,
  '/mnt/data/Inbox AppZen Data Schema.xlsx',
  '/Users/akale/Downloads/Inbox AppZen Data Schema.xlsx',
].filter(Boolean) as string[];

const AGENT_KEYS = [
  'payment_status_inquiry',
  'duplicate_invoice_detection',
  'vendor_statement_reconciliation',
  'tax_form_w9_compliance',
  'bank_account_change_request',
  'no_po_no_pay_policy',
  'invoice_hold_reason_explainer',
  'remittance_proof_of_payment',
] as const;

const agentAliasMap: Array<{ key: string; aliases: string[]; numeric: string }> = [
  {
    key: 'payment_status_inquiry',
    numeric: '1',
    aliases: ['payment status', 'payment inquiry'],
  },
  {
    key: 'duplicate_invoice_detection',
    numeric: '2',
    aliases: ['duplicate gatekeeper', 'duplicate invoice'],
  },
  {
    key: 'vendor_statement_reconciliation',
    numeric: '3',
    aliases: ['statement reconciler', 'vendor statement'],
  },
  {
    key: 'tax_form_w9_compliance',
    numeric: '4',
    aliases: ['w9 router', 'w-9', 'tax form'],
  },
  {
    key: 'bank_account_change_request',
    numeric: '5',
    aliases: ['bank change guardian', 'bank account change'],
  },
  {
    key: 'no_po_no_pay_policy',
    numeric: '6',
    aliases: ['no-po enforcer', 'no po'],
  },
  {
    key: 'invoice_hold_reason_explainer',
    numeric: '7',
    aliases: ['hold explainer', 'invoice hold'],
  },
  {
    key: 'remittance_proof_of_payment',
    numeric: '8',
    aliases: ['remittance', 'proof-of-payment', 'proof of payment'],
  },
];

const normalizeKey = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/[()]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const normalizeDomainKey = (domain: string): string => {
  const key = normalizeKey(domain);
  const overrides: Record<string, string> = {
    supplier_master: 'supplier_master',
    supplier_contacts: 'supplier_contacts',
    supplier_banking: 'supplier_banking',
    invoice: 'invoice_header',
    invoice_lines: 'invoice_lines',
    invoice_exceptions: 'invoice_exceptions',
    purchase_order: 'purchase_orders',
    goods_receipt: 'goods_receipts',
    payments: 'payments',
    payment_linking: 'payment_linking',
    credits: 'credits',
    tax_documents: 'tax_documents',
    remittance: 'remittance',
    approval_workflow: 'approval_workflow',
    communication: 'communication',
    payment_terms: 'payment_terms',
    company: 'company',
    supplier_portal: 'supplier_portal',
    disputes: 'disputes',
    compliance: 'compliance',
    erp_config: 'erp_config',
  };
  return overrides[key] || key;
};

const parseRequirement = (value: string): 'mandatory' | 'recommended' | 'optional' => {
  const lower = value.toLowerCase();
  if (lower.includes('mandatory')) return 'mandatory';
  if (lower.includes('recommended')) return 'recommended';
  return 'optional';
};

const parseUsedByAgents = (value: string): string[] => {
  const lower = value.toLowerCase();
  if (!lower.trim()) return [];
  if (lower.includes('all agents') || lower.includes('1-8')) return [...AGENT_KEYS];

  const set = new Set<string>();

  for (const mapping of agentAliasMap) {
    if (mapping.aliases.some((alias) => lower.includes(alias))) {
      set.add(mapping.key);
    }

    const numericPatterns = [
      `${mapping.numeric}-`,
      `${mapping.numeric} -`,
      `${mapping.numeric};`,
      `${mapping.numeric},`,
      `${mapping.numeric})`,
      `(${mapping.numeric})`,
    ];

    if (numericPatterns.some((pattern) => lower.includes(pattern))) {
      set.add(mapping.key);
    }
  }

  return Array.from(set);
};

const resolveXlsxPath = async (): Promise<string> => {
  for (const candidate of CANDIDATES) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(`Schema XLSX not found. Checked: ${CANDIDATES.join(', ')}`);
};

async function main() {
  const sourcePath = await resolveXlsxPath();
  const workbook = xlsx.readFile(sourcePath, { cellDates: true });
  const ws = workbook.Sheets['AppZen Data Schema'] || workbook.Sheets[workbook.SheetNames[0]];

  const rows = xlsx.utils.sheet_to_json(ws, { defval: '' }) as Array<Record<string, string>>;

  const normalizedRows: RawRow[] = rows
    .map((row) => ({
      domain: String(row['Domain'] || '').trim(),
      fieldName: String(row['Field Name'] || '').trim(),
      mandatory: String(row['Mandatory?'] || '').trim(),
      description: String(row['Description'] || '').trim(),
      usedForAgents: String(row['Used for Agent(s)'] || '').trim(),
      impact: String(row['If Missing What Breaks / Degrades'] || '').trim(),
      notes: String(row['Notes'] || '').trim(),
    }))
    .filter((row) => row.domain && row.fieldName && !row.domain.startsWith('#'));

  const domainMap = new Map<
    string,
    {
      domainKey: string;
      label: string;
      fields: Array<{
        key: string;
        label: string;
        requirement: 'mandatory' | 'recommended' | 'optional';
        description?: string;
        usedByAgents: string[];
        impactIfMissing?: {
          blocked?: string[];
          degraded?: string[];
          restricted?: string[];
        };
        sourceRef: { pdf: 'schema'; note: string };
      }>;
    }
  >();

  for (const row of normalizedRows) {
    const domainKey = normalizeDomainKey(row.domain);
    const fieldKey = normalizeKey(row.fieldName);
    const requirement = parseRequirement(row.mandatory);
    const usedByAgents = parseUsedByAgents(row.usedForAgents);

    if (!domainMap.has(domainKey)) {
      domainMap.set(domainKey, {
        domainKey,
        label: row.domain,
        fields: [],
      });
    }

    const field = {
      key: fieldKey,
      label: row.fieldName,
      requirement,
      description: row.description || undefined,
      usedByAgents,
      impactIfMissing:
        row.impact.length > 0
          ? requirement === 'mandatory'
            ? { blocked: [row.impact] }
            : requirement === 'recommended'
            ? { degraded: [row.impact] }
            : { restricted: [row.impact] }
          : undefined,
      sourceRef: {
        pdf: 'schema' as const,
        note: row.notes || 'Imported from Inbox AppZen Data Schema.xlsx',
      },
    };

    const domain = domainMap.get(domainKey);
    if (!domain) continue;

    const exists = domain.fields.some((f) => f.key === field.key);
    if (!exists) {
      domain.fields.push(field);
    }
  }

  const modified = workbook.Props?.ModifiedDate;
  const payload = {
    schemaVersion: modified instanceof Date ? modified.toISOString() : undefined,
    importedAt: new Date().toISOString(),
    sourcePath,
    domains: Array.from(domainMap.values()).sort((a, b) => a.domainKey.localeCompare(b.domainKey)),
  };

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

  console.log(`Wrote ${OUT_PATH}`);
  console.log(`Domains: ${payload.domains.length}`);
  console.log(
    `Fields: ${payload.domains.reduce((acc, domain) => acc + domain.fields.length, 0)}`
  );
}

main().catch((error) => {
  console.error('[importSchemaFromExcel] Failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
