import json
import re

with open("../src/lib/catalog.generated.ts", "r", encoding="utf-8") as f:
    cat_ts = f.read()

# Let's find products in catalog.generated.ts that have details or specs
# We can extract all products using regex or json
# In catalog.generated.ts, let's search for arcteryx-alpha-jacket-men
idx = cat_ts.find("arcteryx-alpha-jacket-men")
print("Found alpha jacket at index:", idx)
if idx != -1:
    print("ALPHA JACKET CODE SNIPPET:")
    print(cat_ts[idx-100:idx+2500])

# Let's inspect ../스크래핑/data/제품상세-20261009053913.json
with open("../스크래핑/data/제품상세-20261009053913.json", "r", encoding="utf-8") as f:
    scraped = json.load(f)

print("Scraped products count:", len(scraped.get("products", [])))
if scraped.get("products"):
    p0 = scraped["products"][0]
    print("Sample scraped product keys:", list(p0.keys()))
    print("Sample scraped product name:", p0.get("name"), p0.get("slug"))

# Let's save extracted details from catalog.generated.ts and scraped
out_data = {
    "alpha_sample": cat_ts[idx-100:idx+2500] if idx != -1 else "",
    "scraped_sample": scraped.get("products", [])[:3]
}
with open("extracted_parent_catalog.json", "w", encoding="utf-8") as out:
    json.dump(out_data, out, ensure_ascii=False, indent=2)

print("SAVED extracted_parent_catalog.json")
