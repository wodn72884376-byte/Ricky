import json
import re

# 1. Load parent products
with open("parent_catalog_products.json", "r", encoding="utf-8") as f:
    parent_prods = json.load(f)

# 2. Load extracted texts
with open("extracted_details.json", "r", encoding="utf-8") as f:
    extracted_txts = json.load(f)

# 3. Load current ricky products
with open("js/products-data.js", "r", encoding="utf-8") as f:
    js_text = f.read()

idx = js_text.find("const RICKY_PRODUCTS = [")
json_part = js_text[idx + len("const RICKY_PRODUCTS = "):].strip()
if json_part.endswith(";"):
    json_part = json_part[:-1].strip()
ricky_prods = json.loads(json_part)

print(f"Loaded {len(parent_prods)} parent prods, {len(extracted_txts)} txts, {len(ricky_prods)} ricky prods.")

# Build lookup by slug and normalized name
def norm_key(s):
    if not s: return ""
    s = s.lower()
    s = re.sub(r"men['\’]?s|women['\’]?s|kids|\(outlet\)|\(아울렛\)", "", s)
    s = re.sub(r"[^a-z0-9]", "", s)
    return s

parent_by_norm = {}
for p in parent_prods:
    slug = p.get('slug', '')
    name = p.get('name', '')
    brand = p.get('brandSlug', '')
    nk = norm_key(name)
    parent_by_norm[(brand, nk)] = p
    if nk not in parent_by_norm:
        parent_by_norm[nk] = p
    parent_by_norm[slug] = p

brand_slug_map = {
    "아크테릭스": "arcteryx",
    "폴로": "polo",
    "캐나다구스": "canada-goose",
    "노비스": "nobis",
    "룰루레몬": "lululemon",
    "코치": "coach",
    "투미": "tumi"
}

# Check mapping for each product
matched_parent = 0
matched_txt = 0

for p in ricky_prods:
    brand = p.get("brand")
    bslug = brand_slug_map.get(brand, "")
    orig = p.get("original_name", "")
    nk = norm_key(orig)
    
    pp = parent_by_norm.get((bslug, nk)) or parent_by_norm.get(nk)
    if not pp:
        # loose search
        for (k_bs, k_nk), candidate in parent_by_norm.items():
            if k_bs == bslug and len(nk) > 3 and (nk in k_nk or k_nk in nk):
                pp = candidate
                break
                
    txt = None
    for tk, tv in extracted_txts.items():
        if orig and norm_key(orig) in norm_key(tk):
            txt = tv
            break
            
    if pp: matched_parent += 1
    if txt: matched_txt += 1

print(f"Matched Parent Catalog: {matched_parent} / {len(ricky_prods)}")
print(f"Matched Extracted Txt: {matched_txt} / {len(ricky_prods)}")

with open("test_match_summary.txt", "w", encoding="utf-8") as out:
    out.write(f"Matched Parent: {matched_parent}\nMatched Txt: {matched_txt}\n")
