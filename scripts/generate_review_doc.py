import os
import re
import zipfile
from datetime import datetime
from xml.sax.saxutils import escape

ROOT = '/Users/akale/Projects/my-codex-webapp'
CATALOG = os.path.join(ROOT, 'src/lib/questionCatalog.ts')
OUT = os.path.join(ROOT, 'docs/review/AP_Onboarding_Questionnaire_Review.docx')

STEP_FIELDS = {
    1: [
        ('companyName', 'Company Name', 'text'),
        ('rolloutTrack', 'Rollout Track', 'singleSelect: Simple/Standard/Enterprise'),
        ('erpPrimary', 'ERP/P2P System', 'singleSelect: SAP/Oracle EBS/Oracle Fusion/NetSuite/Coupa/Workday'),
        ('poUsageBand', 'PO Usage Band', 'singleSelect: none/<25/25-75/>75'),
        ('apTeamSizeBand', 'AP Team Size', 'singleSelect: 1-5/6-20/21-50/51-100/100+'),
        ('vertical', 'Industry Vertical', 'singleSelect'),
    ],
    2: [
        ('upload.accountingPolicy', 'Upload Accounting Policy', 'file'),
        ('upload.apSop', 'Upload AP SOP', 'file'),
        ('upload.procurementPolicy', 'Upload Procurement Policy', 'file'),
        ('upload.doa', 'Upload DoA CSV/XLSX', 'file'),
        ('upload.sopConfig', 'Upload SOP Config CSV', 'file'),
        ('upload.coa', 'Upload CoA CSV', 'file'),
        ('upload.costCenters', 'Upload Cost Center CSV', 'file'),
    ],
}

STEP_TO_LAYER = {
    3: 1,
    4: 3,
    5: 2,
    6: 4,
    7: 5,
    8: 7,
}

STEP_TITLES = {
    1: 'Onboarding Scope & Setup',
    2: 'Policy Inputs & Prefill',
    3: 'Intake & Classification Controls',
    4: 'Non-PO Compliance Guardrails',
    5: 'PO Matching Decision Framework',
    6: 'GL Coding & COA Policy',
    7: 'Approvals & Delegation',
    8: 'Integration & Systems Setup',
    9: 'Review, Activate & Export',
}


def parse_questions(ts: str):
    questions = []
    lines = ts.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        m = re.search(r"q\((\d+),\s*'([^']+)',\s*'([^']*)',\s*'([^']*)'", line)
        if not m:
            i += 1
            continue

        layer = int(m.group(1))
        policy_key = m.group(2)
        title = m.group(3)
        section = m.group(4)

        block = [line]
        depth = line.count('(') - line.count(')')
        j = i + 1
        while j < len(lines) and depth > 0:
            block.append(lines[j])
            depth += lines[j].count('(') - lines[j].count(')')
            j += 1
        text = '\n'.join(block)

        at = re.search(r"answerType:\s*'([^']+)'", text)
        answer_type = at.group(1) if at else 'text'

        default = ''
        dm = re.search(r"defaultValue:\s*([^,\n]+)", text)
        if dm:
            default = dm.group(1).strip()
            default = default.strip('"').strip("'")

        options = []
        for om in re.finditer(r"\{\s*label:\s*'([^']+)',\s*value:\s*'([^']+)'\s*\}", text):
            options.append(f"{om.group(1)} ({om.group(2)})")

        questions.append({
            'layer': layer,
            'policyKey': policy_key,
            'title': title,
            'section': section,
            'answerType': answer_type,
            'defaultValue': default,
            'options': options,
        })
        i = j

    return questions


def p(txt: str):
    txt = escape(txt)
    return f'<w:p><w:r><w:t xml:space="preserve">{txt}</w:t></w:r></w:p>'


def build_document_xml(questions):
    q_by_layer = {}
    for q in questions:
        q_by_layer.setdefault(q['layer'], []).append(q)

    body = []
    body.append(p('AP Onboarding Review Workbook'))
    body.append(p(f'Generated: {datetime.now().strftime("%Y-%m-%d %H:%M") }'))
    body.append(p('Purpose: Review and edit steps, questions, options, and recommended answers with implementation team.'))
    body.append(p('Use this workbook to mark Keep/Modify/Delete and provide replacement wording.'))
    body.append(p(''))

    for step in range(1, 10):
        body.append(p(f'Step {step}: {STEP_TITLES.get(step, "") }'))

        if step in STEP_FIELDS:
            for key, label, atype in STEP_FIELDS[step]:
                body.append(p(f'Question ID: {key}'))
                body.append(p(f'Question: {label}'))
                body.append(p(f'Answer Type: {atype}'))
                body.append(p('Recommended Answer: [Define with implementation team]'))
                body.append(p('Review Decision (Keep / Modify / Delete): ______________________________'))
                body.append(p('Proposed Wording / Option Changes:'))
                body.append(p('________________________________________________________________________'))
                body.append(p('Implementation Notes / Edge Cases:'))
                body.append(p('________________________________________________________________________'))
                body.append(p(''))
        elif step in STEP_TO_LAYER:
            layer = STEP_TO_LAYER[step]
            layer_questions = q_by_layer.get(layer, [])
            layer_questions.sort(key=lambda x: (x['section'], x['title']))
            current_section = None
            for q in layer_questions:
                if q['section'] != current_section:
                    current_section = q['section']
                    body.append(p(f'Section: {current_section}'))
                body.append(p(f'Question ID: {q["policyKey"]}'))
                body.append(p(f'Question: {q["title"]}'))
                body.append(p(f'Answer Type: {q["answerType"]}'))
                if q['options']:
                    body.append(p('Options:'))
                    for idx, opt in enumerate(q['options'], 1):
                        body.append(p(f'  {idx}. {opt}'))
                else:
                    body.append(p('Options: N/A'))
                body.append(p(f'Recommended Answer: {q["defaultValue"] or "[Not set]"}'))
                body.append(p('Review Decision (Keep / Modify / Delete): ______________________________'))
                body.append(p('Proposed Wording / Option Changes:'))
                body.append(p('________________________________________________________________________'))
                body.append(p('Implementation Notes / Edge Cases:'))
                body.append(p('________________________________________________________________________'))
                body.append(p(''))
        else:
            body.append(p('No direct questionnaire items (review summary/activation behavior).'))
            body.append(p('Feedback:'))
            body.append(p('________________________________________________________________________'))
            body.append(p(''))

    document = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"
 xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
 xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"
 xmlns:v="urn:schemas-microsoft-com:vml"
 xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing"
 xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
 xmlns:w10="urn:schemas-microsoft-com:office:word"
 xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
 xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"
 xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup"
 xmlns:wpi="http://schemas.microsoft.com/office/word/2010/wordprocessingInk"
 xmlns:wne="http://schemas.microsoft.com/office/word/2006/wordml"
 xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
 mc:Ignorable="w14 wp14">
  <w:body>
    {''.join(body)}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      <w:cols w:space="720"/>
      <w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>'''
    return document


def create_docx(document_xml: str, out_path: str):
    content_types = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>'''

    rels = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with zipfile.ZipFile(out_path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', content_types)
        z.writestr('_rels/.rels', rels)
        z.writestr('word/document.xml', document_xml)


if __name__ == '__main__':
    with open(CATALOG, 'r', encoding='utf-8') as f:
        ts = f.read()
    questions = parse_questions(ts)
    doc_xml = build_document_xml(questions)
    create_docx(doc_xml, OUT)
    print(f'Created: {OUT}')
    print(f'Questions included: {len(questions)}')
