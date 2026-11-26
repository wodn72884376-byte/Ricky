import os

found_files = []
for root, dirs, files in os.walk("../src"):
    for f in files:
        if f.endswith(('.tsx', '.ts')):
            p = os.path.join(root, f)
            with open(p, 'r', encoding='utf-8', errors='ignore') as fp:
                txt = fp.read()
                if "제품 상세" in txt:
                    found_files.append((p, txt[:500]))

with open("pdp_component_found.txt", "w", encoding="utf-8") as out:
    for p, snippet in found_files:
        out.write(f"FILE: {p}\n")
        # Find where 제품 상세 is
        with open(p, 'r', encoding='utf-8', errors='ignore') as fp:
            txt = fp.read()
        idx = txt.find("제품 상세")
        out.write(txt[max(0, idx-200):idx+800] + "\n\n")

print("Found files:", len(found_files))
