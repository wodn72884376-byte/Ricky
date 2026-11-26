#!/usr/bin/env python3
import os
import json
import glob
import re

BRANDS_MAP = {
    '아크테릭스': {
        'brand_en': "Arc'teryx",
        'brand_kr': "아크테릭스",
        'category': "아웃도어 / 고어텍스 재킷 & 파카",
        'origin': "캐나다 (Canada)",
        'tagline': "CLIMBING & ALPINE HIGH-PERFORMANCE",
        'brand_story': "캐나다 아크테릭스(Arc'teryx)는 세계 최고의 아웃도어 기술력과 정밀 테일러링으로 타의 추종을 불허하는 기능성과 유려한 미니멀 실루엣을 완성하는 브랜드입니다. 캘거리 알버타 공식 매장에서 직접 매입하여 검수 후 안전하게 직배송합니다."
    },
    '폴로': {
        'brand_en': "Polo Ralph Lauren",
        'brand_kr': "폴로 랄프로렌",
        'category': "니트 & 스웨터 / 셔츠",
        'origin': "미국 / 캐나다 정식 매입",
        'tagline': "TIMELESS AMERICAN CLASSIC",
        'brand_story': "클래식 아메리칸 헤리티지의 정수, 폴로 랄프로렌. 유행에 흔들리지 않는 케이블 니트 코튼 스웨터와 카디건 라인업을 캐나다 공식 매장에서 100% 정품으로 직접 매입하여 보내드립니다."
    },
    '캐나다구스': {
        'brand_en': "Canada Goose",
        'brand_kr': "캐나다구스",
        'category': "프리미엄 윈터 다운 파카",
        'origin': "캐나다 (Made in Canada)",
        'tagline': "WARMTH WITHOUT BOUNDARIES",
        'brand_story': "극지방의 혹독한 추위도 견뎌내는 캐나다 헤리티지 프리미엄 다운 파카. 정품 디스크 패치와 풍성한 텍스처, 정밀 검수를 거친 공식 매장 정품만 엄선하여 전해드립니다."
    },
    '노비스': {
        'brand_en': "Nobis",
        'brand_kr': "노비스",
        'category': "테크니컬 럭셔리 파카 & 쉘 재킷",
        'origin': "캐나다 (Canada)",
        'tagline': "TECHNICAL LUXURY OUTERWEAR",
        'brand_story': "심플하고 단정한 도심 속 럭셔리 실루엣과 완벽한 방풍·방수 퍼포먼스를 결합한 캐나다 프리미엄 테크니컬 아우터 웨어입니다."
    },
    '룰루레몬': {
        'brand_en': "Lululemon",
        'brand_kr': "룰루레몬",
        'category': "웰니스 & 헤어 액세서리",
        'origin': "캐나다 (Vancouver)",
        'tagline': "ELEVATED EVERYDAY MOVEMENT",
        'brand_story': "밴쿠버에서 시작된 글로벌 프리미엄 라이프스타일 웨어. 감각적인 색채와 부드러운 내구성의 시그니처 액세서리를 캐나다 공식 매장에서 공수합니다."
    },
    '코치': {
        'brand_en': "Coach",
        'brand_kr': "코치",
        'category': "레더 백 & 캐리올",
        'origin': "미국 / 캐나다 공식 매입",
        'tagline': "MODERN LUXURY LEATHER CRAFT",
        'brand_story': "고급스러운 크링클 레더와 시그니처 캔버스가 어우러진 뉴욕 헤리티지 레더 브랜드. 데일리와 비즈니스를 아우르는 타임리스 캐리올 컬렉션입니다."
    },
    '투미': {
        'brand_en': "Tumi",
        'brand_kr': "투미",
        'category': "방탄 나일론 백팩 & 브리프팩",
        'origin': "미국 / 캐나다 정식 매입",
        'tagline': "SUPERIOR VOYAGE & TECH PACK",
        'brand_story': "군용 방탄 나일론(FXT Ballistic) 소재로 압도적인 내구성을 자랑하는 프리미엄 비즈니스 & 트래블 백팩. 이동이 잦은 프로페셔널을 위한 최적의 설계를 갖추고 있습니다."
    }
}

# Symlink parent brands to local assets folder so web server can serve images cleanly
os.makedirs("assets/brands", exist_ok=True)
for b in BRANDS_MAP.keys():
    src = os.path.join("..", b)
    dst = os.path.join("assets/brands", b)
    if os.path.exists(src) and not os.path.exists(dst):
        try:
            os.symlink(os.path.abspath(src), dst)
            print(f"Created symlink for {b}")
        except Exception as e:
            print(f"Symlink error {b}: {e}")

products = []
pid_counter = 1

