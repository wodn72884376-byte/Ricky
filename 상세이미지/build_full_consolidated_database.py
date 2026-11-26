#!/usr/bin/env python3
import json
import os
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    catalog_raw = json.load(f)

with open("extracted_details.json", "r", encoding="utf-8") as f:
    details_dict = json.load(f)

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
    "cloud void": "클라우드 보이드",
    "cloud": "클라우드",
    "mantis-tatsu": "만티스 타츠",
    "mantis tatsu": "만티스 타츠",
    "stone-red-dk-stone": "스톤 레드 / 다크 스톤",
    "stone red dk stone": "스톤 레드 / 다크 스톤",
    "olive-moss-euphoria": "올리브 모스 / 유포리아",
    "olive moss euphoria": "올리브 모스 / 유포리아",
    "fluidity-vitality": "플루이디티 / 바이탈리티",
    "fluidity vitality": "플루이디티 / 바이탈리티",
    "sea-salt": "씨 솔트",
    "sea salt": "씨 솔트",
    "headwaters": "헤드워터스 블루",
    "arctic-silk-black": "아틱 실크 / 블랙",
    "arctic silk black": "아틱 실크 / 블랙",
    "euphoria-black": "유포리아 옐로우 / 블랙",
    "euphoria black": "유포리아 옐로우 / 블랙",
    "void": "보이드 차콜",
    "graphite black": "그래파이트 블랙"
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

def parse_arcteryx_colors(files, base_dir):
    views = ['front-view', 'back-view', 'side-view', 'hover', 'full-body', 'fabric-detail', 'hood', 'cuff', 'detail']
    color_map = {}
    
    for f in sorted(files):
        if not f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.avif')) or ':Zone' in f:
            continue
        base_name = os.path.splitext(f)[0]
        found_color = None
        for v in views:
            pattern = re.compile(r'-(?:' + v + r')$', re.IGNORECASE)
            if pattern.search(base_name):
                prefix_removed = pattern.sub('', base_name)
                parts = prefix_removed.split('-')
                prod_delims = ['Jacket', 'Hoody', 'Parka', 'Toque', 'Backpack', 'Vest', 'Coat', 'SV', 'AR', 'SL', 'MX', 'LT', 'Cropped']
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
            found_color = "Standard"

        clean_color = found_color.replace('-', ' ').strip()
        if clean_color.lower() in ['men s', 'women s', 'outlet', 'mens', 'womens', '']:
            clean_color = "Standard"
            
        if clean_color not in color_map:
            color_map[clean_color] = []
        color_map[clean_color].append(f"assets/brands/{base_dir}/{f}")
        
    return color_map

def get_cad_price(brand, prod_name, text):
    if text:
        m = re.search(r'(\d+[\d,]*)\s*CAD', text, re.IGNORECASE)
        if m:
            clean_num = m.group(1).replace(',', '')
            return int(clean_num)
    if brand == '아크테릭스':
        if 'Beta AR' in prod_name or 'Alpha SV' in prod_name or 'Sabre' in prod_name: return 750
        if 'Therme' in prod_name or 'Ralle' in prod_name: return 680
        if 'Beta' in prod_name or 'Alpha' in prod_name: return 550
        if 'Atom' in prod_name or 'Gamma' in prod_name: return 360
        if 'Toque' in prod_name: return 55
        if 'Backpack' in prod_name: return 240
        return 450
    elif brand == '폴로':
        if 'Cashmere' in prod_name or 'Cardigan' in prod_name: return 298
        if 'Full-Zip' in prod_name or 'Quarter-Zip' in prod_name: return 228
        if 'Shirt' in prod_name: return 168
        return 218
    elif brand == '캐나다구스':
        if 'Langford' in prod_name or 'Expedition' in prod_name or 'Murray' in prod_name: return 1695
        if 'Wyndham' in prod_name or 'MacMillan' in prod_name or 'Shelburne' in prod_name or 'Mystique' in prod_name: return 1595
        if 'Lodge' in prod_name or 'Juniper' in prod_name or 'Logan' in prod_name: return 995
        if 'Vest' in prod_name: return 650
        return 850
    elif brand == '노비스':
        if 'Ronin' in prod_name: return 897
        if 'Heritage' in prod_name: return 767
        return 697
    elif brand == '룰루레몬':
        if 'Vest' in prod_name: return 158
        if 'Clip' in prod_name: return 28
        return 98
    elif brand == '코치':
        if 'Brooklyn' in prod_name: return 480
        if 'Station' in prod_name: return 249
        return 229
    elif brand == '투미':
        return 595
    return 290

