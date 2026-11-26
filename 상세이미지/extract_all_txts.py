import json
import os

with open("full_catalog.json", "r", encoding="utf-8") as f:
    cat = json.load(f)

extracted_details = {}

for brand, items in cat.items():
    for it in items:
        d = it['dir']
        txts = [f for f in it.get('files', []) if f.lower().endswith('.txt')]
        for tf in txts:
            full_path = os.path.join("assets/brands", d, tf)
            if os.path.exists(full_path):
                try:
                    with open(full_path, "r", encoding="utf-8", errors="ignore") as fobj:
                        txt_content = fobj.read().strip()
                    extracted_details[f"{d}/{tf}"] = txt_content
                except Exception as e:
                    pass

print(f"Extracted {len(extracted_details)} detail/note text files.")

with open("extracted_details.json", "w", encoding="utf-8") as out:
    json.dump(extracted_details, out, ensure_ascii=False, indent=2)

print("Saved to extracted_details.json")
