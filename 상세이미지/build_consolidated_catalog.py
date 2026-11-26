#!/usr/bin/env python3
import json
import os
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    catalog_raw = json.load(f)

# Helper for Korean color translations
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
    # Arc'teryx color names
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
    # check partial
    for k, v in COLOR_TRANSLATIONS.items():
        if k in norm:
            return v
    # coach material clean
    if "crinkle leather" in norm:
        return "크링클 레더 블랙"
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
    return clean

print("Color translator defined.")