def build_korean_name(brand, gender, prod_name):
    clean_p = prod_name.replace("Men's", "").replace("Women's", "").strip()
    gender_suffix = ""
    if "남성" in gender: gender_suffix = " 남성"
    elif "여성" in gender: gender_suffix = " 여성"
    elif "KIDS" in gender: gender_suffix = " 키즈"
    
    if brand == "아크테릭스":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Jacket", "재킷").replace("Hoody", "후디").replace("Parka", "파카").replace("Toque", "비니").replace("Backpack", "백팩")
        return f"아크테릭스 {kr_prod}{gender_suffix}"
    elif brand == "폴로":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Cable-Knit", "케이블 니트")
        kr_prod = kr_prod.replace("Cotton", "코튼")
        kr_prod = kr_prod.replace("Wool-Cashmere", "울 캐시미어")
        kr_prod = kr_prod.replace("Full-Zip", "풀집")
        kr_prod = kr_prod.replace("Quarter-Zip", "쿼터집")
        kr_prod = kr_prod.replace("Crewneck", "크루넥")
        kr_prod = kr_prod.replace("Cardigan", "가디건")
        kr_prod = kr_prod.replace("Sweater2", "스웨터")
        kr_prod = kr_prod.replace("Sweater", "스웨터")
        kr_prod = kr_prod.replace("Oxford Shirt", "옥스포드 셔츠")
        kr_prod = kr_prod.replace("Slim Fit Striped", "슬림핏 스트라이프")
        kr_prod = kr_prod.replace("Stretch Slim Fit Striped", "스트레치 슬림핏 스트라이프")
        return f"폴로 랄프로렌 {kr_prod}{gender_suffix}"
    elif brand == "캐나다구스":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Parka", "파카").replace("Vest", "베스트").replace("Hoodie", "후디")
        return f"캐나다구스 {kr_prod}{gender_suffix}"
    elif brand == "노비스":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Performance Short Parka", "퍼포먼스 숏 다운 파카")
        kr_prod = kr_prod.replace("Performance Shell Jacket", "퍼포먼스 쉘 재킷")
        kr_prod = kr_prod.replace("Performance Utility Jacket", "퍼포먼스 유틸리티 재킷")
        kr_prod = kr_prod.replace("Heritage Furless Men's Parka", "헤리티지 퍼리스 파카")
        kr_prod = kr_prod.replace("Heritage Furless Parka", "헤리티지 퍼리스 파카")
        return f"노비스 {kr_prod}{gender_suffix}"
    elif brand == "룰루레몬":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Fast and Free Trail Running Vest", "패스트 앤 프리 트레일 러닝 베스트")
        kr_prod = kr_prod.replace("Extra Large Claw Hair Clip", "엑스트라 라지 집게핀 (Claw Clip)")
        kr_prod = kr_prod.replace("Jumbo Claw Clip", "점보 집게핀 (Jumbo Clip)")
        return f"룰루레몬 {kr_prod}{gender_suffix}"
    elif brand == "코치":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Station Carryall Bag", "스테이션 캐리올 백")
        kr_prod = kr_prod.replace("Teri Mini Crossbody", "테리 미니 크로스바디 백")
        kr_prod = kr_prod.replace("Brooklyn Shoulder Bag 34", "브루클린 숄더백 34")
        kr_prod = kr_prod.replace("Brooklyn Shoulder Bag 28", "브루클린 숄더백 28")
        kr_prod = kr_prod.replace("Teri Shoulder Bag", "테리 숄더백")
        kr_prod = kr_prod.replace("Faye Mini Drawstring Bag", "페이 미니 드로스트링 백")
        kr_prod = kr_prod.replace("Chelsea Shoulder Bag 30", "첼시 숄더백 30")
        kr_prod = kr_prod.replace("Ella Shoulder Bag", "엘라 숄더백")
        kr_prod = kr_prod.replace("Laurel Small Shoulder Bag", "로렐 스몰 숄더백")
        kr_prod = kr_prod.replace("Laurel Shoulder Bag", "로렐 숄더백")
        kr_prod = kr_prod.replace("Lana Shoulder Bag 19", "라나 숄더백 19")
        kr_prod = kr_prod.replace("Jade Drawstring Bag", "제이드 드로스트링 백")
        return f"코치 {kr_prod}"
    elif brand == "투미":
        kr_prod = clean_p
        kr_prod = kr_prod.replace("Dynamic Backpack", "알파 브라보 다이내믹 백팩")
        kr_prod = kr_prod.replace("TUMI Brief Pack®", "알파 브라보 브리프팩®")
        kr_prod = kr_prod.replace("Search Backpack", "알파 브라보 서치 백팩")
        return f"투미 {kr_prod}"
    return f"{brand} {clean_p}{gender_suffix}"

