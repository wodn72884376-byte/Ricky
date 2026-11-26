/**
 * 스마일리키 (SMILEY RICKY) - 네이버 스마트스토어 상세페이지 아우터 프리셋 데이터
 * 톤앤매너: 감성 미니멀 & 베이직 (깔끔하고 정갈한 모던 룩, 29CM/W컨셉 감성)
 */

const OUTER_PRESETS = {
  balmacaan_coat: {
    id: "balmacaan_coat",
    category: "COAT",
    categoryName: "발마칸 코트",
    productName: "미니멀 울 블렌드 래글런 롱 발마칸 코트",
    englishTitle: "MINIMAL WOOL BLEND RAGLAN BALMACAAN COAT",
    subtitle: "과하지 않은 여유로운 실루엣과 유려한 드레이프, 일상의 품격을 높여주는 클래식 아우터",
    season: "2024-25 A/W ESSENTIALS",
    brand: "SMILEY RICKY",
    price: "189,000원",
    salePrice: "148,000원",
    discountRate: "21%",

    // 01. 인트로 감성 카피
    intro: {
      tag: "EDITORIAL NOTE",
      title: "오래도록 옷장에 머무는\n본질에 집중한 실루엣",
      description: "불필요한 디테일은 과감하게 덜어내고, 클래식 발마칸 코트 본연의 유려한 라인과 텍스처에만 집중했습니다. 탄탄한 고밀도 울 블렌드 원사가 주는 묵직한 보온성과 체형을 자연스럽게 커버하는 래글런 슬리브 패턴이 조화를 이루어, 캐주얼한 데일리룩부터 포멀한 포멀웨어까지 어떤 스타일에도 깊이감 있는 룩을 완성합니다."
    },

    // 02. MD'S COMMENT & 3 KEY SELLING POINTS
    mdComment: {
      name: "RICKY MD's COMMENT",
      role: "Outerwear Merchandiser",
      quote: "입자마자 자연스럽게 떨어지는 A라인 실루엣에 반해 전 스탭이 소장한 코트입니다. 목 끝까지 단추를 잠그는 친 스트랩(비죠) 연출부터 내추럴하게 풀어헤친 룩까지, 매일 다른 무드를 연출해 보시기 바랍니다."
    },

    sellingPoints: [
      {
        num: "01",
        title: "밀도 높은 프리미엄 더블 울 블렌드 원사",
        sub: "PREMIUM DOUBLE WOOL BLEND FABRIC",
        desc: "거칠지 않고 매끄러운 터치감을 위해 정밀 방적된 울 70% 블렌드 원단을 사용했습니다. 압축 가공을 거쳐 한겨울 칼바람을 효과적으로 막아주며, 장시간 착용에도 구김과 보풀 발생을 최소화했습니다."
      },
      {
        num: "02",
        title: "어깨 결림 없는 입체 래글런 슬리브 패턴",
        sub: "NATURAL RAGLAN SHOULDER SILHOUETTE",
        desc: "각진 어깨선 대신 유연하게 감싸 내려오는 래글런 패턴을 적용하여, 이너로 도톰한 니트나 자켓을 레이어드해도 둔해 보이지 않고 매끄럽게 흐르는 드롭 실루엣을 선사합니다."
      },
      {
        num: "03",
        title: "투웨이 연출이 가능한 카라 & 비죠(Chin Strap) 디테일",
        sub: "CONVERTIBLE COLLAR WITH CHIN STRAP",
        desc: "평소에는 단정한 턴다운 카라로 편안하게, 한파에는 넥 비죠 스트랩을 채워 미니멀한 하이넥 실루엣으로 연출할 수 있습니다. 스마일리키 시그니처 각인 천연 소뿔 단추로 완성도를 높였습니다."
      }
    ],

    // 03. 착용 체크 차트 (Check Point Chart)
    checkPoints: {
      thickness: "도톰함 (Heavy)",
      thicknessIdx: 3, // 0: 얇음, 1: 보통, 2: 약간 도톰, 3: 도톰함
      seeThrough: "없음 (None)",
      seeThroughIdx: 0, // 0: 없음, 1: 보통, 2: 있음
      elasticity: "약간 있음 (Comfort Stretch)",
      elasticityIdx: 1, // 0: 없음, 1: 약간 있음, 2: 좋음
      touch: "소프트함 (Soft)",
      touchIdx: 0, // 0: 부드러움, 1: 보통, 2: 까슬거림
      lining: "전체 안감 (Full Lining)",
      liningIdx: 2, // 0: 없음, 1: 부분 안감, 2: 전체 안감
      seasonGuide: "늦가을 / 초봄 / 한겨울"
    },

    // 04. 룩북 & 스타일링 가이드
    stylingGuide: {
      title: "DAILY STYLING MOOD",
      desc: "정제된 슬랙스에 더비 슈즈를 매치한 모던 시크 룩부터, 와이드 데님과 볼캡을 믹스매치한 감각적인 시티보이 캐주얼까지 다양하게 즐기실 수 있습니다.",
      modelInfo: "MODEL SPEC : 179cm / 66kg — L Size 착용 (넉넉하고 여유로운 세미오버 실루엣 연출)"
    },

    // 05. 디테일 포인트
    details: [
      {
        num: "01",
        title: "클래식 턴다운 카라 & 히든 버튼 플래킷",
        desc: "첫 번째 단추를 제외한 모든 버튼을 깔끔하게 숨긴 히든 플래킷 구조로 극도의 미니멀리즘을 구현했습니다."
      },
      {
        num: "02",
        title: "은은한 광택의 천연 소뿔 단추",
        desc: "저가 플라스틱이 아닌 스마일리키 오리지널 소뿔 단추를 사용하여 은은한 깊이감과 고급스러운 텍스처를 더했습니다."
      },
      {
        num: "03",
        title: "활동성을 고려한 딥 백 벤트 (Deep Back Vent)",
        desc: "등판 하단에 깊은 트임을 주어 긴 기장감에도 보행 시 불편함이 없으며, 바람에 흩날릴 때 드라마틱한 핏감을 연출합니다."
      },
      {
        num: "04",
        title: "고밀도 정전기 방지 트윌 안감 & 이너 포켓",
        desc: "마찰 정전기를 방지하는 프리미엄 트윌 안감을 전면 적용했으며, 내부 좌우 포켓으로 실용성을 극대화했습니다."
      }
    ],

    // 06. 컬러 라인업
    colors: [
      { name: "OATMEAL MELANGE", krName: "오트밀 멜란지", hex: "#DCD5C9", desc: "차분하고 포근한 웜톤 베이지" },
      { name: "MUTED CHARCOAL", krName: "뮤트 차콜", hex: "#3A3D40", desc: "도시적이고 세련된 딥 그레이" },
      { name: "CLASSIC BLACK", krName: "클래식 블랙", hex: "#171717", desc: "깊이감 있는 시그니처 모던 블랙" }
    ],

    // 07. 실측 사이즈 (단면 cm)
    sizes: {
      headers: ["SIZE", "총장 (Length)", "가슴단면 (Chest)", "화장/소매길이 (Sleeve)", "소매통 (Armhole)"],
      rows: [
        { size: "M (95-100)", length: "114", chest: "62", sleeve: "84", armhole: "28" },
        { size: "L (100-105)", length: "117", chest: "65", sleeve: "86", armhole: "29.5" },
        { size: "XL (105-110)", length: "119", chest: "68", sleeve: "88", armhole: "31" }
      ],
      notice: "* 측정 방식과 위치에 따라 1~2cm 가량의 오차가 발생할 수 있습니다."
    },

    // 스탭 착용 후기
    staffReviews: [
      { staff: "STAFF A (175cm / 62kg, 마른 체형)", size: "M 착용", comment: "이너로 두꺼운 스웨터를 입어도 어깨가 조이지 않고 예쁜 루즈핏으로 떨어집니다." },
      { staff: "STAFF B (180cm / 74kg, 보통 체형)", size: "L 착용", comment: "종아리 중간까지 내려오는 롱한 기장감이 분위기 있고, 보온성이 뛰어나 겨울 내내 입기 좋습니다." },
      { staff: "STAFF C (183cm / 82kg, 체격 있음)", size: "XL 착용", comment: "가슴단면이 여유로워 핏이 무너지지 않고 깔끔하게 떨어져 매우 만족스럽습니다." }
    ],

    // 08. 소재 및 세탁 정보
    productInfo: {
      fabric: "울 70%, 폴리에스터 25%, 기타 섬유 5% / 안감 : 폴리에스터 100%",
      country: "KOREA / 대한민국",
      manufacturer: "스마일리키 협력업체",
      counseling: "네이버 톡톡 or 고객센터 1588-0000"
    },

    laundryGuide: [
      { icon: "fa-solid fa-shirt", title: "드라이클리닝 권장", desc: "고급 울 원단 특성상 형태 보존을 위해 전문 드라이클리닝을 권장합니다." },
      { icon: "fa-solid fa-ban", title: "건조기 사용 금지", desc: "열에 의한 원단 수축 및 변형 위험이 있으니 기계 건조를 삼가 주시기 바랍니다." },
      { icon: "fa-solid fa-wind", title: "통풍 그늘 건조", desc: "직사광선을 피해 통풍이 잘되는 그늘에서 옷걸이에 걸어 보관해 주시기 바랍니다." },
      { icon: "fa-solid fa-spray-can-sparkles", title: "스팀 다림질", desc: "원단 손상을 방지하기 위해 헝겊을 대고 가볍게 스팀 다림질해 주시기 바랍니다." }
    ]
  },

  wool_blazer: {
    id: "wool_blazer",
    category: "JACKET",
    categoryName: "블레이저 자켓",
    productName: "미니멀 세미오버핏 울 블렌드 싱글 자켓",
    englishTitle: "MINIMAL SEMI-OVERFIT WOOL BLEND SINGLE JACKET",
    subtitle: "과함 없는 정제된 테일러링, 어떤 하의와도 조화롭게 어우러지는 모던 에센셜 자켓",
    season: "2024-25 A/W ESSENTIALS",
    brand: "SMILEY RICKY",
    price: "159,000원",
    salePrice: "126,000원",
    discountRate: "20%",

    intro: {
      tag: "EDITORIAL NOTE",
      title: "각 잡힌 포멀함과\n편안한 데일리의 균형",
      description: "어깨를 자연스럽게 살려주는 얇은 고급 숄더패드와 매끄러운 2버튼 노치드 라펠로 테일러드 자켓의 격식은 유지하되, 너무 딱딱하지 않은 세미오버 실루엣을 완성했습니다. 셔츠와 슬랙스뿐만 아니라 캐주얼한 티셔츠, 와이드 데님과 매치해도 이질감 없이 단정한 무드를 자아냅니다."
    },

    mdComment: {
      name: "RICKY MD's COMMENT",
      role: "Outerwear Merchandiser",
      quote: "단추를 풀었을 때 자연스럽게 벌어지는 실루엣과 여유로운 품이 주는 편안함이 압권입니다. 봄, 가을, 간절기는 물론 겨울철 코트 안 이너 자켓으로도 손색없습니다."
    },

    sellingPoints: [
      {
        num: "01",
        title: "탄탄한 밀도감과 구김 복원력을 갖춘 울 테일러링 원단",
        sub: "WRINKLE-RESISTANT WOOL BLEND",
        desc: "장시간 착용하거나 의자에 앉아 있어도 구김이 쉽게 지지 않는 하이 트위스트 울 블렌드 원사를 사용했습니다. 매끄러운 표면감과 차르르 흐르는 무게감이 룩을 고급스럽게 살려줍니다."
      },
      {
        num: "02",
        title: "체형을 커버해주는 마이크로 패드 세미오버핏",
        sub: "SUBTLE SHOULDER PAD & RELAXED FIT",
        desc: "과한 어깨 패드 대신 0.5cm 초경량 압축 패드를 내장하여 어깨선이 처지지 않고 직각 어깨처럼 단정하게 정돈되며, 허리 라인을 파지 않은 일자 핏으로 편안함을 극대화했습니다."
      },
      {
        num: "03",
        title: "군더더기 없는 웰트 플랩 포켓 & 리얼 버튼 슬리브",
        sub: "PREMIUM TAILORED FINISH & DETAILS",
        desc: "소매 끝단에 실제 오픈 가능한 리얼 버튼을 적용하여 롤업 연출이 가능하며, 웰트 플랩 포켓은 취향에 따라 플랩을 넣어 웰트 포켓으로도 연출할 수 있습니다."
      }
    ],

    checkPoints: {
      thickness: "보통 (Standard)",
      thicknessIdx: 1,
      seeThrough: "없음 (None)",
      seeThroughIdx: 0,
      elasticity: "약간 있음 (Comfort Stretch)",
      elasticityIdx: 1,
      touch: "매끄러움 (Smooth)",
      touchIdx: 0,
      lining: "전체 안감 (Full Lining)",
      liningIdx: 2,
      seasonGuide: "봄 / 가을 / 간절기 / 초겨울"
    },

    stylingGuide: {
      title: "DAILY STYLING MOOD",
      desc: "이너로 얇은 터틀넥 니트와 동색 슬랙스를 매치하여 세련된 톤온톤 셋업 무드를 연출하거나, 캐주얼한 스웻팬츠 위에 툭 걸쳐 위트 있는 믹스매치 룩을 연출해 보시기 바랍니다.",
      modelInfo: "MODEL SPEC : 180cm / 68kg — L Size 착용 (어깨와 품이 자연스럽게 여유로운 핏)"
    },

    details: [
      {
        num: "01",
        title: "단정한 노치드 라펠 & V존 밸런스",
        desc: "너무 깊지도 얕지도 않은 최적의 V존 깊이로 이너와의 레이어드가 가장 멋스럽게 돋보입니다."
      },
      {
        num: "02",
        title: "스마일리키 로고 각인 소뿔 2버튼",
        desc: "절제된 미니멀 디자인에 자연스러운 마블 패턴의 소뿔 단추로 고급스러운 포인트를 부여했습니다."
      },
      {
        num: "03",
        title: "오픈 가능한 4버튼 리얼 슬리브",
        desc: "소매 단추를 가볍게 풀어 이너 셔츠나 시계를 살짝 노출시키는 감각적인 스타일링이 가능합니다."
      },
      {
        num: "04",
        title: "사이드 벤트 (Side Double Vent)",
        desc: "양쪽 트임 구조로 주머니에 손을 넣었을 때 자켓 앞단이 구겨지거나 들뜨지 않고 단정합니다."
      }
    ],

    colors: [
      { name: "CLASSIC BLACK", krName: "클래식 블랙", hex: "#151515", desc: "시크하고 실패 없는 필수 베이직 블랙" },
      { name: "TAUPE GREY", krName: "토프 그레이", hex: "#6E6B65", desc: "감성적인 오묘한 톤의 뮤트 브라운 그레이" },
      { name: "NAVY BLUE", krName: "딥 네이비", hex: "#1C2430", desc: "신뢰감 있고 단정한 클래식 네이비" }
    ],

    sizes: {
      headers: ["SIZE", "총장 (Length)", "어깨너비 (Shoulder)", "가슴단면 (Chest)", "소매길이 (Sleeve)"],
      rows: [
        { size: "M (95-100)", length: "74", shoulder: "48", chest: "56", sleeve: "62.5" },
        { size: "L (100-105)", length: "76", shoulder: "50", chest: "58.5", sleeve: "63.5" },
        { size: "XL (105-110)", length: "78", shoulder: "52", chest: "61", sleeve: "64.5" }
      ],
      notice: "* 측정 방식과 위치에 따라 1~2cm 가량의 오차가 발생할 수 있습니다."
    },

    staffReviews: [
      { staff: "STAFF A (173cm / 60kg, 슬림 체형)", size: "M 착용", comment: "어깨선이 자연스럽게 잡히면서 너무 크지 않은 트렌디한 세미오버핏이 나옵니다." },
      { staff: "STAFF B (178cm / 70kg, 보통 체형)", size: "L 착용", comment: "이너로 셔츠나 얇은 니트를 입었을 때 암홀과 가슴품이 딱 편안하고 좋습니다." },
      { staff: "STAFF C (182cm / 78kg, 어깨 넓음)", size: "XL 착용", comment: "자켓 기장이 힙을 적당히 덮어주어 비율이 좋아 보이고 어깨 결림이 전혀 없습니다." }
    ],

    productInfo: {
      fabric: "울 50%, 레이온 30%, 폴리에스터 18%, 스판 2% / 안감 : 폴리에스터 100%",
      country: "KOREA / 대한민국",
      manufacturer: "스마일리키 협력업체",
      counseling: "네이버 톡톡 or 고객센터 1588-0000"
    },

    laundryGuide: [
      { icon: "fa-solid fa-shirt", title: "드라이클리닝 권장", desc: "자켓의 테일러링 형태 보존을 위해 반드시 드라이클리닝을 권장합니다." },
      { icon: "fa-solid fa-ban", title: "물세탁 및 건조기 금지", desc: "형태 뒤틀림 및 패드 손상이 발생할 수 있어 물세탁을 피하시기 바랍니다." },
      { icon: "fa-solid fa-wind", title: "옷걸이 보관", desc: "어깨 패드가 무너지지 않도록 도톰한 수트 전용 옷걸이에 걸어 보관해 주시기 바랍니다." },
      { icon: "fa-solid fa-spray-can-sparkles", title: "스팀 다림질", desc: "직접 열 다림질을 피하고 스팀으로 가볍게 결을 정돈해 주시기 바랍니다." }
    ]
  },

  short_puffer: {
    id: "short_puffer",
    category: "PUFFER",
    categoryName: "숏패딩 다운",
    productName: "미니멀 매트 하이넥 프리미엄 덕다운 숏패딩",
    englishTitle: "MINIMAL MATTE HIGH-NECK DUCK DOWN SHORT PUFFER",
    subtitle: "은은한 매트 텍스처와 프리미엄 덕다운 80:20의 극강의 보온성, 가볍고 따뜻한 윈터 에센셜",
    season: "2024-25 A/W ESSENTIALS",
    brand: "SMILEY RICKY",
    price: "219,000원",
    salePrice: "169,000원",
    discountRate: "22%",

    intro: {
      tag: "EDITORIAL NOTE",
      title: "군더더기 없는 볼륨감,\n겨울을 감싸는 포근한 온도",
      description: "반짝이는 유광 패딩의 부담스러움을 덜고, 차분하고 고급스러운 매트 피니시 나일론 쉘을 적용했습니다. 솜털 80 : 깃털 20 비율의 프리미엄 덕다운을 풍성하게 충전하여 영하의 칼바람에도 끄떡없는 보온성을 선사하며, 과하지 않은 볼륨감과 밑단 스트링으로 트렌디한 크롭 실루엣을 자유롭게 연출할 수 있습니다."
    },

    mdComment: {
      name: "RICKY MD's COMMENT",
      role: "Outerwear Merchandiser",
      quote: "무겁고 둔한 패딩에 지치셨다면 이 패딩을 추천합니다. 가벼운 중량감 대비 극강의 필파워로 몸을 폭 감싸주는 포근함이 남다릅니다. 목을 감싸주는 하이넥 디자인 덕분에 머플러가 따로 필요 없습니다."
    },

    sellingPoints: [
      {
        num: "01",
        title: "프리미엄 덕다운 80:20 & 650+ 필파워 충전",
        sub: "PREMIUM DUCK DOWN (DOWN 80% : FEATHER 20%)",
        desc: "엄격한 친환경 RDS 인증을 획득한 고품질 덕다운을 아낌없이 채워 넣었습니다. 뛰어난 복원력과 높은 공기층 형성으로 입는 순간 몸을 따뜻하게 데워줍니다."
      },
      {
        num: "02",
        title: "털 빠짐 방지 다운프루프(Down-Proof) 4레이어 가공",
        sub: "4-LAYER DOWN-PROOF LINING SYSTEM",
        desc: "겉감과 안감 사이에 얇고 조밀한 다운백을 이중으로 덧댄 4중 구조 설계를 적용하여 깃털 빠짐 현상을 획기적으로 차단했습니다."
      },
      {
        num: "03",
        title: "바람을 완벽 차단하는 하이넥 & 밑단 엘라스틱 스트링",
        sub: "HIGH-NECK WIND-STOPPER & HEM STRING",
        desc: "넥라인 안쪽에는 부드러운 기모 플리스를 덧대어 차가운 닿는 감촉을 없앴으며, 밑단 스트링 스토퍼를 조여 볼륨감 있는 벌룬 핏 연출이 가능합니다."
      }
    ],

    checkPoints: {
      thickness: "도톰함 (Heavy Puffer)",
      thicknessIdx: 3,
      seeThrough: "없음 (None)",
      seeThroughIdx: 0,
      elasticity: "없음 (Non-Stretch)",
      elasticityIdx: 0,
      touch: "매트하고 부드러움 (Matte Touch)",
      touchIdx: 0,
      lining: "다운프루프 안감 (Down Proof)",
      liningIdx: 2,
      seasonGuide: "초겨울 / 한겨울 (영하 날씨 최적)"
    },

    stylingGuide: {
      title: "DAILY STYLING MOOD",
      desc: "이너로 깔끔한 후드티나 스웨트셔츠와 함께 스트릿 캐주얼로 입거나, 슬랙스와 니트 위에 단정하게 걸쳐 세련된 윈터 미니멀 룩으로 완성해 보시기 바랍니다.",
      modelInfo: "MODEL SPEC : 178cm / 65kg — L Size 착용 (풍성하고 트렌디한 벌룬 실루엣)"
    },

    details: [
      {
        num: "01",
        title: "부드러운 마이크로 플리스 하이넥 칼라",
        desc: "지퍼를 끝까지 올렸을 때 턱에 닿는 지퍼 가드와 목 안쪽 기모 플리스로 포근한 착용감을 제공합니다."
      },
      {
        num: "02",
        title: "견고한 2-WAY YKK 비슬론 지퍼 & 마그네틱 플래킷",
        desc: "위아래로 자유롭게 여닫을 수 있는 투웨이 지퍼와 깔끔한 히든 스냅으로 바람길을 완벽히 차단합니다."
      },
      {
        num: "03",
        title: "히든 밴딩 소매 & 벨크로 핏 조절",
        desc: "손목 안쪽에 탄탄한 시보리 밴딩을 내장하여 외부 찬 공기 유입을 원천 방지합니다."
      },
      {
        num: "04",
        title: "양쪽 밑단 듀얼 스트링 & 스토퍼",
        desc: "밑단 양쪽의 스토퍼를 조여 취향에 따라 숏한 기장감과 트렌디한 벌룬 실루엣을 완성할 수 있습니다."
      }
    ],

    colors: [
      { name: "MATTE BLACK", krName: "매트 블랙", hex: "#181818", desc: "빛반사 없이 깔끔한 올블랙 피니시" },
      { name: "FOG GREY", krName: "포그 그레이", hex: "#A5A9A7", desc: "차분하고 몽환적인 감성 밝은 그레이" },
      { name: "DEEP OLIVE", krName: "딥 올리브", hex: "#3D4238", desc: "자연스럽고 깊이감 있는 어스 컬러" }
    ],

    sizes: {
      headers: ["SIZE", "총장 (Length)", "어깨너비 (Shoulder)", "가슴단면 (Chest)", "소매길이 (Sleeve)"],
      rows: [
        { size: "M (95-100)", length: "66", shoulder: "53", chest: "64", sleeve: "62" },
        { size: "L (100-105)", length: "68", shoulder: "55", chest: "67", sleeve: "63.5" },
        { size: "XL (105-110)", length: "70", shoulder: "57", chest: "70", sleeve: "65" }
      ],
      notice: "* 깃털 충전량에 따라 단면 측정 시 1~2cm 가량 차이가 있을 수 있습니다."
    },

    staffReviews: [
      { staff: "STAFF A (174cm / 63kg)", size: "M 착용", comment: "기장감이 골반 라인에 딱 떨어져 다리가 길어 보이고 밑단 조였을 때 핏이 정말 예쁩니다." },
      { staff: "STAFF B (179cm / 72kg)", size: "L 착용", comment: "이너로 두꺼운 기모 후드를 입어도 편안하고, 바람이 전혀 들어오지 않아 한겨울도 거뜬합니다." },
      { staff: "STAFF C (183cm / 80kg)", size: "XL 착용", comment: "패딩 특유의 뚱뚱한 핏이 아니라 매트하고 세련된 미니멀 볼륨이라 매일 손이 갑니다." }
    ],

    productInfo: {
      fabric: "겉감: 나일론 100% (고밀도 매트 타슬란) / 충전재: 덕다운 80%, 페더 20% / 안감: 폴리에스터 100%",
      country: "KOREA / 대한민국",
      manufacturer: "스마일리키 협력업체",
      counseling: "네이버 톡톡 or 고객센터 1588-0000"
    },

    laundryGuide: [
      { icon: "fa-solid fa-hand-holding-droplet", title: "미온수 손세탁 / 다운 전문 세탁", desc: "다운 전용 중성세제로 30도 미온수에서 가볍게 손세탁하거나 다운 전문 세탁을 권장합니다." },
      { icon: "fa-solid fa-ban", title: "표백제 및 일반 드라이 금지", desc: "일반 드라이클리닝은 다운 오일(유분)을 손상시킬 수 있으니 다운 전용 세탁을 이용해 주시기 바랍니다." },
      { icon: "fa-solid fa-wind", title: "뉘어서 건조 후 털기", desc: "건조 시 옷걸이에 걸지 말고 평평하게 뉘어서 건조한 후, 가볍게 두드려 주시면 볼륨감이 되살아납니다." },
      { icon: "fa-solid fa-shield-halved", title: "압축 보관 금지", desc: "보온성 유지를 위해 압축팩 대신 통풍이 잘되는 부직포 커버에 넣어 보관해 주시기 바랍니다." }
    ]
  },

  work_blouson: {
    id: "work_blouson",
    category: "BLOUSON",
    categoryName: "집업 워크 자켓",
    productName: "미니멀 코튼 트윌 투웨이 집업 워크 블루종",
    englishTitle: "MINIMAL COTTON TWILL 2-WAY ZIP WORK BLOUSON",
    subtitle: "탄탄한 10수 코튼 트윌과 투웨이 지퍼, 현대적으로 재해석한 감각적인 워크웨어 자켓",
    season: "2024-25 A/W ESSENTIALS",
    brand: "SMILEY RICKY",
    price: "139,000원",
    salePrice: "109,000원",
    discountRate: "21%",

    intro: {
      tag: "EDITORIAL NOTE",
      title: "단단한 내구성과\n단정한 실루엣의 조화",
      description: "클래식 워크 자켓의 거친 무드는 정돈하고, 스마일리키만의 정갈한 미니멀 터치를 입혔습니다. 탄탄한 10수 고밀도 코튼 트윌 원단을 사용하여 옷의 태가 무너지지 않고 칼각으로 떨어지며, 2웨이 지퍼 디테일로 다양한 이너 레이어링과 감각적인 실루엣 변주를 가능케 합니다."
    },

    mdComment: {
      name: "RICKY MD's COMMENT",
      role: "Outerwear Merchandiser",
      quote: "단품으로 입었을 때 가장 멋스러운 아우터입니다. 과하지 않은 카라 디자인과 사이드 포켓의 각도까지 섬세하게 계산되어, 편안한 데일리 룩부터 감각적인 스트릿 웨어까지 폭넓게 소화합니다."
    },

    sellingPoints: [
      {
        num: "01",
        title: "탄탄한 10수 고밀도 프리미엄 코튼 트윌 원단",
        sub: "HEAVY-DUTY 10S COTTON TWILL",
        desc: "워싱 공정을 거쳐 자연스러운 텍스처를 구현하면서도, 세탁 후 수축이나 변형이 거의 없도록 단단하게 짜여진 프리미엄 원단을 사용했습니다."
      },
      {
        num: "02",
        title: "유려한 실루엣을 완성하는 2-WAY YKK 지퍼",
        sub: "VERSATILE 2-WAY ZIPPER STYLING",
        desc: "하단 지퍼를 살짝 올려 A라인 실루엣을 연출하거나 이너를 감각적으로 노출시키는 등, 지퍼 하나로 다채로운 아웃핏을 완성할 수 있습니다."
      },
      {
        num: "03",
        title: "활동성을 더해주는 등판 액션 플리츠(Action Pleats)",
        sub: "ERGONOMIC ACTION PLEATS BACK",
        desc: "등판 양 사이드에 입체 주름(액션 플리츠)을 설계하여 운전하거나 팔을 움직일 때 당김 없이 극도의 편안함을 선사합니다."
      }
    ],

    checkPoints: {
      thickness: "도톰함 (Heavy Cotton)",
      thicknessIdx: 3,
      seeThrough: "없음 (None)",
      seeThroughIdx: 0,
      elasticity: "약간 있음 (Comfort)",
      elasticityIdx: 1,
      touch: "탄탄함 (Firm)",
      touchIdx: 1,
      lining: "안감 있음 (Half Lining)",
      liningIdx: 1,
      seasonGuide: "봄 / 가을 / 간절기"
    },

    stylingGuide: {
      title: "DAILY STYLING MOOD",
      desc: "이너로 화이트 티셔츠를 살짝 빼입고 와이드 카고 팬츠나 생지 데님을 매치하면 군더더기 없는 미니멀 워크웨어 룩이 완성됩니다.",
      modelInfo: "MODEL SPEC : 181cm / 67kg — L Size 착용 (어깨 드롭과 넉넉한 품의 트렌디 핏)"
    },

    details: [
      {
        num: "01",
        title: "단정한 플랫 카라 디자인",
        desc: "적당한 크기의 카라에 꼼꼼한 더블 스티치를 더해 카라가 들뜨지 않고 단정하게 안착됩니다."
      },
      {
        num: "02",
        title: "매트 실버 하이엔드 2-WAY 지퍼",
        desc: "부드러운 슬라이딩감과 변색 없는 고급 도금의 메탈 지퍼로 완성도를 한층 끌어올렸습니다."
      },
      {
        num: "03",
        title: "손을 넣기 편한 사선 웰트 사이드 포켓",
        desc: "자연스러운 손 위치를 고려한 인체공학적 각도의 포켓 설계와 꼼꼼한 바택 보강 봉제."
      },
      {
        num: "04",
        title: "등판 입체 액션 플리츠 & 밑단 사이드 탭",
        desc: "등판의 입체 트임으로 활동성을 극대화하고 밑단 사이드 버튼 탭으로 밑단 둘레 조절이 가능합니다."
      }
    ],

    colors: [
      { name: "WASHED BLACK", krName: "워시드 블랙", hex: "#222222", desc: "자연스러운 페이딩 감성의 빈티지 블랙" },
      { name: "LIGHT BEIGE", krName: "라이트 베이지", hex: "#D8D0C3", desc: "화사하고 미니멀한 샌드 베이지" },
      { name: "DIRTY KHAKI", krName: "더티 카키", hex: "#4B4C41", desc: "워크웨어 감성을 살린 깊은 밀리터리 카키" }
    ],

    sizes: {
      headers: ["SIZE", "총장 (Length)", "어깨너비 (Shoulder)", "가슴단면 (Chest)", "소매길이 (Sleeve)"],
      rows: [
        { size: "M (95-100)", length: "65", shoulder: "52", chest: "60", sleeve: "61" },
        { size: "L (100-105)", length: "67", shoulder: "54", chest: "62.5", sleeve: "62.5" },
        { size: "XL (105-110)", length: "69", shoulder: "56", chest: "65", sleeve: "64" }
      ],
      notice: "* 워싱 가공 특성상 제품별 1~2cm의 미세한 차이가 발생할 수 있습니다."
    },

    staffReviews: [
      { staff: "STAFF A (172cm / 61kg)", size: "M 착용", comment: "기장이 길지 않아 다리가 길어 보이고 원단이 힘이 있어 각이 정말 예쁘게 잡힙니다." },
      { staff: "STAFF B (177cm / 68kg)", size: "L 착용", comment: "투웨이 지퍼를 살짝 열어 티셔츠를 드러내 입었을 때 실루엣이 가장 멋집니다." },
      { staff: "STAFF C (182cm / 76kg)", size: "XL 착용", comment: "등판 액션 플리츠 덕분에 어깨가 넓은 편인데도 움직임이 너무 편안합니다." }
    ],

    productInfo: {
      fabric: "코튼 100% (10수 헤비 코튼 트윌) / 부분 안감: 코튼 100%",
      country: "KOREA / 대한민국",
      manufacturer: "스마일리키 협력업체",
      counseling: "네이버 톡톡 or 고객센터 1588-0000"
    },

    laundryGuide: [
      { icon: "fa-solid fa-water", title: "단독 찬물 세탁", desc: "이염 방지를 위해 첫 1~2회 세탁은 단독 찬물 세탁 또는 중성세제 세탁을 권장합니다." },
      { icon: "fa-solid fa-ban", title: "건조기 사용 금지", desc: "코튼 100% 원단 수축을 방지하기 위해 자연 건조를 권장합니다." },
      { icon: "fa-solid fa-wind", title: "그늘 건조", desc: "탈수 후 옷걸이에 걸어 형태를 잡아준 뒤 그늘에서 건조해 주시기 바랍니다." },
      { icon: "fa-solid fa-iron", title: "중온 다림질", desc: "구김이 생겼을 경우 140~160도 중온에서 다림질해 주시기 바랍니다." }
    ]
  }
};
