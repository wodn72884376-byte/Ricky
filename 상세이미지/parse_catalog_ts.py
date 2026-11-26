import re
import json

with open("../src/lib/catalog.generated.ts", "r", encoding="utf-8") as f:
    text = f.read()

start_idx = text.find("export const CATALOG")
if start_idx == -1:
    print("Could not find export const CATALOG")
    exit(1)

equal_idx = text.find("=", start_idx)
bracket_idx = text.find("[", equal_idx)

depth = 0
end_idx = -1
for i in range(bracket_idx, len(text)):
    if text[i] == '[':
        depth += 1
    elif text[i] == ']':
        depth -= 1
        if depth == 0:
            end_idx = i + 1
            break

json_text = text[bracket_idx:end_idx]
print(f"Extracted json_text length: {len(json_text)}")

# remove trailing commas before ] or }
cleaned = re.sub(r',\s*([\]\}])', r'\1', json_text)

try:
    products = json.loads(cleaned)
    print(f"Parsed products count: {len(products)}")
except Exception as e:
    print(f"Parse error: {e}")
    # Try using node to parse or json5/relaxed
    with open("cleaned_debug.json", "w", encoding="utf-8") as dbg:
        dbg.write(cleaned[:2000])
    exit(1)

summary = []
for p in products:
    summary.append({
        "slug": p.get("slug"),
        "name": p.get("name"),
        "brand": p.get("brand"),
        "gender": p.get("gender"),
        "category": p.get("category"),
        "has_details": bool(p.get("details")),
        "details_keys": list(p.get("details").keys()) if p.get("details") else [],
        "has_material": bool(p.get("material")),
        "has_care": bool(p.get("care")),
        "has_originCountry": bool(p.get("originCountry")),
        "has_weightG": bool(p.get("weightG")),
        "has_specs": any(bool(v.get("specs")) for v in p.get("variants", []))
    })

with open("parent_catalog_products.json", "w", encoding="utf-8") as out:
    json.dump(products, out, ensure_ascii=False, indent=2)

with open("parent_catalog_summary.json", "w", encoding="utf-8") as out:
    json.dump(summary, out, ensure_ascii=False, indent=2)

print("Saved successfully!")
