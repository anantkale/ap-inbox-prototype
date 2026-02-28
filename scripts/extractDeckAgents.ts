import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import process from 'node:process';

const require = createRequire(import.meta.url);
const { PDFParse } = require('pdf-parse') as {
  PDFParse: new (options: { data: Buffer }) => {
    getText: () => Promise<{ text: string; total?: number }>;
    getInfo: (options?: { parsePageInfo?: boolean }) => Promise<{ total?: number }>;
    destroy: () => Promise<void>;
  };
};

interface ExtractedAgent {
  key: string;
  name: string;
  description: string;
  confidence: 'high' | 'medium' | 'low';
  evidenceLine: string;
}

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'data', 'extracted');
const RAW_TXT = path.join(OUT_DIR, 'deck_raw.txt');
const AGENTS_JSON = path.join(OUT_DIR, 'agents_from_deck.json');

const CANDIDATES = [
  process.env.DECK_PDF_PATH,
  '/mnt/data/Inbox AP Service Center First Call Deck_V2 (2).pdf',
  '/Users/akale/Downloads/Inbox AP Service Center First Call Deck_V2 (2).pdf',
].filter(Boolean) as string[];

const canonicalAgents: Array<{ key: string; name: string; aliases: string[] }> = [
  {
    key: 'payment_status_inquiry',
    name: 'Payment Status Inquiry',
    aliases: ['payment status inquiry', 'payment inquiry', 'payment status'],
  },
  {
    key: 'duplicate_invoice_detection',
    name: 'Duplicate Invoice Detection',
    aliases: ['duplicate invoice detection', 'duplicate invoice'],
  },
  {
    key: 'tax_form_w9_compliance',
    name: 'Tax Form (W-9) Compliance',
    aliases: ['w-9', 'tax form', 'tax compliance'],
  },
  {
    key: 'vendor_statement_reconciliation',
    name: 'Vendor Statement Reconciliation',
    aliases: ['vendor statement reconciliation', 'statement reconciliation'],
  },
  {
    key: 'bank_account_change_request',
    name: 'Bank Account Change Request',
    aliases: ['bank account change request', 'bank account change'],
  },
  {
    key: 'no_po_no_pay_policy',
    name: 'No PO No Pay Policy',
    aliases: ['no po no pay policy', 'no po no pay'],
  },
  {
    key: 'invoice_hold_reason_explainer',
    name: 'Invoice Hold Reason Explainer',
    aliases: ['invoice hold reason explainer', 'invoice hold reason'],
  },
  {
    key: 'remittance_proof_of_payment',
    name: 'Remittance & Proof-of-Payment Assistant',
    aliases: ['remittance', 'proof-of-payment', 'proof of payment'],
  },
];

const normalize = (input: string): string =>
  input
    .replace(/\r\n/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const resolvePdfPath = async (): Promise<string> => {
  for (const candidate of CANDIDATES) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(`Deck PDF not found. Checked: ${CANDIDATES.join(', ')}`);
};

const inferDescription = (lines: string[], index: number): string => {
  for (let i = index + 1; i < Math.min(lines.length, index + 8); i += 1) {
    const candidate = lines[i]?.trim() ?? '';
    if (candidate.length > 20 && candidate.length < 240) return candidate;
  }
  return 'Description inferred from deck text; manual review recommended.';
};

async function main() {
  await fs.mkdir(OUT_DIR, { recursive: true });

  const pdfPath = await resolvePdfPath();
  const buffer = await fs.readFile(pdfPath);
  const parser = new PDFParse({ data: buffer });
  const parsedText = await parser.getText();
  const parsedInfo = await parser.getInfo({ parsePageInfo: false });
  const text = normalize(parsedText.text || '');
  await parser.destroy();
  await fs.writeFile(RAW_TXT, `${text}\n`, 'utf8');

  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  const matchedAgents: ExtractedAgent[] = [];

  for (const [index, line] of lines.entries()) {
    const lower = line.toLowerCase();
    for (const agent of canonicalAgents) {
      const matchedAlias = agent.aliases.find((alias) => lower.includes(alias));
      if (!matchedAlias) continue;

      const exists = matchedAgents.some((item) => item.key === agent.key);
      if (exists) continue;

      matchedAgents.push({
        key: agent.key,
        name: agent.name,
        description: inferDescription(lines, index),
        confidence: matchedAlias === agent.name.toLowerCase() ? 'high' : 'medium',
        evidenceLine: line,
      });
    }
  }

  for (const agent of canonicalAgents) {
    if (matchedAgents.some((item) => item.key === agent.key)) continue;
    matchedAgents.push({
      key: agent.key,
      name: agent.name,
      description: 'TODO: Verify and refine from deck slide text.',
      confidence: 'low',
      evidenceLine: 'No direct heading match found via heuristics.',
    });
  }

  const payload = {
    sourcePath: pdfPath,
    extractedAt: new Date().toISOString(),
    pageCount: parsedInfo.total ?? parsedText.total ?? null,
    agents: matchedAgents,
  };

  await fs.writeFile(AGENTS_JSON, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${RAW_TXT}`);
  console.log(`Wrote ${AGENTS_JSON}`);
}

main().catch((error) => {
  console.error('[extractDeckAgents] Failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
