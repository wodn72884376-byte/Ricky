import json
import os

with open("full_catalog.json", "r", encoding="utf-8") as f:
    catalog_raw = json.load(f)

for brand, items in catalog_raw.items():
    print(f"\n=== BRAND: {brand} ===")
    for it in items:
        d = it['dir']
        txts = [f for f in it.get('files', []) if f.endswith('.txt')]
        if txts:
            print(f"  [{d}] -> {txts}")