def generate_editorial(brand, gender, prod_name, kr_title, text, colors_count):
    p_lower = prod_name.lower()
    
    # 1. ARC'TERYX
    if brand == "아크테릭스":
        is_hardshell = any(k in p_lower for k in ['beta', 'alpha', 'sabre'])
        is_insulated = any(k in p_lower for k in ['insulated', 'down', 'therme', 'ralle', 'atom', 'clarkia'])
        is_softshell = any(k in p_lower for k in ['gamma', 'squamish', 'proton'])
        is_acc = 'toque' in p_lower or 'backpack' in p_lower
        
        if is_acc:
            tagline = "ALPINE EQUIPMENT & ESSENTIAL GEAR"
            hero_desc = f"아크테릭스의 기술력과 미니멀리즘이 집약된 {kr_title}입니다. 혹독한 아웃도어 환경과 도심 일상 모두에서 최상의 기능성과 내구성을 발휘하도록 정밀 설계되었습니다."
            lookbook_desc = "인체공학적 피팅과 경량 설계로 장시간 착용에도 편안하며, 아크테릭스 고유의 구조적 미학이 돋보입니다."
            styling_tip = "고프코어 데일리 룩부터 테크니컬 아웃도어 기어까지 감각적인 포인트로 매치하실 수 있습니다."
            specs = [
                {"title": "고내구성 프리미엄 패브릭", "desc": "마찰과 마모에 강한 고밀도 테크니컬 섬유를 적용하여 탁월한 내구성을 제공합니다."},
                {"title": "초정밀 로고 자수 & 브랜딩", "desc": "아크테릭스 시조새 심볼 마크가 섬세하고 정교하게 완성되어 고급스러운 포인트를 선사합니다."},
                {"title": "인체공학 설계 & 수납 레이아웃", "desc": "필요한 소지품을 직관적이고 효율적으로 수납할 수 있도록 설계된 내부 구획 구조입니다."},
                {"title": "경량 컴팩트 패킹", "desc": "가벼운 무게감으로 휴대가 용이하며 언제 어디서나 즉각적인 실용성을 자랑합니다."}
            ]
            care = "미온수에 중성세제를 사용하여 단독 손세탁 권장. 표백제 사용 금지, 그늘에서 자연 건조."
        elif is_insulated:
            tagline = "PREMIUM THERMAL DOWN & CORE INSULATION"
            hero_desc = f"캐나다 혹한의 기후를 견디는 프리미엄 인슐레이션 아우터 {kr_title}입니다. 가벼운 무게 대비 압도적인 보온력과 기상 변화에 대응하는 방풍·발수 쉘이 완벽한 조화를 이룹니다."
            lookbook_desc = "활동성을 저해하지 않는 입체 재단 패턴으로, 도톰한 다운 로프트에도 둔해 보이지 않고 단정한 실루엣을 연출합니다."
            styling_tip = "슬랙스나 데님과 함께 한겨울 도심 윈터룩으로, 혹한기 야외 활동 시 든든한 헤비 아우터로 전천후 활용 가능합니다."
            specs = [
                {"title": "프리미엄 로프트 다운 & 코어로프트™", "desc": "체온 손실을 완벽히 차단하고 습기에도 보온성을 유지하는 하이브리드 충전재 구조."},
                {"title": "발수 방풍 테크니컬 쉘", "desc": "DWR 가공 외피로 눈과 찬바람의 침투를 차단하고 쾌적한 내부 온도를 유지합니다."},
                {"title": "인슐레이티드 스톰후드 & 하이넥", "desc": "머리와 목 전체를 포근하게 감싸는 다운 후드로 칼바람을 원천 차단합니다."},
                {"title": "기모 안감 핸드워머 포켓 & 내부 보안 포켓", "desc": "부드러운 플리스 안감 포켓으로 손을 따뜻하게 보호하며 귀중품 수납이 안전합니다."}
            ]
            care = "다운 전용 중성세제 사용. 찬물 울코스 세탁 후 테니스공과 함께 저온 건조기 회전 건조."
        else:
            tagline = "ALL-ROUND MOUNTAIN GORE-TEX & WEATHER DEFENSE"
            hero_desc = f"세계 최고의 아웃도어 테크놀로지가 집약된 아크테릭스의 시그니처 쉘 재킷 {kr_title}입니다. 고어텍스 기술력과 정밀 테이핑 마감으로 비바람을 완벽 차단하며 탁월한 투습성을 제공합니다."
            lookbook_desc = "인체공학적 3D 입체 패턴(e3D)과 드롭백 햄라인으로 배낭 착용이나 거친 움직임에도 밑단이 들뜨지 않는 완벽한 핏감을 자랑합니다."
            styling_tip = "간절기에는 기능성 베이스레이어 위에 단독 쉘로, 한겨울에는 플리스나 경량 다운 위에 하드쉘 아우터로 사계절 레이어드하세요."
            specs = [
                {"title": "고기능성 방수·투습 멤브레인", "desc": "외부 수분은 완벽히 차단하고 체내 열기와 땀은 신속히 배출하는 최상위 퍼포먼스."},
                {"title": "헬멧 호환 StormHood™ & 원터치 조절", "desc": "시야를 가리지 않으면서 머리와 안면부를 완벽히 밀착 보호하는 스톰후드 시스템."},
                {"title": "WaterTight™ 방수 지퍼 & 핏 지퍼 벤트", "desc": "방수 지퍼와 겨드랑이 벤틸레이션 지퍼로 급격한 체온 상승 시 빠른 열기 방출."},
                {"title": "초정밀 마이크로 심실링 테이핑 (1.6mm)", "desc": "초미세 봉제 테이프로 중량을 최소화하고 솔기 틈새 수분 침투를 완벽 차단."}
            ]
            care = "테크니컬 세제(닉왁스 등) 사용 찬물 세탁. 섬유유연제 절대 금지. 저온 건조기로 발수성 복원."

    # 2. POLO RALPH LAUREN
    elif brand == "폴로":
        is_cashmere = "cashmere" in p_lower or "wool" in p_lower
        is_cardigan = "cardigan" in p_lower
        is_shirt = "shirt" in p_lower or "oxford" in p_lower
        
        tagline = "HERITAGE AMERICAN CLASSIC & TIMELESS KNITWEAR"
        if is_shirt:
            hero_desc = f"클래식 아메리칸 감성의 정수를 담은 {kr_title}입니다. 정교하게 방적된 옥스포드 코튼 원단과 정갈한 버튼다운 칼라, 시그니처 포니 자수가 세련된 품격을 완성합니다."
            lookbook_desc = "자연스럽게 허리 라인을 잡아주는 슬림핏 실루엣으로, 단독 착용은 물론 니트나 재킷 이너로 받쳐 입었을 때 가장 완벽한 핏을 선사합니다."
            styling_tip = "치노 팬츠나 테일러드 슬랙스에 단정하게 매치하거나, 단추를 한두 개 풀고 소매를 롤업하여 내추럴한 캐주얼 룩을 연출해보세요."
            specs = [
                {"title": "고밀도 프리미엄 코튼 옥스포드", "desc": "입을수록 자연스럽고 부드러워지는 헤리티지 옥스포드 코튼 100% 원단."},
                {"title": "정교한 멀티컬러 시그니처 포니 자수", "desc": "좌측 가슴에 새겨진 수천 번의 침수로 완성된 랄프로렌 정품 포니 자수."},
                {"title": "클래식 버튼다운 포인트 칼라", "desc": "흐트러짐 없이 단정하고 입체적인 브이넥 라인을 유지해주는 칼라 설계."},
                {"title": "배럴 커프스 & 천연 자개 단추", "desc": "소매 라인을 깔끔하게 정돈해주는 커프스와 랄프로렌 각인 단추 마감."}
            ]
            care = "세탁망에 넣어 찬물 기계 세탁 또는 드라이클리닝. 중온 다림질 권장."
        elif is_cashmere:
            hero_desc = f"극상의 부드러움과 우아한 텍스처를 선사하는 {kr_title}입니다. 최고급 울과 캐시미어를 블렌딩하여 가벼우면서도 탁월한 보온성과 기분 좋은 터치감을 전합니다."
            lookbook_desc = "몸의 곡선을 따라 매끄럽게 흐르는 정교한 실루엣으로, 둔탁하지 않고 가볍게 감기는 유려한 드레이프를 완성합니다."
            styling_tip = "실크 스커트나 슬랙스, 클래식 코트와 함께 매치하여 고급스러운 톤온톤 콰이어트 럭셔리 무드를 연출해보세요."
            specs = [
                {"title": "프리미엄 울 & 캐시미어 블렌드", "desc": "까슬거림 없이 피부에 닿는 촉감이 극도로 부드러운 고품격 천연 원사."},
                {"title": "입체감 넘치는 시그니처 케이블 짜임", "desc": "깊이감 있는 케이블 니팅 구조로 볼륨감과 고급스러운 텍스처를 극대화."},
                {"title": "시그니처 포니 자수 디테일", "desc": "가슴 중앙에 품격을 더하는 랄프로렌 오리지널 자수 포인트."},
                {"title": "탄탄한 립 조직 커프스 & 헴라인", "desc": "오랜 착용과 세탁에도 늘어남을 방지하는 신축성 립 조직 피니시."}
            ]
            care = "울 샴푸를 사용한 찬물 미온수 단독 손세탁 또는 고급 드라이클리닝. 평평하게 뉘어서 건조."
        else:
            hero_desc = f"전 세계에서 가장 사랑받는 폴로의 아이코닉 아이템, {kr_title}입니다. 탄탄하게 빗어낸 100% 코튼 원사로 계절에 구애받지 않고 사계절 내내 산뜻하고 편안하게 착용하실 수 있습니다."
            lookbook_desc = "체형을 편안하게 커버하면서도 모던한 라인을 살려주는 레귤러 핏으로, 셔츠 위에 덧입거나 티셔츠 위에 가볍게 걸치기 좋습니다."
            styling_tip = "이너로 화이트 티셔츠나 옥스포드 셔츠를 레이어드하고 데님이나 슬랙스를 매치하면 정갈한 프레피 룩이 완성됩니다."
            specs = [
                {"title": "100% 프리미엄 코빗 코튼 원사", "desc": "보풀 발생을 최소화하고 매끄러운 감촉을 유지하는 고품질 면 원사."},
                {"title": "정밀 텐션 케이블 니트 패턴", "desc": "흐트러짐 없이 탄탄하게 짜여진 시그니처 케이블 패턴의 입체적인 질감."},
                {"title": "RL 각인 단추 & 버튼 플래킷", "desc": "랄프로렌 로고가 음각된 커스텀 개발 단추와 정교한 2버튼 칼라 디테일."},
                {"title": "안정적인 립 조직 네크라인 & 소매", "desc": "잦은 착용에도 늘어짐 없는 견고한 더블 립 조직 마감."}
            ]
            care = "세탁망을 사용하여 찬물 단독 손세탁 또는 세탁기 울코스. 건조기 사용 금지, 그늘 건조."

    # 3. CANADA GOOSE
    elif brand == "캐나다구스":
        is_vest = "vest" in p_lower
        is_kids = "kids" in gender.lower() or "youth" in p_lower
        
        tagline = "EXTREME WEATHER HERITAGE DOWN & ARCTIC PROTECTION"
        if is_kids:
            hero_desc = f"아이들의 활동성과 보온성을 최우선으로 고려한 캐나다구스 정품 {kr_title}입니다. 성인 라인업과 동일한 최상위 방풍·방수 소재와 풍성한 다운으로 한겨울에도 따뜻한 활동을 약속합니다."
            lookbook_desc = "아이들이 자유롭게 뛰어놀 수 있도록 움직임이 편안한 인체공학 실루엣과 소매 길이 확장 기능(Gosling Graduate)을 탑재했습니다."
            styling_tip = "등하굣길 데일리 아우터부터 스키장, 겨울 여행까지 든든하게 착용할 수 있는 프리미엄 키즈 패딩입니다."
            specs = [
                {"title": "성장 맞춤 Gosling Graduate System", "desc": "안쪽 붉은 실밥을 풀면 소매 길이가 약 3.8cm(1.5인치) 연장되어 여러 시즌 착용 가능."},
                {"title": "프리미엄 캐나다 오리털 다운 인슐레이션", "desc": "가볍고 복원력이 뛰어난 다운 충전재로 혹한의 추위에도 완벽한 체온 유지."},
                {"title": "3M 리플렉티브 안전 반사 테이프", "desc": "야간 및 눈길 보행 시 시인성을 확보해주는 시그니처 더블 스트라이프 반사 디테일."},
                {"title": "CORDURA® 보강 파이핑 & 내구성 원단", "desc": "마찰이 잦은 소매와 팔꿈치 부위를 코듀라 원단으로 덧대어 찢김 방지."}
            ]
            care = "중성세제 사용 30°C 이하 미온수 약한 코스 세탁. 섬유유연제 금지. 저온 회전 건조."
        elif is_vest:
            hero_desc = f"간절기부터 혹한기까지 가장 활용도 높은 캐나다구스 아이코닉 베스트 {kr_title}입니다. Arctic Tech® 방풍 원단과 든든한 다운 퀼팅으로 코어 체온을 완벽히 지켜줍니다."
            lookbook_desc = "허리 라인을 안정적으로 감싸며 뒷기장이 살짝 긴 드롭테일 디자인으로, 찬바람이 들어오는 틈을 차단합니다."
            styling_tip = "후드 티셔츠나 니트 스웨터 위에 캐주얼하게 매치하거나, 쉘 재킷 이너 다운으로 레이어링하여 사계절 즐겨보세요."
            specs = [
                {"title": "Arctic Tech® 고기능성 방수·방풍 패브릭", "desc": "눈과 바람에 젖지 않는 드라이 터치 방수 패브릭으로 궂은 날씨에도 쾌적함 유지."},
                {"title": "정품 캐나다구스 디스크 패치 (Made in Canada)", "desc": "캐나다 본사 공장에서 엄격한 품질 기준으로 제작된 정품 자수 패치."},
                {"title": "플리스 안감 핸드워머 포켓", "desc": "손을 넣었을 때 즉각적인 온기를 전하는 부드러운 스웨이드 트리코 기모 안감."},
                {"title": "견고한 2-Way 지퍼 & 스톰 플랩", "desc": "바람을 차단하는 스냅 버튼 플랩과 상하 양방향 개폐가 가능한 묵직한 지퍼."}
            ]
            care = "찬물 단독 세탁 권장. 표백제 및 섬유유연제 사용 금지. 저온 회전 건조."
        else:
            hero_desc = f"극지방 연구원들을 위해 탄생한 전설적인 보온 기술력의 정수, 캐나다구스 {kr_title}입니다. 영하 20도 이하의 혹한도 거뜬히 차단하며 세련된 시티웨어 실루엣을 완성합니다."
            lookbook_desc = "수트나 두터운 니트 위에 걸쳐도 우아하고 단정한 스트림라인 실루엣으로, 품격 있는 윈터 스타일링을 선사합니다."
            styling_tip = "겨울철 출퇴근길 비즈니스 포멀룩부터 주말 아웃도어까지 어떤 자리에서도 독보적인 존재감을 드러냅니다."
            specs = [
                {"title": "영하 25°C 대응 TEI 극한 보온 등급", "desc": "북극의 환경을 기준으로 테스트된 최고 등급의 다운 인슐레이션 시스템."},
                {"title": "다운 충전 조절형 터널 후드 & 넥 가드", "desc": "얼굴을 감싸며 칼바람 유입을 물리적으로 차단하는 입체 다운 후드 구조."},
                {"title": "빌트인 백팩 스트랩 (Interior Carry Straps)", "desc": "실내 진입 시 재킷을 벗어 어깨에 멜 수 있는 편리한 핸즈프리 스트랩 탑재."},
                {"title": "리세스드 립 니트 방풍 소매 커프스", "desc": "소매 안쪽에 밀착되는 립조직 시보리로 손목 틈새 냉기 침투를 원천 차단."}
            ]
            care = "드라이클리닝 권장 (또는 퍼 분리 후 다운 전문 세탁). 보관 시 압축하지 않고 통풍 옷걸이 보관."

    # 4. NOBIS
    elif brand == "노비스":
        tagline = "TECHNICAL LUXURY OUTERWEAR & SYMPATEX MEMBRANE"
        hero_desc = f"단정하고 지적인 도심 속 럭셔리 실루엣에 극강의 테크니컬 퍼포먼스를 결합한 캐나다 프리미엄 아우터, {kr_title}입니다. 심실링 방수 쉘과 캐나디언 화이트 덕다운이 완벽한 조화를 이룹니다."
        lookbook_desc = "군더더기 없이 떨어지는 미니멀 테일러드 핏으로 부해 보이지 않으며, 모던하고 고급스러운 입체 실루엣을 연출합니다."
        styling_tip = "정장 수트나 셔츠, 슬랙스 위에 단정하게 걸치면 격식 있는 하이엔드 비즈니스 윈터룩이 완성됩니다."
        specs = [
            {"title": "10,000mm 완전 방수·방풍 심파텍스® 멤브레인", "desc": "빗방울과 칼바람은 차단하고 내부 습기는 외부로 배출하는 스마트 투습 원단."},
            {"title": "100% 캐나디언 화이트 덕다운 인슐레이션", "desc": "가볍고 풍성한 복원력의 프리미엄 다운 충전재로 혹한에도 포근한 착용감."},
            {"title": "시그니처 마그네틱 플랩 클로저 (자석 잠금)", "desc": "단추를 채울 필요 없이 손을 떼면 저절로 닫히는 프리미엄 마그네틱 포켓 시스템."},
            {"title": "겨드랑이 벤틸레이션 & 내부 보안 포켓", "desc": "체온 조절을 위한 양방향 지퍼 통풍구와 귀중품을 안전하게 보관하는 내부 포켓."}
        ]
        care = "전문 세탁소 다운 드라이클리닝 권장. 마그네틱 부품 보호를 위해 지퍼를 모두 잠근 후 세탁."

    # 5. LULULEMON
    elif brand == "룰루레몬":
        is_clip = "clip" in p_lower
        tagline = "ELEVATED MOVEMENT & ATHLETIC MINIMALISM"
        if is_clip:
            hero_desc = f"흘러내림 없이 단단하고 안정적인 그립감을 선사하는 룰루레몬 오리지널 {kr_title}입니다. 감각적인 색채와 부드러운 텍스처로 운동 전후는 물론 일상에서도 트렌디한 헤어 스타일을 완성합니다."
            lookbook_desc = "모량이 많거나 곱슬, 직모 어떤 모질에도 두피 당김 없이 부드럽게 밀착되어 하루 종일 편안합니다."
            styling_tip = "내추럴한 업스타일이나 하프번 헤어에 가볍게 꽂아 미니멀하고 세련된 애슬레저 룩 포인트를 연출해보세요."
            specs = [
                {"title": "고탄성 스프링 & 롱 프롱(Prong) 구조", "desc": "많은 양의 모발도 흔들림 없이 꽉 잡아주는 견고한 텐션의 특수 스프링 설계."},
                {"title": "소프트 매트 피니시 & 두피 보호 라운딩", "desc": "두피를 찌르지 않도록 부드럽게 마감된 팁과 고급스러운 무광 텍스처."},
                {"title": "룰루레몬 은은한 로고 각인", "desc": "클립 상단에 새겨진 미니멀한 룰루레몬 심볼 마크로 은은한 소장 가치 증대."},
                {"title": "초경량 내구성 소재", "desc": "충격과 습기에 강하여 운동 중 땀이나 수분에도 변색 없는 프리미엄 소재."}
            ]
            care = "오염 시 부드러운 물티슈나 마른 천으로 가볍게 닦아 보관."
        else:
            hero_desc = f"트레일 러닝과 장거리 마라톤을 위해 탄생한 룰루레몬의 초경량 {kr_title}입니다. 몸에 완전히 밀착되어 러닝 중 상하 흔들림(바운스)을 원천 차단하며 쾌적한 통기성을 자랑합니다."
            lookbook_desc = "인체공학적 조끼형 설계로 러너의 체형에 맞게 듀얼 스트랩을 조절할 수 있어 마치 입지 않은 듯한 자유로움을 선사합니다."
            styling_tip = "러닝 티셔츠나 베이스레이어 위에 착용하고 트레일 러닝 쇼츠와 함께 프로페셔널한 러닝 기어 셋업을 연출하세요."
            specs = [
                {"title": "바운스 프리 듀얼 체스트 조절 스트랩", "desc": "러닝 속도와 호흡에 맞춰 흔들림 없이 가슴에 밀착되는 스트레치 버클 시스템."},
                {"title": "500ml 플라스크 & 1.5L 하이드레이션 수납", "desc": "앞면 전용 물병 포켓과 등판 수분팩 보관함으로 장거리 러닝에도 수분 공급 용이."},
                {"title": "360° 전방위 리플렉티브 야간 반사 디테일", "desc": "새벽이나 일몰 후 어두운 환경에서도 빛을 반사하여 안전한 러닝 환경 보장."},
                {"title": "비상 휘슬 & 트레킹 폴 쇼크코드 고정 루프", "desc": "앞주머니 내장형 호각과 등판 하단 스틱 고정 밴드로 완벽한 안전 대비."}
            ]
            care = "세탁망 사용 찬물 울코스 세탁. 섬유유연제 사용 금지. 건조기 사용 금지, 그늘 건조."

    # 6. COACH
    elif brand == "코치":
        tagline = "MODERN LUXURY LEATHER CRAFT & TIMELESS NEW YORK"
        hero_desc = f"뉴욕 헤리티지 감성과 현대적인 실용성을 겸비한 코치(COACH)의 타임리스 백, {kr_title}입니다. 부드러운 최고급 레더와 시그니처 하드웨어가 어우러져 격조 높은 일상을 완성합니다."
        lookbook_desc = "토트, 숄더, 크로스바디로 자유롭게 연출 가능한 유연한 실루엣으로, 캐주얼한 데일리룩부터 포멀한 오피스룩까지 완벽히 조화됩니다."
        styling_tip = "탈부착 가능한 롱 스트랩을 활용해 낮에는 크로스백으로 편안하게, 저녁에는 토트백으로 우아하게 스타일링하세요."
        specs = [
            {"title": "최상급 천연 그레인 레더 / 시그니처 캔버스", "desc": "오랜 시간 사용하여도 자연스러운 광택과 유연함을 유지하는 최고급 소재."},
            {"title": "코치 오리지널 메탈 턴락 & 골드 하드웨어", "desc": "뉴욕 공방의 전통을 잇는 정밀 도금 메탈 피팅으로 고급스러운 포인트 완성."},
            {"title": "중앙 지퍼 파티션 & 3단 수납 레이아웃", "desc": "태블릿, 지갑, 파우치 등 소지품을 체계적으로 분리 수납할 수 있는 넓은 공간."},
            {"title": "탈부착 & 길이 조절형 크로스바디 스트랩", "desc": "체형과 착장에 맞게 최적의 길이로 조절 가능한 다용도 가죽 스트랩 포함."}
        ]
        care = "가죽 전용 클리너로 부드러운 천을 이용해 닦아 관리. 직사광선과 습기를 피해 더스트백에 보관."

    # 7. TUMI
    else:
        tagline = "SUPERIOR FXT® BALLISTIC NYLON & TECH VOYAGE"
        hero_desc = f"비즈니스 프로페셔널과 잦은 출장자를 위해 설계된 프리미엄 백팩, {kr_title}입니다. 군용 방탄 나일론 소재로 압도적인 내구성을 자랑하며 효율적인 테크 오거나이저를 갖추고 있습니다."
        lookbook_desc = "인체공학적 패디드 백패널과 어깨 스트랩이 짐의 하중을 분산시켜 장시간 이동에도 피로감을 최소화합니다."
        styling_tip = "비즈니스 정장 수트부터 세련된 비즈니스 캐주얼까지 어떤 출퇴근길 착장에도 신뢰감을 주는 프로페셔널 룩을 완성합니다."
        specs = [
            {"title": "FXT® 방탄 나일론 (Ultra-Durable Ballistic)", "desc": "마찰, 스크래치, 찢김에 극도로 강한 투미 독점 방탄 나일론 외장 패브릭."},
            {"title": "15인치 패디드 랩탑 & 태블릿 전용 수납칸", "desc": "충격 흡수 폼으로 고가의 전자 기기를 외부 충격으로부터 안전하게 보호."},
            {"title": "애드어백(Add-a-Bag) 캐리어 결합 슬리브", "desc": "출장 시 여행용 캐리어 핸들에 가방을 손쉽게 고정할 수 있는 후면 슬리브."},
            {"title": "TUMI Tracer® 고유 번호 분실 방지 프로그램", "desc": "가방마다 부여된 고유 시리얼 번호로 분실 시 소유자 확인 및 회수 지원."}
        ]
        care = "오염 부위를 미온수에 적신 부드러운 천으로 닦아 관리. 세탁기 및 표백제 사용 금지."

    return {
        "tagline": tagline,
        "hero_desc": hero_desc,
        "color_note": f"캐나다 공식 매장에서 셀렉트한 {colors_count}가지 정품 시즌 공식 컬러웨이입니다.",
        "lookbook_desc": lookbook_desc,
        "styling_tip": styling_tip,
        "macro_specs": specs,
        "care_notice": care
    }

