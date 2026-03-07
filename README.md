# AppZen Product Inbox - AP Service Centre Prototype

A Next.js + TypeScript prototype that demonstrates a multi-step onboarding flow for AP Inbox agents, including:
- Company and inbox setup
- Live/Test email connection modes
- Agent enablement with readiness evaluation
- CSV schema coverage + agent eligibility matrix
- Review, activation, config export, and local persistence

## Tech Stack
- Next.js (App Router) + TypeScript
- Tailwind CSS
- shadcn-style UI components (Radix primitives)
- react-hook-form + zod validation
- Zustand with localStorage persistence
- PapaParse for client-side CSV parsing

## Run Locally
1. Install dependencies:
```bash
npm install
```

2. Start dev server:
```bash
npm run dev
```

3. Open:
- `http://localhost:3000`

## Key Routes
- `/onboarding`
  - 6-step onboarding wizard with stepper and persistence.
  - Includes **Demo Seed** button for realistic sample data.
- `/inbox`
  - Placeholder AP Inbox status page with summary cards, tabs, search, and simulated tasks.
- `/settings`
  - Placeholder settings page for future admin controls.

## How Test Mode Works
In **Step 3 (Connection Mode)** for each inbox:
- Choose `Test mode`.
- App generates forwarding address in format:
  - `<companySlug>+<inboxHash>@forward.appzen.example`
- Mark forwarding as enabled.
- Use **Send test email (simulated)** to create a mock inbox task.

## Demo Seed
Click **Demo Seed** on `/onboarding` to prefill:
- Company profile
- Inboxes and connection configuration
- Uploaded domain coverage
- Initial simulated tasks

## Data Coverage + Readiness Rules
- Readiness uses schema-level dependencies across AP domains.
- If **any mandatory field is missing** for an agent: `Blocked`.
- Else if **recommended fields are missing**: `Degraded`.
- Else: `Ready`.
- Optional fields with `impactIfMissing.restricted` are surfaced as **Restricted/Limited** notes.
- Agent eligibility colors in the matrix:
  - **Green** = Ready
  - **Yellow** = Degraded
  - **Red** = Blocked
- Missing optional fields do not change color and appear under **Nice-to-have / optional** in details.

## Importing Schema From Excel
The schema source of truth can be imported from:
- `/mnt/data/Inbox AppZen Data Schema.xlsx`
- fallback: `/Users/akale/Downloads/Inbox AppZen Data Schema.xlsx`

Run:
```bash
npm run schema:import
```

This generates:
- `data/schema_from_excel.json`

The app loads this artifact through:
- `src/lib/schemaCatalog.ts`

If the Excel import is unavailable, the app falls back to generated catalogs already in the repo.

## CSV Templates and Data Demo
On Onboarding **Step 5 (Data)**:
- **Download Templates**
  - Builds CSV templates from `schemaCatalog`.
  - Default headers include **Mandatory + Recommended** fields.
  - Optional fields can be included with the toggle.
- **Data Demo**
  - Generates deterministic, related demo data client-side.
  - Downloads a ZIP (`appzen_data_demo.zip`) with:
    - `supplier.csv`
    - `supplier_contacts.csv`
    - `supplier_banking.csv`
    - `invoice_header.csv`
    - `invoice_lines.csv`
    - `invoice_exceptions.csv`
    - `payments.csv`
    - `credits.csv`
  - Uses referentially-linked IDs and realistic dates/amounts.
  - If ZIP creation fails, falls back to individual CSV downloads.
- **Regenerate**
  - Bumps demo version seed; output remains deterministic per version.

### Relationship Rules in Data Demo
- `supplier_id` links Supplier → Contacts, Banking, Invoice Header, Payments, Credits.
- `invoice_id` links Invoice Header → Invoice Lines, Invoice Exceptions, Payments, Credits.
- `invoice_amount` in header equals sum of line amounts for each invoice.
- `invoice_exceptions` include:
  - `invoice_id` (required)
  - `supplier_id` (aligned with invoice supplier)
  - `invoice_line_id` and `line_number` for line-level linkage.
- Payments are validated to ensure amount does not exceed invoice total.
- Credits reference valid suppliers and valid invoices when `invoice_id` is present.

### Runtime Validation Before Download
Data Demo validates:
- minimum record counts per domain
- all required foreign-key relationships
- invoice header/line amount consistency
- payment supplier/invoice consistency
- invoice exception line-level references
- credit supplier/invoice references

If validation fails, a user-friendly toast is shown and details are logged to console.

## Updating Schema/Agents From PDFs
Use the extraction pipeline whenever source PDFs change:

```bash
npm run extract:schema
npm run extract:deck
npm run build:catalogs
```

Generated/updated outputs:
- `data/extracted/schema_raw.txt`
- `data/extracted/schema_sections.json`
- `data/extracted/deck_raw.txt`
- `data/extracted/agents_from_deck.json`
- `data/extracted/extraction_report.md`
- `src/lib/schemaCatalog.generated.ts`
- `src/lib/agentCatalog.generated.ts`

Stable runtime catalogs used by the app:
- `src/lib/schemaCatalog.ts` (imports generated + allows manual overrides)
- `src/lib/agentCatalog.ts` (imports generated + allows manual overrides)

If PDFs are not located at default paths, set:
- `SCHEMA_PDF_PATH=/absolute/path/to/schema.pdf`
- `DECK_PDF_PATH=/absolute/path/to/deck.pdf`

## Notes
- No real APIs are called; all connection checks and inbound messages are simulated.
- Onboarding state persists in browser localStorage.
# ap-inbox-prototype
# ap-inbox-prototype
# ap-inbox-prototype
