import json
import os
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    catalog_raw = json.load(f)

COLOR_TRANSLATIONS = {
    "black": "클래식 블랙",
    "polo black": "폴로 블랙",
    "polo blackwhite": "블랙 & 화이트",
    "andover cream": "앤도버 크림",
    "authentic cream": "어센틱 크림",
    "cream": "크림 아이보리",
    "white": "퓨어 화이트",
    "fawn grey heather": "폰 그레이 헤더",
    "flannel grey heather": "플란넬 그레이 헤더",
    "hunter navy": "헌터 네이비",
    "navy": "클래식 네이비",
    "blue borage heather": "블루 보리지 헤더",
    "sea salt blue heather": "씨 솔트 블루 헤더",
    "camel melange": "카멜 멜란지",
    "collection camel melange": "컬렉션 카멜 멜란지",
    "carmel pink": "카멜 핑크",
    "new litchfield blue": "뉴 리치필드 블루",
    "dockside blue heather": "독사이드 블루 헤더",
    "damson melange": "댐슨 퍼플 멜란지",
    "north star white": "노스 스타 화이트",
    "limestone": "라임스톤 (베이지)",
    "atlantic navy": "아틀란틱 네이비",
    "oxford navy": "옥스포드 네이비",
    "ozone blue": "오존 블루",
    "taupe grey": "토프 그레이",
    "granite grey": "그래닛 그레이",
    "coastal grey": "코스탈 그레이",
    "stratus grey": "스트라투스 그레이",
    "volcano": "볼케이노 레드",
    "terra": "테라 테라코타",
    "nocturne": "녹턴 다크 네이비",
    "military tan": "밀리터리 탠",
    "graphite": "그라파이트 차콜",
    "sagebrush": "세이지브러시 올리브",
    "dusk blue": "더스크 블루",
    "future dusk": "퓨처 더스크",
    "early frost": "얼리 프로스트 (아이시 블루)",
    "carmine red": "카민 레드",
    "desert sand": "데저트 샌드",
    "pink lemonade": "핑크 레모네이드",
    "bloom pink": "블룸 핑크",
    "pink flare": "핑크 플레어",
    "candy cloud": "캔디 클라우드",
    "pink pearl": "핑크 펄",
    "lilac play": "라일락 플레이",
    "foam cloud": "폼 클라우드",
    "sassy sage,cypress forest": "새시 세이지 / 사이프러스 포레스트",
    "beach ball blue": "비치 볼 블루",
    "sweet sorbetpink pearl": "스위트 소르베 / 핑크 펄",
    "sweet sorbet,pink pearl": "스위트 소르베 / 핑크 펄",
    "pink parfait,pink peony": "핑크 파르페 / 핑크 피오니",
    "light ivory, black": "라이트 아이보리 / 블랙",
    "light ivory,black": "라이트 아이보리 / 블랙",
    "light ivory,white": "라이트 아이보리 / 화이트",
    "french,pressburnt caramel": "프렌치 프레스 / 번트 카라멜",
    "french press,burnt caramel": "프렌치 프레스 / 번트 카라멜",
    "flamingo fun": "플라밍고 펀",
    "lilacplay,white": "라일락 플레이 / 화이트",
    "poseidon": "포세이돈 딥 블루",
    "duck green": "덕 그린",
    "concrete": "콘크리트 그레이",
    "clover": "클로버 에메랄드",
    "wheat desert": "휘트 데저트",
    "marine": "마린 네이비",
    "vireo green": "비레오 올리브 그린",
    "cloud-void": "클라우드 보이드",
    "cloud": "클라우드",
    "mantis-tatsu": "만티스 타츠",
    "stone-red-dk-stone": "스톤 레드 / 다크 스톤",
    "olive-moss-euphoria": "올리브 모스 / 유포리아",
    "fluidity-vitality": "플루이디티 / 바이탈리티",
    "sea-salt": "씨 솔트",
    "headwaters": "헤드워터스 블루",
    "arctic-silk-black": "아틱 실크 / 블랙",
    "euphoria-black": "유포리아 옐로우 / 블랙",
}

