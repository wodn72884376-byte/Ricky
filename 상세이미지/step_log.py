import re
import json

with open("../src/lib/catalog.generated.ts", "r", encoding="utf-8") as f:
    text = f.read()

# Let's see what exports exist
exports = re.findall(r'export\s+(?:const|type|interface|function)\s+(\w+)', text)
print("Exports:", exports)

# Let's inspect where products are defined
# E.g. find all objects in the products array
# Or search for "arcteryx-alpha-jacket-men"
m = re.search(r'slug:\s*["\']arcteryx-alpha-jacket-men["\'].*?details:\s*(\{.*?\}),\s*variants:', text, re.DOTALL)
alpha_details = None
if m:
    alpha_details = m.group(1)

# Let's find all slugs and their details/specs
# Let's look for: slug: "...", name: "...", details: { ... }
# Or check how catalog is constructed
# Let's find "const CATALOG" or similar
cat_match = re.search(r'export const (\w+)\s*:\s*CatalogProduct\[\]\s*=\s*\[', text)
cat_name = cat_match.group(1) if cat_match else "unknown"

with open("step_log.txt", "w", encoding="utf-8") as out:
    out.write(f"Exports: {exports}\nCatalog var: {cat_name}\n")
    if alpha_details:
        out.write(f"Alpha Details:\n{alpha_details}\n")
    else:
        out.write("Could not find regex alpha_details directly.\n")
        # Find where arcteryx-alpha-jacket-men is
        idx = text.find("arcteryx-alpha-jacket-men")
        if idx != -1:
            out.write("Alpha snippet:\n" + text[idx:idx+2000] + "\n")