# Process all products
products_list = []
pid_counter = 1

# 1. ARC'TERYX
arcteryx_items = catalog_raw.get('아크테릭스', [])
for it in arcteryx_items:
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
        if cname == "Standard" and len(color_map) > 1:
            continue
        colors_list.append({
            "en": cname.title(),
            "kr": translate_color(cname),
            "thumb": cimgs[0],
            "images": cimgs
        })
        
    if not colors_list and color_map:
        for cname, cimgs in color_map.items():
            colors_list.append({
                "en": "Standard",
                "kr": "시그니처 컬러",
                "thumb": cimgs[0],
                "images": cimgs
            })
            
    txt_content = details_dict.get(f"{d}/가격.txt", "") or details_dict.get(f"{d}/details.txt", "")
    cad_price = get_cad_price('아크테릭스', prod_name, txt_content)
    krw_price = int(cad_price * 1050 * 1.25 / 1000) * 1000
    usd_est = round(cad_price * 0.74, 1)
    is_tax_free = (usd_est <= 150)
    
    all_imgs = [img for c in colors_list for img in c['images']]
    korean_title = build_korean_name('아크테릭스', gender, prod_name)
    editorial = generate_editorial('아크테릭스', gender, prod_name, korean_title, txt_content, len(colors_list))
    
    products_list.append({
        "id": f"p_{pid_counter:03d}",
        "brand": "아크테릭스",
        "brand_en": "Arc'teryx",
        "category": "아웃도어 / 고어텍스 재킷 & 기능성 웨어",
        "gender": gender,
        "name": korean_title,
        "original_name": prod_name,
        "cad_price": cad_price,
        "price_krw": f"{krw_price:,}원",
        "price_num": krw_price,
        "usd_est": usd_est,
        "is_tax_free": is_tax_free,
        "tax_badge": "면세 (USD $150 이하)" if is_tax_free else "과세 대상 (DDU 예상세액 부과)",
        "tax_amount_krw": "0원 (면세)" if is_tax_free else f"약 {int(krw_price * 0.23 / 1000) * 1000:,}원",
        "origin": "캐나다 알버타 공식 매장",
        "colors": colors_list,
        "images": all_imgs,
        "image_count": len(all_imgs),
        "editorial": editorial
    })
    pid_counter += 1

