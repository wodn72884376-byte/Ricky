import os
import json

results = {
    "parent_files": [],
    "matches": [],
    "all_products": []
}

try:
    for root, dirs, files in os.walk(".."):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules', '.next', '.turbo', '.cache', '상세이미지', 'public')]
        for f in files:
            p = os.path.join(root, f)
            results["parent_files"].append(p)
            if f.endswith(('.ts', '.tsx', '.json', '.js', '.mjs', '.sql', '.md', '.txt', '.csv')):
                try:
                    with open(p, 'r', encoding='utf-8', errors='ignore') as fp:
                        content = fp.read()
                        if "알파 재킷" in content or "Alpha Jacket" in content:
                            results["matches"].append({
                                "path": p,
                                "has_korean": "알파 재킷은" in content,
                                "sample": content[:500] if "알파 재킷은" in content else ""
                            })
                except Exception as e:
                    pass
except Exception as e:
    results["error"] = str(e)

with open("parent_search_results.json", "w", encoding="utf-8") as out:
    json.dump(results, out, ensure_ascii=False, indent=2)

print("COMPLETE")
