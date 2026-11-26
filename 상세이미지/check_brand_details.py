import json
from collections import Counter

with open("parent_catalog_products.json", "r", encoding="utf-8") as f:
    products = json.load(f)

print(f"Total products: {len(products)}")
brand_counter = Counter(p.get("brand") for p in products)
print("Brand counts:", brand_counter)

details_count = sum(1 for p in products if p.get("details"))
print(f"Products with details: {details_count}")

# Check which products have details, and which have specs
sample_by_brand = {}
for p in products:
    b = p.get("brand")
    if b not in sample_by_brand:
        sample_by_brand[b] = {
            "name": p.get("name"),
            "slug": p.get("slug"),
            "has_details": bool(p.get("details")),
            "details": p.get("details"),
            "material": p.get("material"),
            "care": p.get("care"),
            "specs": [v.get("specs") for v in p.get("variants", []) if v.get("specs")][:1]
        }

with open("brands_detail_sample.json", "w", encoding="utf-8") as out:
    json.dump(sample_by_brand, out, ensure_ascii=False, indent=2)

print("Saved brands_detail_sample.json")