for brand_kr, meta in BRANDS_MAP.items():
    brand_dir = os.path.join("..", brand_kr)
    if not os.path.exists(brand_dir):
        continue

    # Walk through items
    for root, dirs, files in os.walk(brand_dir):
        # We identify product folders if they contain details.txt or images directly
        details_txt = ""
        for f in files:
            if f.lower() in ['details.txt', 'note.txt']:
                try:
                    with open(os.path.join(root, f), 'r', encoding='utf-8', errors='ignore') as dfile:
                        details_txt = dfile.read()
                except Exception:
                    pass

        price_txt = ""
        for f in files:
            if f.lower() in ['가격.txt']:
                try:
                    with open(os.path.join(root, f), 'r', encoding='utf-8', errors='ignore') as pfile:
                        price_txt = pfile.read()
                except Exception:
                    pass

        valid_imgs = [
            f for f in files 
            if f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.avif')) and ':Zone.Identifier' not in f
        ]

        if not valid_imgs and not details_txt:
            continue

        rel_path = os.path.relpath(root, brand_dir)
        path_parts = [p for p in rel_path.split(os.sep) if p and p != '.']
        
        # Formulate product title
        if len(path_parts) >= 2:
            gender_or_cat = path_parts[0]
            prod_name = path_parts[1]
            sub_variant = " / ".join(path_parts[2:]) if len(path_parts) > 2 else ""
        elif len(path_parts) == 1:
            gender_or_cat = "공용"
            prod_name = path_parts[0]
            sub_variant = ""
        else:
            gender_or_cat = "컬렉션"
            prod_name = f"{meta['brand_kr']} 시그니처"
            sub_variant = ""

        # Extract CAD price if mentioned
        cad_price = 0
        m = re.search(r'(\d+)\s*CAD', details_txt + " " + price_txt, re.IGNORECASE)
        if m:
            cad_price = int(m.group(1))
        else:
            # Fallback realistic CAD price based on category
            if brand_kr == '아크테릭스': cad_price = 750 if 'Beta AR' in prod_name or 'Alpha' in prod_name else 450
            elif brand_kr == '캐나다구스': cad_price = 1450
            elif brand_kr == '노비스': cad_price = 1150
            elif brand_kr == '폴로': cad_price = 228
            elif brand_kr == '코치': cad_price = 398
            elif brand_kr == '투미': cad_price = 595
            elif brand_kr == '룰루레몬': cad_price = 28
            else: cad_price = 199

        # Calculate KRW price according to RICKY pricing rules (Exchange ~1050 + 0% PST Alberta + 15~20% Margin)
        krw_price = int(cad_price * 1050 * 1.25 / 1000) * 1000

        # USD calculation for Customs threshold (USD 150)
        usd_est = round(cad_price * 0.74, 1)
        is_tax_free = (usd_est <= 150)
        tax_status_badge = "면세 (USD $150 이하)" if is_tax_free else "과세 대상 (DDU 예상세액 부과)"
        tax_amount_krw = 0 if is_tax_free else int(krw_price * 0.23 / 1000) * 1000

        # Build image URLs mapped to local assets folder
        img_urls = []
        for img in valid_imgs:
            web_path = f"assets/brands/{brand_kr}/{rel_path}/{img}".replace("\\", "/").replace("/./", "/")
            img_urls.append(web_path)

        # Generate clean Korean editorial summary
        clean_name = prod_name.replace("Men's", "남성").replace("Women's", "여성")
        korean_full_title = f"{meta['brand_kr']} {clean_name}"
        if sub_variant:
            korean_full_title += f" ({sub_variant})"

        products.append({
            "id": f"p_{pid_counter:03d}",
            "brand": meta['brand_kr'],
            "brand_en": meta['brand_en'],
            "category": meta['category'],
            "name": korean_full_title,
            "original_name": prod_name,
            "sub_variant": sub_variant,
            "cad_price": cad_price,
            "price_krw": f"{krw_price:,}원",
            "price_num": krw_price,
            "usd_est": usd_est,
            "is_tax_free": is_tax_free,
            "tax_badge": tax_status_badge,
            "tax_amount_krw": f"약 {tax_amount_krw:,}원" if tax_amount_krw > 0 else "0원 (면세)",
            "details_raw": details_txt,
            "origin": meta['origin'],
            "tagline": meta['tagline'],
            "brand_story": meta['brand_story'],
            "images": img_urls[:12], # up to 12 images
            "image_count": len(img_urls)
        })
        pid_counter += 1

# Filter out empty or duplicate entries
unique_products = []
seen_names = set()
for p in products:
    key = (p['brand'], p['name'])
    if key not in seen_names and p['image_count'] > 0:
        seen_names.add(key)
        unique_products.append(p)

print(f"Total unique products cataloged: {len(unique_products)}")

# Write to js/products-data.js
js_content = f"// RICKY PARENT PROJECT PRODUCTS CATALOG\n// Auto-generated from parent project brands\nconst RICKY_PRODUCTS = {json.dumps(unique_products, ensure_ascii=False, indent=2)};\n"
with open("js/products-data.js", "w", encoding="utf-8") as out:
    out.write(js_content)

print("Saved to js/products-data.js")
