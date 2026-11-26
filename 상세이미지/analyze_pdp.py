import json

# Read and summarize ../src/lib/catalog.generated.ts
with open("../src/lib/catalog.generated.ts", "r", encoding="utf-8") as f:
    cat_ts = f.read()

print("Length of catalog.generated.ts:", len(cat_ts))

# Let's see what products are in catalog.generated.ts
# It probably exports const CATALOG = [...] or similar
import re
match = re.search(r'export const CATALOG.*?=\s*(\[.*?\]);?\s*$', cat_ts, re.DOTALL)
if match:
    print("Found CATALOG export! Length:", len(match.group(1)))
else:
    print("Could not find regex CATALOG export, searching for products...")

# Let's also check ../스크래핑/data/제품상세-20261009053913.json
try:
    with open("../스크래핑/data/제품상세-20261009053913.json", "r", encoding="utf-8") as f:
        scraped = json.load(f)
    print("Scraped JSON keys count:", len(scraped))
    sample_key = list(scraped.keys())[0] if scraped else None
    print("Sample scraped key:", sample_key)
    if sample_key:
        print("Sample scraped content keys:", list(scraped[sample_key].keys()) if isinstance(scraped[sample_key], dict) else type(scraped[sample_key]))
except Exception as e:
    print("Error reading scraped json:", e)

# Save an analysis file
analysis = {
    "cat_ts_snippet": cat_ts[:2000],
    "scraped_keys": list(scraped.keys()) if 'scraped' in locals() and isinstance(scraped, dict) else []
}

with open("pdp_analysis.json", "w", encoding="utf-8") as out:
    json.dump(analysis, out, ensure_ascii=False, indent=2)

print("SAVED pdp_analysis.json")
