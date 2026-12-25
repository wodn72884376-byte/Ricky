#!/usr/bin/env python3
"""네이버 상품 수정용 엑셀(스마트스토어상품_*.xlsx)을 읽고 쓴다 (표준 라이브러리만 쓴다).

  python3 -I scripts/smartstore-stock-xlsx.py read  <받은파일.xlsx>
      → 표준출력에 {"head": {열: 이름}, "rows": [{"A": ..., ...}]}
  python3 -I scripts/smartstore-stock-xlsx.py write <받은파일.xlsx> <patch.json> <출력.xlsx>
      patch.json: {"<상품번호>": {"S": "...", ...}} — 적힌 상품만, 적힌 칸만 바꿔서 낸다

나머지 칸은 받은 XML 을 그대로 둔다. 필수가 아닌 칸을 비워 올리면 네이버가 그 정보를 지우기 때문이다.
1~2행(제목)은 두고 3~5행 작성 가이드는 지운다(양식 안내).
"""
import json, re, sys, zipfile
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape

SHEET = "xl/worksheets/sheet1.xml"
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
GUIDE_ROWS = 5


def load(path):
    z = zipfile.ZipFile(path)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        root = ET.fromstring(z.read("xl/sharedStrings.xml"))
        shared = ["".join(t.text or "" for t in si.iter(NS + "t")) for si in root.iter(NS + "si")]
    return z, z.read(SHEET).decode("utf-8"), shared


def rows_of(xml, shared):
    out = {}
    for row in ET.fromstring(xml.encode("utf-8")).iter(NS + "row"):
        cells = {}
        for c in row.iter(NS + "c"):
            v = c.find(NS + "v")
            if c.get("t") == "inlineStr":
                text = "".join(t.text or "" for t in c.iter(NS + "t"))
            elif v is None:
                continue
            else:
                text = shared[int(v.text)] if c.get("t") == "s" else v.text
            if text:
                cells[re.match("[A-Z]+", c.get("r"))[0]] = text
        out[int(row.get("r"))] = cells
    return out


def read(path):
    _, xml, shared = load(path)
    rows = rows_of(xml, shared)
    data = [rows[r] for r in sorted(rows) if r > GUIDE_ROWS and rows[r].get("A")]
    json.dump({"head": rows.get(2, {}), "rows": data}, sys.stdout, ensure_ascii=False)


def write(path, patch_path, out_path):
    patch = json.load(open(patch_path, encoding="utf-8"))
    z, xml, shared = load(path)
    numbers = {r: c.get("A") for r, c in rows_of(xml, shared).items()}
    head, rest = xml.split("<sheetData>", 1)
    body, tail = rest.split("</sheetData>", 1)
    out, done, n = [], set(), 2
    for m in re.finditer(r'<row r="(\d+)".*?</row>', body, flags=re.S):
        r, row = int(m[1]), m[0]
        if r <= 2:
            out.append(row)
            continue
        if r <= GUIDE_ROWS or numbers.get(r) not in patch:
            continue
        n += 1
        for col, value in patch[numbers[r]].items():
            text = escape(str(value)).replace("\n", "&#xa;")
            new = f't="inlineStr"><is><t>{text}</t></is></c>'
            row, hits = re.subn(
                rf'(<c r="{col}{r}"(?: s="\d+")?)(?: t="\w+")?(?:/>|>.*?</c>)', lambda k: f"{k[1]} {new}", row, count=1, flags=re.S
            )
            if hits != 1:
                sys.exit(f"{numbers[r]}: {col}{r} 칸을 찾지 못했다")
        row = re.sub(rf'(<row r=")\d+"', rf'\g<1>{n}"', row, count=1)
        row = re.sub(rf'(<c r="[A-Z]+){r}"', rf'\g<1>{n}"', row)
        out.append(row)
        done.add(numbers[r])
    missing = set(patch) - done
    if missing:
        sys.exit(f"받은 파일에 없는 상품번호: {sorted(missing)[:5]}")
    # 지운 5행에 걸려 있던 링크. 남겨 두면 첫 상품 칸에 붙는다
    tail = re.sub(r"<hyperlinks>.*?</hyperlinks>", "", tail, flags=re.S)
    head = re.sub(r'<dimension ref="[^"]*"/>', f'<dimension ref="A1:CP{n}"/>', head)
    tail = re.sub(r'sqref="([A-Z]+)6:', r'sqref="\g<1>3:', tail)
    new_xml = head + "<sheetData>" + "".join(out) + "</sheetData>" + tail
    ET.fromstring(new_xml.encode("utf-8"))
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in z.infolist():
            dst.writestr(item, new_xml.encode("utf-8") if item.filename == SHEET else z.read(item.filename))


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "read":
        read(sys.argv[2])
    elif len(sys.argv) == 5 and sys.argv[1] == "write":
        write(*sys.argv[2:])
    else:
        sys.exit(__doc__)
