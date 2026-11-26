import json

with open("parent_catalog_products.json", "r", encoding="utf-8") as f:
    data = json.load(f)

js_content = "window.PARENT_CATALOG = " + json.dumps(data, ensure_ascii=False) + ";\n"

with open("js/parent-catalog-data.js", "w", encoding="utf-8") as out:
    out.write(js_content)

print("SUCCESS: js/parent-catalog-data.js written with", len(data), "products")
with open("make_parent_js_status.txt", "w") as out:
    out.write(f"DONE: {len(data)} products\n")
