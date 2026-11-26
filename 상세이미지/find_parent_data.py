import os
import sys

parent_dir = ".."
print("Scanning parent...", flush=True)

matches = []
for root, dirs, files in os.walk(parent_dir):
    dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules', '.next', '.turbo', '.cache', 'assets', 'public')]
    for f in files:
        if f.endswith(('.json', '.ts', '.tsx', '.js', '.sql', '.md', '.txt', '.mjs', '.csv')):
            matches.append(os.path.join(root, f))

print(f"Scanned {len(matches)} files", flush=True)

for p in matches:
    try:
        with open(p, 'r', encoding='utf-8', errors='ignore') as fp:
            content = fp.read()
            if "알파 재킷은" in content or "Alpha Jacket" in content:
                print(f"MATCH: {p}", flush=True)
                # print snippet
                idx = content.find("알파 재킷은")
                if idx != -1:
                    print("SNIPPET:", content[idx:idx+300], flush=True)
    except Exception as e:
        pass

print("DONE", flush=True)
