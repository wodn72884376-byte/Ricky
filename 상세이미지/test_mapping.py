import json
import re

with open("parent_catalog_products.json", "r", encoding="utf-8") as f:
    parent_products = json.load(f)

with open("js/products-data.js", "r", encoding="utf-8") as f:
    js_text = f.read()

# Extract RICKY_PRODUCTS from js/products-data.js
m = re.search(r'const RICKY_PRODUCTS = (\[.*?\]);?\s*$', js_text, re.DOTALL)
if not m:
    print("Could not find RICKY_PRODUCTS in js/products-data.js")
    exit(1)

ricky_products = json.loads(m.group(1))
print(f"RICKY_PRODUCTS count: {len(ricky_products)}")
print(f"parent_products count: {len(parent_products)}")

# Create lookup maps for parent_products
by_slug = {p['slug']: p for p in parent_products}
by_name_lower = {p['name'].lower(): p for p in parent_products}
by_brand_and_name = {(p['brand'].lower(), p['name'].lower()): p for p in parent_products}

matches = 0
unmatched = []

for rp in ricky_products:
    orig = rp.get("original_name", "")
    name = rp.get("name", "")
    brand = rp.get("brand", "")
    
    # Try matching
    match = None
    
    # 1. exact match on original_name
    for pp in parent_products:
        if orig and pp['name'].lower() == orig.lower():
            match = pp
            break
        if orig and (pp['name'].lower() in orig.lower() or orig.lower() in pp['name'].lower()):
            if pp['brandSlug'] in ['arcteryx', 'coach', 'polo', 'canada-goose', 'nobis', 'lululemon', 'tumi']:
                match = pp
                break
                
    if not match:
        # Match by words
        clean_orig = re.sub(r"['\’\s-]", "", orig.lower())
        for pp in parent_products:
            clean_pp = re.sub(r"['\’\s-]", "", pp['name'].lower())
            if clean_orig and (clean_orig in clean_pp or clean_pp in clean_orig):
                match = pp
                break

    if match:
        matches += 1
    else:
        unmatched.append((brand, name, orig))

print(f"Matched: {matches} / {len(ricky_products)}")
print("Unmatched samples:", unmatched[:10])

with open("mapping_stats.txt", "w", encoding="utf-8") as out:
    out.write(f"Matched: {matches} / {len(ricky_products)}\n")
    out.write(f"Unmatched: {len(unmatched)}\n")
    for u in unmatched:
        out.write(f"{u}\n")
