import json
import re

with open("full_catalog.json", "r", encoding="utf-8") as f:
    catalog_raw = json.load(f)

products = {}

# Brand metadata
BRANDS_META = {
    '아크테릭스': {
        'brand_en': "Arc'teryx",
        'brand_kr': "아크테릭스",
        'category': "아웃도어 / 고어텍스 재킷 & 기능성 웨어",
        'origin': "캐나다 알버타 공식 매장",
        'tagline': "CLIMBING & ALPINE HIGH-PERFORMANCE",
        'brand_story': "캐나다 아크테릭스(Arc'teryx)는 세계 최고의 아웃도어 기술력과 정밀 테일러링으로 타의 추종을 불허하는 기능성과 유려한 미니멀 실루엣을 완성하는 브랜드입니다. 캘거리 공식 매장에서 직접 매입하여 검수 후 안전하게 직배송합니다."
    },
    '폴로': {
        'brand_en': "Polo Ralph Lauren",
        'brand_kr': "폴로 랄프로렌",
        'category': "니트 & 스웨터 / 셔츠",
        'origin': "캐나다 알버타 정식 매입",
        'tagline': "TIMELESS AMERICAN CLASSIC",
        'brand_story': "클래식 아메리칸 헤리티지의 정수, 폴로 랄프로렌. 유행에 흔들리지 않는 케이블 니트 코튼 스웨터와 카디건 라인업을 캐나다 공식 매장에서 100% 정품으로 직접 매입하여 보내드립니다."
    },
    '캐나다구스': {
        'brand_en': "Canada Goose",
        'brand_kr': "캐나다구스",
        'category': "프리미엄 윈터 다운 파카 & 베스트",
        'origin': "캐나다 알버타 공식 매장 (Made in Canada)",
        'tagline': "WARMTH WITHOUT BOUNDARIES",
        'brand_story': "혹독한 북극의 추위도 완벽하게 막아내는 캐나다 헤리티지 프리미엄 다운 파카. 정품 디스크 패치와 풍성한 보온성, 정밀 검수를 거친 공식 매장 정품만 엄선하여 전해드립니다."
    },
    '노비스': {
        'brand_en': "Nobis",
        'brand_kr': "노비스",
        'category': "테크니컬 럭셔리 파카 & 퍼포먼스 쉘",
        'origin': "캐나다 알버타 공식 매장",
        'tagline': "TECHNICAL LUXURY OUTERWEAR",
        'brand_story': "심플하고 단정한 도심 속 럭셔리 실루엣과 완벽한 방풍·방수 퍼포먼스를 결합한 캐나다 프리미엄 테크니컬 아우터 웨어입니다."
    },
    '룰루레몬': {
        'brand_en': "Lululemon",
        'brand_kr': "룰루레몬",
        'category': "러닝 기어 & 라이프스타일 액세서리",
        'origin': "캐나다 밴쿠버 / 알버타 공식 매장",
        'tagline': "ELEVATED EVERYDAY MOVEMENT",
        'brand_story': "캐나다 밴쿠버에서 탄생한 글로벌 프리미엄 라이프스타일 & 러닝 웨어. 감각적인 색채와 초경량 인체공학 설계를 갖춘 정품 컬렉션을 캐나다 공식 매장에서 직매입합니다."
    },
    '코치': {
        'brand_en': "Coach",
        'brand_kr': "코치",
        'category': "프리미엄 레더 백 & 캐리올",
        'origin': "캐나다 알버타 공식 매입",
        'tagline': "MODERN LUXURY LEATHER CRAFT",
        'brand_story': "고급스러운 크링클 레더와 시그니처 캔버스가 어우러진 뉴욕 헤리티지 레더 브랜드. 데일리와 비즈니스를 아우르는 타임리스 캐리올 컬렉션입니다."
    },
    '투미': {
        'brand_en': "Tumi",
        'brand_kr': "투미",
        'category': "방탄 나일론 백팩 & 브리프팩",
        'origin': "캐나다 알버타 정식 매입",
        'tagline': "SUPERIOR VOYAGE & TECH PACK",
        'brand_story': "군용 방탄 나일론(FXT Ballistic) 소재로 압도적인 내구성을 자랑하는 프리미엄 비즈니스 & 트래블 백팩. 이동이 잦은 프로페셔널을 위한 최적의 설계를 갖추고 있습니다."
    }
}

print("Testing grouping logic...")