def translate_color(raw_name):
    clean = raw_name.strip()
    norm = clean.lower().replace("_", " ")
    norm = re.sub(r'\s+', ' ', norm)
    if norm in COLOR_TRANSLATIONS:
        return COLOR_TRANSLATIONS[norm]
    for k, v in COLOR_TRANSLATIONS.items():
        if k in norm:
            return v
    if "crinkle leather" in norm:
        return "크링클 레더 블랙 (골드)"
    if "signature canvas" in norm:
        if "walnut" in norm or "black" in norm:
            return "시그니처 캔버스 월넛 블랙"
        return "시그니처 캔버스 탠 브라운"
    if "pebbled leather" in norm:
        if "maple" in norm: return "페블 레더 메이플 브라운"
        if "black" in norm: return "페블 레더 블랙"
        if "dark stone" in norm: return "페블 레더 다크 스톤"
    if "natural grain" in norm:
        if "maple" in norm: return "내추럴 그레인 레더 메이플"
        return "내추럴 그레인 레더 블랙"
    if "suede" in norm:
        if "chocolate" in norm: return "스웨이드 다크 초콜릿"
        if "warm brown" in norm: return "스웨이드 웜 브라운"
        if "blush" in norm: return "스웨이드 블러시 핑크"
    if "smooth leather" in norm:
        if "maple" in norm: return "스무스 레더 메이플"
        if "tan" in norm: return "스무스 레더 탠"
        return "스무스 레더 블랙"
    if "nappa leather" in norm:
        return "나파 레더 블랙"
    return clean

# Parse Arc'teryx colors from filenames
def parse_arcteryx_colors(files, base_dir):
    views = ['front-view', 'back-view', 'side-view', 'hover', 'full-body', 'fabric-detail', 'hood', 'cuff', 'detail']
    color_map = {}
    
    for f in files:
        if not f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.avif')) or ':Zone' in f:
            continue
        base_name = os.path.splitext(f)[0]
        # remove prefix like F26-X000011062-Beta-AR-Jacket-
        m = re.match(r'^(?:[FS]\d+-[A-Z0-9]+-)?(?:.*?)-(.*?)$', base_name, re.IGNORECASE)
        # Try to find which view keyword is at the end
        found_color = None
        for v in views:
            pattern = re.compile(r'-(?:' + v + r')$', re.IGNORECASE)
            if pattern.search(base_name):
                # portion before view
                prefix_removed = pattern.sub('', base_name)
                # now remove product name prefix if possible
                parts = prefix_removed.split('-')
                # usually color is the last 1 to 3 words
                # let's find where the product name ends
                # e.g. ['F26', 'X000011062', 'Beta', 'AR', 'Jacket', 'Black']
                # or ['S26', 'X000009906', 'Beta', 'AR', 'Jacket', 'Stone', 'Red', 'Dk', 'Stone']
                # if there is 'Jacket' or 'Hoody' or 'Parka' or 'Toque' or 'Backpack'
                prod_delims = ['Jacket', 'Hoody', 'Parka', 'Toque', 'Backpack', 'Vest', 'Coat']
                found_idx = -1
                for idx, part in enumerate(parts):
                    if any(d.lower() == part.lower() for d in prod_delims):
                        found_idx = idx
                if found_idx != -1 and found_idx < len(parts) - 1:
                    found_color = "-".join(parts[found_idx+1:])
                else:
                    found_color = parts[-1]
                break
        
        if not found_color:
            # fallback
            found_color = "Standard"

        # clean up color name
        clean_color = found_color.replace('-', ' ').strip()
        if clean_color.lower() in ['men s', 'women s', 'outlet', 'mens', 'womens']:
            clean_color = "Standard"
            
        if clean_color not in color_map:
            color_map[clean_color] = []
        color_map[clean_color].append(f"assets/brands/{base_dir}/{f}")
        
    return color_map

