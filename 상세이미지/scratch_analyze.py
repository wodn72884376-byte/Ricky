import json
import os
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    data = json.load(f)

print("Brands in full_catalog:", list(data.keys()))

for brand, items in data.items():
    print(f"\n==================== {brand} (Total items in json: {len(items)}) ====================")
    # Collect directories
    dirs = [item['dir'] for item in items if item['img_count'] > 0 or any(f.endswith('.txt') for f in item.get('files', []))]
    for d in dirs:
        item = next(it for it in items if it['dir'] == d)
        valid_imgs = [f for f in item.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
        txts = [f for f in item.get('files', []) if f.endswith('.txt')]
        print(f"  {d} -> {len(valid_imgs)} imgs, txts: {txts}")
