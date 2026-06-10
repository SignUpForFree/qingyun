#!/usr/bin/env python3
"""
Convert a .docx with embedded Excel objects to Markdown.

Strategy:
1. Parse document.xml to extract text + OLE object references (in order)
2. For each embedded .xlsx (via o:OLEObject r:id), read with openpyxl → markdown table
3. Replace OLE references with the actual table content
4. Output a single .md file
"""

import sys
import os
import zipfile
import re
from xml.etree import ElementTree as ET
import openpyxl
from io import BytesIO

# ── XML namespaces ──────────────────────────────────────────────────

NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "r": "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
    "v": "urn:schemas-microsoft-com:vml",
    "o": "urn:schemas-microsoft-com:office:office",
}


def ns(tag: str) -> str:
    prefix, local = tag.split(":")
    return f"{{{NS[prefix]}}}{local}"


# ── Relationship map ────────────────────────────────────────────────

def build_rels_map(docx_path: str) -> dict[str, dict]:
    """Parse word/_rels/document.xml.rels → {rId: {type, target}}."""
    with zipfile.ZipFile(docx_path) as z:
        with z.open("word/_rels/document.xml.rels") as f:
            tree = ET.parse(f)

    rels = {}
    for rel in tree.findall("{http://schemas.openxmlformats.org/package/2006/relationships}Relationship"):
        rid = rel.get("Id")
        target = rel.get("Target", "")
        rtype = rel.get("Type", "")
        if "package" in rtype:
            rels[rid] = {"type": "embedding", "target": target}
        elif "image" in rtype:
            rels[rid] = {"type": "image", "target": target}
        else:
            rels[rid] = {"type": "other", "target": target}
    return rels


# ── Excel → Markdown ────────────────────────────────────────────────

def xlsx_to_md(xlsx_bytes: bytes) -> str:
    """Read an embedded .xlsx and convert first sheet to markdown table."""
    wb = openpyxl.load_workbook(BytesIO(xlsx_bytes), data_only=True)
    if not wb.sheetnames:
        return ""

    ws = wb[wb.sheetnames[0]]
    rows = []
    for row in ws.iter_rows(values_only=True):
        cells = []
        for c in row:
            if c is None:
                cells.append("")
            else:
                cells.append(str(c).replace("\n", " ").replace("|", "｜"))
        rows.append(cells)

    if not rows:
        return ""

    # Filter out completely empty trailing rows
    while rows and all(c.strip() == "" for c in rows[-1]):
        rows.pop()

    if not rows:
        return ""

    ncols = max(len(r) for r in rows)
    for r in rows:
        while len(r) < ncols:
            r.append("")

    # Build markdown table
    lines = []
    lines.append("| " + " | ".join(rows[0]) + " |")
    lines.append("| " + " | ".join(["---"] * ncols) + " |")
    for r in rows[1:]:
        lines.append("| " + " | ".join(r) + " |")

    return "\n".join(lines)


# ── Walk document.xml ───────────────────────────────────────────────

def extract_doc(docx_path: str, rels: dict) -> list[dict]:
    """
    Walk document.xml in order, yielding segments:
    {kind: "text", content: "..."} or {kind: "embedding", rId: "rId5", target: "..."}
    """
    with zipfile.ZipFile(docx_path) as z:
        with z.open("word/document.xml") as f:
            xml_content = f.read().decode("utf-8")

    # Use regex-based parsing for robustness with mixed namespaces
    # Split into paragraphs
    para_pattern = re.compile(r'<w:p[ >](.*?)</w:p>', re.DOTALL)

    segments = []

    for para_match in para_pattern.finditer(xml_content):
        para_xml = para_match.group(0)

        # Determine heading level from style
        style_match = re.search(r'<w:pStyle[^>]*w:val="([^"]*)"', para_xml)
        style_val = style_match.group(1) if style_match else ""

        # Check for OLE objects (embedded Excel)
        ole_matches = re.findall(r'<o:OLEObject[^>]*r:id="(rId\d+)"', para_xml)

        # Extract text runs
        text_parts = []
        for t_match in re.finditer(r'<w:t[^>]*>(.*?)</w:t>', para_xml, re.DOTALL):
            text_parts.append(t_match.group(1))

        # If OLE objects found, emit them
        if ole_matches:
            # Flush any text before the embedding
            if text_parts:
                text = "".join(text_parts).strip()
                if text:
                    segments.append({"kind": "text", "content": format_text(text, style_val)})

            for rid in ole_matches:
                rel_info = rels.get(rid, {})
                if rel_info.get("type") == "embedding":
                    segments.append({"kind": "embedding", "rId": rid, "target": rel_info["target"]})
                else:
                    segments.append({"kind": "text", "content": f"[Embedded object: {rid}]"})
        else:
            # Normal text paragraph
            if text_parts:
                text = "".join(text_parts).strip()
                if text:
                    segments.append({"kind": "text", "content": format_text(text, style_val)})

    return segments


def format_text(text: str, style: str) -> str:
    """Apply heading formatting based on paragraph style."""
    if not style:
        return text

    sl = style.lower()
    if "heading1" in sl or sl == "1":
        return f"# {text}"
    elif "heading2" in sl or sl == "2":
        return f"## {text}"
    elif "heading3" in sl or sl == "3":
        return f"### {text}"
    elif "heading4" in sl or sl == "4":
        return f"#### {text}"
    elif "heading5" in sl or sl == "5":
        return f"##### {text}"
    elif "toc" in sl:
        return ""  # skip TOC entries
    return text


# ── Main ────────────────────────────────────────────────────────────

def convert(docx_path: str, output_path: str):
    print(f"Processing: {docx_path}")

    rels = build_rels_map(docx_path)
    segments = extract_doc(docx_path, rels)

    embedding_count = sum(1 for s in segments if s["kind"] == "embedding")
    text_count = sum(1 for s in segments if s["kind"] == "text")
    print(f"Found {text_count} text segments, {embedding_count} embedded tables")

    # Build embedding lookup: rId → xlsx bytes
    embedding_cache: dict[str, bytes] = {}

    with zipfile.ZipFile(docx_path) as z:
        for seg in segments:
            if seg["kind"] == "embedding":
                target = seg["target"]
                if target not in embedding_cache:
                    try:
                        embedding_cache[target] = z.read(f"word/{target}")
                    except KeyError:
                        embedding_cache[target] = None

    # Assemble markdown
    md_parts = []
    for seg in segments:
        if seg["kind"] == "text":
            md_parts.append(seg["content"])
        elif seg["kind"] == "embedding":
            target = seg["target"]
            xlsx_bytes = embedding_cache.get(target)
            if xlsx_bytes:
                table_md = xlsx_to_md(xlsx_bytes)
                if table_md:
                    md_parts.append(f"\n{table_md}\n")
                else:
                    md_parts.append(f"\n[Empty table: {os.path.basename(target)}]\n")
            else:
                md_parts.append(f"\n[Could not read: {os.path.basename(target)}]\n")

    result = "\n\n".join(md_parts)

    with open(output_path, "w", encoding="utf-8") as f:
        f.write(result)

    print(f"Done → {output_path} ({len(result)} chars)")


if __name__ == "__main__":
    docx = sys.argv[1] if len(sys.argv) > 1 else "产品设计以及需求管理/八字解读规则逻辑.docx"
    out = sys.argv[2] if len(sys.argv) > 2 else "docs/bazi-rules.md"

    if not os.path.isabs(docx):
        docx = os.path.join(os.path.dirname(__file__), "..", docx)
    if not os.path.isabs(out):
        out = os.path.join(os.path.dirname(__file__), "..", out)

    convert(docx, out)
