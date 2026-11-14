"""Prepare the private local catalog. Source bytes and verified values stay outside Git."""
import hashlib
import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[3]
DATA = ROOT / "data-pertamina"
NS = {"s": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}


def registered_sources():
    register = (DATA / "source-register.local.md").read_text()
    paths = dict(re.findall(r"\|\s*((?:PD|HEA)-\d+)\s*\|\s*((?:raw|reference)/[^|]+?)\s*\|", register))
    hashes = dict(re.findall(r"\|\s*((?:PD|HEA)-\d+)(?:[^|]*)\|\s*`([a-f0-9]{64})`", register))
    sources = {}
    for ident in ["PD-001", "PD-002", "PD-003", "HEA-001", "HEA-002"]:
        path = DATA / paths[ident]
        if hashlib.sha256(path.read_bytes()).hexdigest() != hashes[ident]:
            raise ValueError(f"Hash sumber {ident} tidak sesuai register.")
        sources[ident] = {"id": ident, "name": path.name, "sha256": hashes[ident], "relativePath": paths[ident]}
    return sources


def workbook_cells(path, sheet_name):
    with ZipFile(path) as archive:
        shared = []
        if "xl/sharedStrings.xml" in archive.namelist():
            shared = ["".join(t.text or "" for t in si.findall(".//s:t", NS)) for si in ET.fromstring(archive.read("xl/sharedStrings.xml"))]
        relations = {r.get("Id"): r.get("Target") for r in ET.fromstring(archive.read("xl/_rels/workbook.xml.rels"))}
        for sheet in ET.fromstring(archive.read("xl/workbook.xml")).findall("s:sheets/s:sheet", NS):
            if sheet.get("name") != sheet_name:
                continue
            target = relations[sheet.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")]
            target = target.lstrip("/") if target.startswith("/") else "xl/" + target
            cells = {}
            for cell in ET.fromstring(archive.read(target)).findall("s:sheetData/s:row/s:c", NS):
                value = cell.findtext("s:v", namespaces=NS)
                if cell.get("t") == "s" and value is not None:
                    value = shared[int(value)]
                elif cell.get("t") == "inlineStr":
                    value = "".join(t.text or "" for t in cell.findall(".//s:t", NS))
                cells[cell.get("r")] = value
            return cells
    raise ValueError("Sheet sumber tidak tersedia.")


def cost_components(sources):
    """Komponen Biaya tables transcribed locally from the registered Form A5; optional."""
    path = DATA / "verification/komponen-biaya/komponen-biaya.json"
    if not path.exists():
        return {}
    tables = {}
    for entry in json.loads(path.read_text())["sources"]:
        source = sources.get(entry["source_id"])
        if not source or entry["source_sha256"] != source["sha256"]:
            raise ValueError("Tabel Komponen Biaya tidak sesuai versi sumber.")
        tables[entry["source_id"]] = entry["komponen_biaya"]
    return tables


def a5_candidates(sources):
    evidence = json.loads((DATA / "verification/hea-package6a/verification.json").read_text())
    tables = cost_components(sources)
    results = []
    for original in evidence["sources"]:
        ident = original["source_id"]
        source = sources[ident]
        if original["source_sha256"] != source["sha256"]:
            raise ValueError("Kandidat A5 tidak sesuai versi sumber.")
        review = next(r for r in evidence["evaluation"]["reviews"] if r["candidate"]["source_document_id"] == original["extraction_run"]["document_id"])
        payload = review["candidate"]["payload"]
        vendor = payload["detected_vendor_name"]
        if ident == "HEA-002":
            # The PDF text has joined words; use its already verified identity.
            vendor = review["candidate"]["vendor_name"].replace("PT ", "PT. ", 1)
        fields = [{"field": key, "location": f"Halaman {payload[key]['source']['page']}", "quote": payload[key]["source"]["raw_text"]} for key in original["values"]]
        fields.append({"field": "vendor_name", "location": "Halaman 1", "quote": vendor})
        # With a table PRISM compares the printed totals itself and keeps a gap up to Rp5 silent.
        warnings = ["Subtotal pada dokumen berbeda dari penjumlahan komponennya. Periksa nilai sumber sebelum menyimpan."] if original["notes"] and ident not in tables else []
        values = {**original["values"], **({"komponen_biaya": tables[ident]} if ident in tables else {})}
        results.append({"sourceId": ident, "candidate": {"sha256": source["sha256"], "vendorName": vendor, "values": values, "sources": fields, "warnings": warnings}})
    return results, evidence["preferences"]


def volume_of(value):
    """Volume is a plain quantity; anything else (formula text, labels) is left out."""
    return {"volume": value} if value and re.fullmatch(r"\d+(?:\.\d+)?", value) else {}


def amounts_of(cells, line, category):
    """Jumlah Harga as the reference computed it (P/Q = OE, X/Y = offer, Material/Jasa)."""
    oe_col, offer_col = ("P", "X") if category == "MATERIAL" else ("Q", "Y")
    out = {}
    for key, col in (("oeTotal", oe_col), ("offerTotal", offer_col)):
        value = cells.get(f"{col}{line}")
        if value and re.fullmatch(r"\d+(?:\.\d+)?", value):
            out[key] = value
    return out


def amount(value):
    return value if value and re.fullmatch(r"\d+(?:\.\d+)?", value) else "0"


def price_summary(source):
    """Bab subtotals and totals read from the reference rows, so reports only display them."""
    cells = workbook_cells(DATA / source["relativePath"], "Rekap File Harga Timpang")
    sections, bab, totals, combined = {}, None, None, None
    for line in range(10, 260):
        a = (cells.get(f"A{line}") or "").strip()
        b = (cells.get(f"B{line}") or "").strip()
        if re.fullmatch(r"[IVX]+", a):
            bab = a
        columns = lambda: {"oe": {"MATERIAL": amount(cells.get(f"P{line}")), "SERVICE": amount(cells.get(f"Q{line}"))}, "offer": {"MATERIAL": amount(cells.get(f"X{line}")), "SERVICE": amount(cells.get(f"Y{line}"))}}
        if b == "SUBTOTAL" and bab:
            sections[bab] = columns()
        elif b.startswith("TOTAL SUB JUMLAH I"):
            totals = columns()
        elif b == "TOTAL SUB JUMLAH":
            combined = {"oe": amount(cells.get(f"Q{line}")), "offer": amount(cells.get(f"Y{line}"))}
    if not sections or not totals or not combined:
        raise ValueError("Total Harga Timpang sumber tidak lengkap.")
    return {"sections": sections, "totals": totals, "combined": combined}


def price_results(source):
    cells = workbook_cells(DATA / source["relativePath"], "Rekap File Harga Timpang")
    rows = []
    classes = {"Harga Timpang": "TIMPANG", "Harga Tidak Timpang": "TIDAK_TIMPANG"}
    last_level = 0
    for line in range(10, 232):
        a = (cells.get(f"A{line}") or "").strip()
        b = (cells.get(f"B{line}") or "").strip()
        numbered_in_b = re.fullmatch(r"\d+(?:\.\d+)+", b)
        text_columns = "CDEFGHIJK" if (b == "-" or numbered_in_b) else "BCDEFGHIJK"
        description = " ".join((cells.get(f"{col}{line}") or "").strip() for col in text_columns).strip()
        # Numbering gives the nesting (I, 1.1, 2.1.3, 2.1.3.1); the workbook has no indentation.
        # "-" and unnumbered lines hang one level under the numbered line above. Numbers can repeat.
        if re.fullmatch(r"[IVX]+", a):
            number, level = a, 0
        elif re.fullmatch(r"\d+(?:\.\d+)+", a):
            number, level = a, a.count(".")
        elif numbered_in_b:
            number, level = b, b.count(".")
        elif b == "SUBTOTAL" or not description:
            continue
        else:
            number, level = None, last_level + 1
        if number:
            last_level = level
        placed = {**({"number": number} if number else {}), "level": level}
        classified = []
        for category, oe_col, offer_col, ratio_col, class_col in [("MATERIAL", "N", "V", "Z", "AB"), ("SERVICE", "O", "W", "AA", "AC")]:
            classification = classes.get((cells.get(f"{class_col}{line}") or "").strip())
            if not classification:
                continue
            values = [cells.get(f"{col}{line}") for col in [oe_col, offer_col, ratio_col]]
            if not description or any(v is None or not re.fullmatch(r"\d+(?:\.\d+)?", v) for v in values):
                raise ValueError("Hasil Harga Timpang sumber tidak lengkap.")
            classified.append({"description": description, "category": category, "unit": cells.get(f"M{line}") or "", **volume_of(cells.get(f"L{line}")), **amounts_of(cells, line, category), "oe": values[0], "offer": values[1], "percentageAgainstOE": values[2], "classification": classification, "source": f"Rekap File Harga Timpang · {oe_col}{line}/{offer_col}{line}/{class_col}{line}", **placed})
        if classified:
            rows.extend(classified)
        else:
            rows.append({"description": description, "group": True, **placed})
    if not any(not row.get("group") for row in rows):
        raise ValueError("Hasil Harga Timpang belum tersedia.")
    return rows


def prepare():
    sources = registered_sources()
    a5, preferences = a5_candidates(sources)
    oe = workbook_cells(DATA / sources["PD-001"]["relativePath"], "Sheet4")
    assets = [{**source, "kind": {"PD-001": "OE", "PD-002": "OFFER", "HEA-001": "FORM_A5", "HEA-002": "FORM_A5"}[ident], "path": f"/_pertamina/source/{ident}"} for ident, source in sources.items() if ident != "PD-003"]
    catalog = {"version": 1, "procurementName": oe["E4"], "functionName": oe["E3"], "preferences": preferences, "sources": assets, "a5": a5, "priceRows": price_results(sources["PD-003"]), "priceSummary": price_summary(sources["PD-003"]), "referenceHash": sources["PD-003"]["sha256"]}
    folder = DATA / "demo/pertamina-v1"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "catalog.json").write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n")
    print("Paket lokal terverifikasi: 4 sumber; dokumen asli tidak diubah.")


if __name__ == "__main__":
    prepare()
