import json
import re

with open("parent_catalog_products.json", "r", encoding="utf-8") as f:
    parent_prods = json.load(f)

with open("extracted_details.json", "r", encoding="utf-8") as f:
    extracted_txts = json.load(f)

with open("js/products-data.js", "r", encoding="utf-8") as f:
    js_text = f.read()

idx = js_text.find("const RICKY_PRODUCTS = [")
json_part = js_text[idx + len("const RICKY_PRODUCTS = "):].strip()
if json_part.endswith(";"):
    json_part = json_part[:-1].strip()

ricky_prods = json.loads(json_part)

print(f"Loaded {len(parent_prods)} parent products, {len(extracted_txts)} extracted txts, {len(ricky_prods)} ricky products.")

def norm_name(s):
    if not s: return ""
    s = s.lower()
    s = re.sub(r"men['\’]?s|women['\’]?s|kids|\(outlet\)|\(아울렛\)", "", s)
    s = re.sub(r"[^a-z0-9]", "", s)
    return s

parent_by_norm = {}
for p in parent_prods:
    nn = norm_name(p['name'])
    parent_by_norm[(p['brandSlug'], nn)] = p
    if nn not in parent_by_norm:
        parent_by_norm[nn] = p

brand_slug_map = {
    "아크테릭스": "arcteryx",
    "폴로": "polo",
    "캐나다구스": "canada-goose",
    "노비스": "nobis",
    "룰루레몬": "lululemon",
    "코치": "coach",
    "투미": "tumi"
}

enriched_count = 0
results = []
for rp in ricky_prods:
    b_slug = brand_slug_map.get(rp.get("brand"), "")
    orig = rp.get("original_name", "")
    nn = norm_name(orig)
    
    parent_match = parent_by_norm.get((b_slug, nn)) or parent_by_norm.get(nn)
    
    if not parent_match:
        for (bs, key_nn), pp in parent_by_norm.items():
            if isinstance(bs, str) and bs == b_slug:
                if len(nn) > 4 and (nn in key_nn or key_nn in nn):
                    parent_match = pp
                    break
                    
    txt_match = None
    for k, v in extracted_txts.items():
        if orig and norm_name(orig) in norm_name(k):
            txt_match = v
            break

    status = "none"
    if parent_match and parent_match.get("details"):
        status = "parent_details"
    elif parent_match:
        status = "parent_product"
    elif txt_match:
        status = "extracted_txt"
        
    results.append({
        "id": rp["id"],
        "name": rp["name"],
        "original_name": orig,
        "brand": rp["brand"],
        "status": status,
        "parent_slug": parent_match.get("slug") if parent_match else None,
        "has_txt": bool(txt_match)
    })
    if status != "none":
        enriched_count += 1

print(f"Enriched: {enriched_count} / {len(ricky_prods)}")

with open("enrich_results.json", "w", encoding="utf-8") as out:
    json.dump({
        "total": len(ricky_prods),
        "enriched": enriched_count,
        "items": results
    }, out, ensure_ascii=False, indent=2)

with open("enrich_test_stats.txt", "w", encoding="utf-8") as out:
    out.write(f"Enriched: {enriched_count} / {len(ricky_prods)}\n")

print("FINISHED!")
