import os
import re
import zipfile
from datetime import datetime
from xml.sax.saxutils import escape

ROOT = "/Users/akale/Projects/my-codex-webapp"
CATALOG = os.path.join(ROOT, "src/lib/questionCatalog.ts")
OUT = os.path.join(ROOT, "docs/review/AP_Onboarding_Questions_Short_Review.docx")

STEP_FIELDS = {
    1: [
        "Company name",
        "Rollout track",
        "ERP/P2P system",
        "PO usage profile",
        "AP team size",
        "Industry vertical",
    ],
    2: [
        "Accounting policy document upload",
        "AP SOP document upload",
        "Procurement policy document upload",
        "DoA / approval matrix upload",
        "SOP config CSV upload",
        "Chart of accounts (CoA) upload",
        "Cost center upload",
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
    1: "Get Started",
    2: "Policy Inputs and Prefill",
    3: "Intake and Capture Policy",
    4: "Non-PO Policy",
    5: "PO and Matching Policy",
    6: "GL Coding Policy",
    7: "Approvals and Delegation",
    8: "Integrations and Systems Setup",
    9: "Review and Activation",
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
        title = m.group(3)
        section = m.group(4)

        block = [line]
        depth = line.count("(") - line.count(")")
        j = i + 1
        while j < len(lines) and depth > 0:
            block.append(lines[j])
            depth += lines[j].count("(") - lines[j].count(")")
            j += 1
        text = "\n".join(block)

        options = []
        for om in re.finditer(r"\{\s*label:\s*'([^']+)',\s*value:\s*'([^']+)'\s*\}", text):
            options.append(om.group(1))

        questions.append(
            {
                "layer": layer,
                "title": title,
                "section": section,
                "options": options,
            }
        )
        i = j

    return questions


def p(txt: str):
    txt = escape(txt)
    return f'<w:p><w:r><w:t xml:space="preserve">{txt}</w:t></w:r></w:p>'


def build_document_xml(questions):
    q_by_layer = {}
    for q in questions:
        q_by_layer.setdefault(q["layer"], []).append(q)

    body = []
    body.append(p("AP Onboarding Questionnaire - Short Review Pack"))
    body.append(p(f"Generated: {datetime.now().strftime('%Y-%m-%d %H:%M')}"))
    body.append(
        p(
            "Audience: AP project implementers. Review question wording and options for business clarity."
        )
    )
    body.append(p(""))

    for step in range(1, 10):
        body.append(p(f"Step {step}: {STEP_TITLES.get(step, '')}"))
        if step in STEP_FIELDS:
            for idx, item in enumerate(STEP_FIELDS[step], 1):
                body.append(p(f"{idx}. {item}"))
            body.append(p(""))
            continue

        if step in STEP_TO_LAYER:
            layer = STEP_TO_LAYER[step]
            layer_questions = sorted(
                q_by_layer.get(layer, []), key=lambda x: (x["section"], x["title"])
            )
            current_section = None
            q_num = 1
            for q in layer_questions:
                if q["section"] != current_section:
                    current_section = q["section"]
                    body.append(p(f"Section: {current_section}"))
                body.append(p(f"{q_num}. {q['title']}"))
                if q["options"]:
                    body.append(p(f"   Options: {', '.join(q['options'])}"))
                q_num += 1
            body.append(p(""))
            continue

        body.append(p("Summary and activation checks."))
        body.append(p(""))

    document = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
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
</w:document>"""
    return document


def create_docx(document_xml: str, out_path: str):
    content_types = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"""

    rels = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"""

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types)
        z.writestr("_rels/.rels", rels)
        z.writestr("word/document.xml", document_xml)


if __name__ == "__main__":
    with open(CATALOG, "r", encoding="utf-8") as f:
        ts = f.read()
    questions = parse_questions(ts)
    doc_xml = build_document_xml(questions)
    create_docx(doc_xml, OUT)
    print(f"Created: {OUT}")
    print(f"Questions included: {len(questions)}")
