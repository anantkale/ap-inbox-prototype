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

interface Section {
  heading: string;
  content: string;
}

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'data', 'extracted');
const RAW_TXT = path.join(OUT_DIR, 'schema_raw.txt');
const SECTIONS_JSON = path.join(OUT_DIR, 'schema_sections.json');

const CANDIDATES = [
  process.env.SCHEMA_PDF_PATH,
  '/mnt/data/Inbox AppZen Data Schema - AppZen Data Schema.pdf',
  '/Users/akale/Downloads/Inbox AppZen Data Schema - AppZen Data Schema.pdf',
].filter(Boolean) as string[];

const normalize = (input: string): string =>
  input
    .replace(/\r\n/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

const headingRegex = /^(\d+(\.\d+)*\s+)?[A-Z][A-Za-z0-9/&()\-,: ]{2,90}$/;

const isLikelyHeading = (line: string): boolean => {
  const trimmed = line.trim();
  if (trimmed.length < 4 || trimmed.length > 90) return false;
  if (!headingRegex.test(trimmed)) return false;
  const words = trimmed.split(' ');
  if (words.length > 12) return false;
  return /[A-Z]/.test(trimmed[0] ?? '');
};

const splitSections = (text: string): Section[] => {
  const lines = text.split('\n').map((line) => line.trim());
  const sections: Section[] = [];
  let current: Section = { heading: 'Document', content: '' };

  for (const line of lines) {
    if (!line) {
      current.content += '\n';
      continue;
    }

    if (isLikelyHeading(line)) {
      if (current.content.trim().length > 0 || current.heading !== 'Document') {
        sections.push({ ...current, content: current.content.trim() });
      }
      current = { heading: line, content: '' };
      continue;
    }

    current.content += `${line}\n`;
  }

  if (current.content.trim().length > 0 || current.heading !== 'Document') {
    sections.push({ ...current, content: current.content.trim() });
  }

  return sections;
};

const resolvePdfPath = async (): Promise<string> => {
  for (const candidate of CANDIDATES) {
    try {
      await fs.access(candidate);
      return candidate;
    } catch {
      continue;
    }
  }
  throw new Error(`Schema PDF not found. Checked: ${CANDIDATES.join(', ')}`);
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

  const sections = splitSections(text);
  const payload = {
    sourcePath: pdfPath,
    extractedAt: new Date().toISOString(),
    pageCount: parsedInfo.total ?? parsedText.total ?? null,
    sectionCount: sections.length,
    sections,
  };

  await fs.writeFile(SECTIONS_JSON, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${RAW_TXT}`);
  console.log(`Wrote ${SECTIONS_JSON}`);
}

main().catch((error) => {
  console.error('[extractSchemaText] Failed:', error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
