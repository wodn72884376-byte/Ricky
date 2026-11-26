import json
import os
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    data = json.load(f)

# Let's inspect how to group products for each brand
grouped_catalog = {}

for brand, items in data.items():
    grouped_catalog[brand] = {}
    for it in items:
        d = it['dir']
        imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
        txts = [f for f in it.get('files', []) if f.endswith('.txt')]
        
        parts = d.split('/')
        if len(parts) == 1:
            continue # root brand dir
            
        # Determine product key
        # Case 1: Arc'teryx -> e.g. "아크테릭스/남성/Beta AR Jacket Men's" (imgs in same folder)
        # Case 2: Polo -> e.g. "폴로/남성/Cable-Knit Cotton Polo Sweater/Andover Cream"
        # Case 3: Canada Goose -> e.g. "캐나다구스/남성/Langford Parka/Disk Classic/Limestone"
        # Case 4: Nobis -> e.g. "노비스/남성/Milo Men's Performance Short Parka/Poseidon"
        # Case 5: Lululemon -> e.g. "룰루레몬/Extra Large Claw Hair Clip/Sweet SorbetPink Pearl"
        # Case 6: Coach -> e.g. "코치/Station Carryall Bag/crinkle leather,Gold,Black"
        # Case 7: Tumi -> e.g. "투미/Dynamic Backpack/Black"

        print(f"[{brand}] dir={d}, parts={parts}, imgs={len(imgs)}, txts={txts}")