# Test across brands
results = {}
for brand, items in catalog_raw.items():
    results[brand] = []
    
    if brand == "아크테릭스":
        for it in items:
            d = it['dir']
            parts = d.split('/')
            if len(parts) < 2: continue
            valid_imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
            if not valid_imgs: continue
            
            prod_name = parts[-1]
            gender = parts[1] if len(parts) >= 3 else "공용"
            color_map = parse_arcteryx_colors(valid_imgs, d)
            
            colors_list = []
            for cname, cimgs in color_map.items():
                colors_list.append({
                    "en": cname.title(),
                    "kr": translate_color(cname),
                    "thumb": cimgs[0],
                    "images": cimgs
                })
            
            results[brand].append({
                "prod_name": prod_name,
                "gender": gender,
                "dir": d,
                "colors": colors_list,
                "total_imgs": len(valid_imgs)
            })

    elif brand in ["폴로", "노비스", "룰루레몬", "코치", "투미"]:
        # Group by top product folder
        prod_groups = {}
        for it in items:
            d = it['dir']
            parts = d.split('/')
            if len(parts) < 2: continue
            valid_imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
            
            if brand == "폴로":
                # parts: ['폴로', '남성', 'Cable-Knit Cotton Polo Sweater', 'Andover Cream']
                if len(parts) >= 3:
                    gender = parts[1]
                    prod_name = parts[2]
                    color_name = parts[3] if len(parts) >= 4 else "Standard"
                else:
                    continue
            elif brand == "노비스":
                # parts: ['노비스', '남성', "Milo Men's...", 'Poseidon']
                if len(parts) >= 3:
                    gender = parts[1]
                    prod_name = parts[2]
                    color_name = parts[3] if len(parts) >= 4 else "Standard"
                else:
                    continue
            elif brand == "룰루레몬":
                # parts: ['룰루레몬', "Women's Fast and Free Trail Running Vest", 'Pink Flare']
                gender = "여성" if "Women" in parts[1] else ("남성" if "Men" in parts[1] else "공용")
                prod_name = parts[1]
                color_name = parts[2] if len(parts) >= 3 else "Standard"
            elif brand == "코치":
                gender = "여성 / 유니섹스"
                prod_name = parts[1]
                color_name = parts[2] if len(parts) >= 3 else "Standard"
            elif brand == "투미":
                gender = "남성 / 비즈니스"
                prod_name = parts[1]
                color_name = parts[2] if len(parts) >= 3 else "Black"

            key = (gender, prod_name)
            if key not in prod_groups:
                prod_groups[key] = {}
            if valid_imgs:
                cimgs = [f"assets/brands/{d}/{f}" for f in valid_imgs]
                prod_groups[key][color_name] = cimgs
                
        for (gender, prod_name), cmap in prod_groups.items():
            colors_list = []
            for cname, cimgs in cmap.items():
                colors_list.append({
                    "en": cname,
                    "kr": translate_color(cname),
                    "thumb": cimgs[0],
                    "images": cimgs
                })
            results[brand].append({
                "prod_name": prod_name,
                "gender": gender,
                "colors": colors_list,
                "total_imgs": sum(len(c['images']) for c in colors_list)
            })

    elif brand == "캐나다구스":
        # Group by product model
        prod_groups = {}
        for it in items:
            d = it['dir']
            parts = d.split('/')
            if len(parts) < 3: continue
            valid_imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
            if not valid_imgs: continue
            
            gender = parts[1]
            prod_name = parts[2]
            # color name is either parts[3] or parts[4]
            color_name = parts[-1]
            disc_type = parts[3] if len(parts) >= 5 else ""
            if disc_type and "Disk" in disc_type:
                display_color = f"{color_name} ({disc_type})"
            else:
                display_color = color_name
                
            key = (gender, prod_name)
            if key not in prod_groups:
                prod_groups[key] = {}
            cimgs = [f"assets/brands/{d}/{f}" for f in valid_imgs]
            prod_groups[key][display_color] = cimgs
            
        for (gender, prod_name), cmap in prod_groups.items():
            colors_list = []
            for cname, cimgs in cmap.items():
                colors_list.append({
                    "en": cname,
                    "kr": translate_color(cname),
                    "thumb": cimgs[0],
                    "images": cimgs
                })
            results[brand].append({
                "prod_name": prod_name,
                "gender": gender,
                "colors": colors_list,
                "total_imgs": sum(len(c['images']) for c in colors_list)
            })

print("\n=== CONSOLIDATED PRODUCTS SUMMARY ===")
total_prods = 0
for brand, prods in results.items():
    print(f"\n--- {brand} ({len(prods)} consolidated products) ---")
    total_prods += len(prods)
    for p in prods[:5]:
        color_names = [f"{c['en']} ({c['kr']})" for c in p['colors']]
        print(f"  * [{p['gender']}] {p['prod_name']}: {len(p['colors'])} colors: {', '.join(color_names[:4])} (Total {p['total_imgs']} imgs)")
    if len(prods) > 5:
        print(f"    ... and {len(prods)-5} more products")

print(f"\nTOTAL CONSOLIDATED PRODUCTS ACROSS ALL BRANDS: {total_prods}")