# 2. POLO, NOBIS, LULULEMON, COACH, TUMI
for brand in ["폴로", "노비스", "룰루레몬", "코치", "투미"]:
    items = catalog_raw.get(brand, [])
    prod_groups = {}
    
    for it in items:
        d = it['dir']
        parts = d.split('/')
        if len(parts) < 2: continue
        valid_imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
        
        if brand == "폴로":
            if len(parts) >= 3:
                gender = parts[1]
                prod_name = parts[2]
                color_name = parts[3] if len(parts) >= 4 else "Standard"
            else: continue
        elif brand == "노비스":
            if len(parts) >= 3:
                gender = parts[1]
                prod_name = parts[2]
                color_name = parts[3] if len(parts) >= 4 else "Standard"
            else: continue
        elif brand == "룰루레몬":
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
            prod_groups[key] = {"colors": {}, "txts": []}
            
        if valid_imgs:
            cimgs = [f"assets/brands/{d}/{f}" for f in valid_imgs]
            real_cimgs = [img for img in cimgs if "Measurements" not in img and "사이즈" not in img]
            if real_cimgs:
                prod_groups[key]["colors"][color_name] = real_cimgs
            elif cimgs and color_name != "Standard":
                prod_groups[key]["colors"][color_name] = cimgs
                
        for tf in it.get('files', []):
            if tf.lower().endswith('.txt'):
                txt_val = details_dict.get(f"{d}/{tf}")
                if txt_val and txt_val not in prod_groups[key]["txts"]:
                    prod_groups[key]["txts"].append(txt_val)

    for (gender, prod_name), pdata in prod_groups.items():
        cmap = pdata["colors"]
        if not cmap: continue
        
        colors_list = []
        has_named_colors = any(k != "Standard" for k in cmap.keys())
        for cname, cimgs in cmap.items():
            if cname == "Standard" and has_named_colors:
                continue
            colors_list.append({
                "en": cname if cname != "Standard" else "Classic Standard",
                "kr": translate_color(cname) if cname != "Standard" else "클래식 시그니처",
                "thumb": cimgs[0],
                "images": cimgs
            })
            
        if not colors_list:
            continue
            
        full_text = "\n\n".join(pdata["txts"])
        cad_price = get_cad_price(brand, prod_name, full_text)
        krw_price = int(cad_price * 1050 * 1.25 / 1000) * 1000
        usd_est = round(cad_price * 0.74, 1)
        is_tax_free = (usd_est <= 150)
        
        all_imgs = [img for c in colors_list for img in c['images']]
        korean_title = build_korean_name(brand, gender, prod_name)
        editorial = generate_editorial(brand, gender, prod_name, korean_title, full_text, len(colors_list))
        
        brand_en_map = {
            "폴로": "Polo Ralph Lauren",
            "노비스": "Nobis",
            "룰루레몬": "Lululemon",
            "코치": "Coach",
            "투미": "Tumi"
        }
        category_map = {
            "폴로": "니트 & 스웨터 / 셔츠",
            "노비스": "테크니컬 럭셔리 파카 & 퍼포먼스 쉘",
            "룰루레몬": "러닝 기어 & 라이프스타일 액세서리",
            "코치": "프리미엄 레더 백 & 캐리올",
            "투미": "방탄 나일론 백팩 & 브리프팩"
        }
        
        products_list.append({
            "id": f"p_{pid_counter:03d}",
            "brand": brand,
            "brand_en": brand_en_map.get(brand, brand),
            "category": category_map.get(brand, "의류 / 잡화"),
            "gender": gender,
            "name": korean_title,
            "original_name": prod_name,
            "cad_price": cad_price,
            "price_krw": f"{krw_price:,}원",
            "price_num": krw_price,
            "usd_est": usd_est,
            "is_tax_free": is_tax_free,
            "tax_badge": "면세 (USD $150 이하)" if is_tax_free else "과세 대상 (DDU 예상세액 부과)",
            "tax_amount_krw": "0원 (면세)" if is_tax_free else f"약 {int(krw_price * 0.23 / 1000) * 1000:,}원",
            "origin": "캐나다 알버타 공식 매장",
            "colors": colors_list,
            "images": all_imgs,
            "image_count": len(all_imgs),
            "editorial": editorial
        })
        pid_counter += 1

