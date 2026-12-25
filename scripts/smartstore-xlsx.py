#!/usr/bin/env python3
"""스마트스토어 일괄등록 양식에 행을 채워 넣는다 (표준 라이브러리만 쓴다).

  python3 -I scripts/smartstore-xlsx.py <양식.xlsx> <rows.json> <출력.xlsx> [숫자 열: N,O,AK]

숫자 열을 주지 않으면 스마트스토어 양식(E,L)이다. LTC 운송장(scripts/ltc-waybill.mjs)도 이 파일로 채운다.

rows.json 은 scripts/smartstore-excel.mjs 가 만든다: [{"A": ..., "B": ..., ...}, ...]
양식의 1~2행(묶음 제목·열 이름)은 그대로 두고, 3~6행 작성 가이드는 지운다
(양식 안내: "파일업로드 시 3~6행의 작성가이드는 삭제하시기 바랍니다"). 데이터는 3행부터 쓴다.
셀 서식·열 너비·목록 검증은 양식 것을 그대로 둔다.
"""
import json, re, sys, zipfile
from xml.sax.saxutils import escape

SHEET = "xl/worksheets/sheet1.xml"
NUMERIC = {"E", "L"}  # 판매가·재고수량은 숫자 칸


def col_index(col):
    n = 0
    for ch in col:
        n = n * 26 + (ord(ch) - 64)
    return n


def cell(ref, value, col, numeric):
    if value is None or value == "":
        return ""
    if col in numeric and isinstance(value, (int, float)):
        return f'<c r="{ref}"><v>{int(value) if value == int(value) else value}</v></c>'
    text = escape(str(value))
    # 앞뒤 공백·줄바꿈을 지키려면 xml:space="preserve" 가 필요하다
    return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{text}</t></is></c>'


def main(template, rows_path, out_path, numeric_cols=None):
    numeric = set(numeric_cols.split(",")) if numeric_cols else NUMERIC
    rows = json.load(open(rows_path, encoding="utf-8"))
    src = zipfile.ZipFile(template)
    xml = src.read(SHEET).decode("utf-8")

    head, rest = xml.split("<sheetData>", 1)
    body, tail = rest.split("</sheetData>", 1)
    kept = re.findall(r'<row r="[12]".*?</row>', body, flags=re.S)
    if len(kept) != 2:
        sys.exit("양식의 1~2행을 찾지 못했다 — 양식이 바뀌었는지 확인")

    out_rows = []
    for i, row in enumerate(rows):
        r = i + 3
        cols = sorted(row.keys(), key=col_index)
        cells = "".join(cell(f"{c}{r}", row[c], c, numeric) for c in cols)
        out_rows.append(f'<row r="{r}">{cells}</row>')

    last = len(rows) + 2
    head = re.sub(r'<dimension ref="[^"]*"/>', f'<dimension ref="A1:{"AN" if numeric_cols else "CO"}{max(last, 2)}"/>', head)
    new_xml = head + "<sheetData>" + "".join(kept) + "".join(out_rows) + "</sheetData>" + tail

    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as dst:
        for item in src.infolist():
            data = new_xml.encode("utf-8") if item.filename == SHEET else src.read(item.filename)
            dst.writestr(item, data)


if __name__ == "__main__":
    if len(sys.argv) not in (4, 5):
        sys.exit(__doc__)
    main(*sys.argv[1:])