# 3. CANADA GOOSE
cg_items = catalog_raw.get('캐나다구스', [])
cg_groups = {}
for it in cg_items:
    d = it['dir']
    parts = d.split('/')
    if len(parts) < 3: continue
    valid_imgs = [f for f in it.get('files', []) if f.lower().endswith(('.jpg','.jpeg','.png','.webp','.avif')) and ':Zone' not in f]
    
    gender = parts[1]
    prod_name = parts[2]
    color_name = parts[-1]
    disc_type = parts[3] if len(parts) >= 5 else ""
    if disc_type and "Disk" in disc_type:
        display_color = f"{color_name} ({disc_type})"
    else:
        display_color = color_name
        
    key = (gender, prod_name)
    if key not in cg_groups:
        cg_groups[key] = {"colors": {}, "txts": []}
        
    if valid_imgs:
        cimgs = [f"assets/brands/{d}/{f}" for f in valid_imgs]
        cg_groups[key]["colors"][display_color] = cimgs
        
    for tf in it.get('files', []):
        if tf.lower().endswith('.txt'):
            txt_val = details_dict.get(f"{d}/{tf}")
            if txt_val and txt_val not in cg_groups[key]["txts"]:
                cg_groups[key]["txts"].append(txt_val)

for (gender, prod_name), pdata in cg_groups.items():
    cmap = pdata["colors"]
    if not cmap: continue
    colors_list = []
    for cname, cimgs in cmap.items():
        colors_list.append({
            "en": cname,
            "kr": translate_color(cname),
            "thumb": cimgs[0],
            "images": cimgs
        })
        
    full_text = "\n\n".join(pdata["txts"])
    cad_price = get_cad_price('캐나다구스', prod_name, full_text)
    krw_price = int(cad_price * 1050 * 1.25 / 1000) * 1000
    usd_est = round(cad_price * 0.74, 1)
    is_tax_free = (usd_est <= 150)
    
    all_imgs = [img for c in colors_list for img in c['images']]
    korean_title = build_korean_name('캐나다구스', gender, prod_name)
    editorial = generate_editorial('캐나다구스', gender, prod_name, korean_title, full_text, len(colors_list))
    
    products_list.append({
        "id": f"p_{pid_counter:03d}",
        "brand": "캐나다구스",
        "brand_en": "Canada Goose",
        "category": "프리미엄 윈터 다운 파카 & 베스트",
        "gender": gender,
        "name": korean_title,
        "original_name": prod_name,
        "cad_price": cad_price,
        "price_krw": f"{krw_price:,}원",
        "price_num": krw_price,
        "usd_est": usd_est,
        "is_tax_free": is_tax_free,
        "tax_badge": "면세 (USD $150 이하)" if is_tax_free else "과세 대상 (DDU 예상세액 부과)",
        "tax_amount_krw": "0원 (면세)" if is_tax_free else f"약 {int(krw_price * 0.23 / 1000) * 1000:,}원",
        "origin": "캐나다 (Made in Canada)",
        "colors": colors_list,
        "images": all_imgs,
        "image_count": len(all_imgs),
        "editorial": editorial
    })
    pid_counter += 1

print(f"Total Consolidated Products Built: {len(products_list)}")

# Write to js/products-data.js
js_code = f"""// RICKY PARENT PROJECT PRODUCTS CATALOG
// Consolidated Products with Real Colors, Tailored Editorial Text & Images
// Total Products: {len(products_list)}
const RICKY_PRODUCTS = {json.dumps(products_list, ensure_ascii=False, indent=2)};
"""

with open("js/products-data.js", "w", encoding="utf-8") as out:
    out.write(js_code)

print("Successfully written to js/products-data.js")
