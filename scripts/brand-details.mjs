/**
 * 아크테릭스 외 브랜드의 공식몰 상품 상세 → 화면용 `details` (설명 · 핏 · 그룹).
 *
 * 원본은 상품 폴더의 `details.txt` 다 — 공식몰 PDP 의 `Details` / `HIGHLIGHTS` 를 사람이
 * 옮겨 둔 것이라 브랜드마다 모양이 다르다. 여기서 브랜드별로 나눠 읽는다.
 *
 * ## 번역은 문장 사전이다 (scripts/arcteryx-ko.mjs 와 같은 이유)
 * 상품 설명은 표시광고의 대상이라 단어 치환으로 어순을 무너뜨릴 수 없다.
 * 사전에 없는 문장은 **영문 그대로** 내보내고 경고한다 — 지어낸 한국어보다 낫다.
 * 고유명사와 원단 이름(Arctic Tech®, Power Stretch®, CORDURA®, PrimaLoft)은 옮기지 않는다.
 *
 * ## 싣지 않는 것
 * - 소재·혼용률·세탁 문장 — 상품정보제공고시(material · care)가 이미 보여준다. 두 번 쓰면 어긋난다.
 * - `Imported` · `ORIGIN` — 원산지는 고시 한 곳에서만 말한다 (규칙 5).
 * - 스타일 번호, 가격, 리뷰 위젯 잔해(`Overall Fit` …), Better Cotton 안내문.
 *
 * 문장 종결은 `~합니다` 다 (.omd/preferences.md #20). 목록 항목은 명사구로 둔다.
 */

const norm = (s) =>
  s
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

// ── 설명 문단 ─────────────────────────────────────────────────────

const DESC_KO = {
  // 캐나다구스
  'The Chilliwack Fleece Bomber is cozy and breathable, crafted from Kind Fleece—our next generation of fleece. It features the adjustable snorkel hood from our Chilliwack Parka and an intentionally relaxed fit.':
    'Chilliwack 플리스 봄버는 캐나다구스의 차세대 플리스인 Kind Fleece로 만들어 포근하고 통기성이 좋습니다. Chilliwack 파카의 조절식 스노클 후드를 그대로 가져왔고, 일부러 여유 있게 재단했습니다.',
  'The Expedition Parka was originally created in the \'80s for scientists working in McMurdo Station, Antarctica. Whether your next journey is through a frozen urban landscape or across uncharted ice fields, this parka provides performance that is proven at the South Pole each year by the National Science Foundation division of Polar Research. Crafted from Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection.':
    'Expedition 파카는 1980년대 남극 맥머도 기지에서 일하는 과학자들을 위해 처음 만들어졌습니다. 얼어붙은 도시를 지나든 미지의 빙원을 건너든, 미국 국립과학재단 극지연구부가 해마다 남극점에서 검증하는 성능을 그대로 갖췄습니다. 캐나다구스의 역사와 함께해 온 Arctic Tech® 원단으로 만들어 추위를 최대한 막아 줍니다.',
  'Warm and windproof, the Lodge Jacket is perfect for mild winter days or cooler spring and fall evenings. Its ability to be packed neatly into its own inner pocket is ideal for backcountry activities':
    '따뜻하고 바람을 막아 주는 Lodge 재킷은 포근한 겨울날이나 쌀쌀한 봄·가을 저녁에 입기 좋습니다. 안쪽 포켓에 깔끔하게 접어 넣을 수 있어 백컨트리 활동에 알맞습니다.',
  'The Matawin Knit Crew is made from Extrafine Merino Wool, a delicate yarn with a refined texture, spun in Italy. This delicate knit features bold sports stripes and a fine fibre structure, for indulgent comfort that balances with easy wearability.':
    'Matawin 니트 크루는 이탈리아에서 방적한 섬세하고 결이 고운 실, Extrafine Merino Wool로 만들었습니다. 선명한 스포츠 스트라이프와 촘촘한 섬유 조직이 특징이며, 부드러운 착용감과 편하게 입을 수 있는 실용성을 함께 갖췄습니다.',
  'The Grandview Cropped Jacket is crafted in Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. Featuring an intentionally cropped fit and high collar.':
    'Grandview 크롭 재킷은 캐나다구스의 역사와 함께해 온 Arctic Tech® 원단으로 만들어 추위를 최대한 막아 줍니다. 일부러 짧게 재단한 기장과 높은 칼라가 특징입니다.',
  'The Louise Parka is made from Arctic Tech®, a heritage-inspired textile that\'s durable with a water-repellant finish. Designed with our signature snorkel hood for an added barrier against the elements.':
    'Louise 파카는 캐나다구스의 유산에서 출발한 원단, Arctic Tech®로 만들어 튼튼하고 발수 마감이 되어 있습니다. 시그니처 스노클 후드가 바람과 눈을 한 번 더 막아 줍니다.',
  'The Simcoe Zip Up Fleece Jacket is crafted from 2-Layer Kind High Pile Fleece and designed with cocooned comfort in mind. Featuring an oversized fit and hip-length silhouette, it is finished with dropped shoulders and a high collar for a relaxed, cozy feel. An interior drawcord at the waist allows you to adjust the shape and styling.':
    'Simcoe 집업 플리스 재킷은 2-Layer Kind High Pile Fleece로 만들어 몸을 감싸는 듯한 편안함을 생각하고 디자인했습니다. 오버사이즈 핏과 엉덩이를 덮는 기장에 드롭 숄더와 높은 칼라를 더해 여유롭고 포근하게 입을 수 있습니다. 허리 안쪽의 드로코드로 실루엣과 스타일을 조절할 수 있습니다.',
  'The Soren Fleece Vest is made from Wool Sherpa. With a soft finish, it features an adjustable hem for a customizable fit.':
    'Soren 플리스 베스트는 Wool Sherpa로 만들었습니다. 부드러운 마감에 밑단을 조절할 수 있어 원하는 핏으로 입을 수 있습니다.',
  "The Kid's Crofton Hoodie is crafted from Recycled Feather Light Ripstop Shiny for water-repellent, wind-resistant protection. Crafted with sleek, low-bulk reflective Power Stretch® cuffs and double-stripe reflective details at the back of the jacket for visibility.":
    '키즈 Crofton 후디는 Recycled Feather Light Ripstop Shiny 원단으로 만들어 발수·방풍 기능을 갖췄습니다. 부피감 없이 매끈한 반사 Power Stretch® 커프스와 등판의 더블 스트라이프 반사 디테일로 어두운 곳에서도 잘 보입니다.',
  'Playground snowfalls are no match for our Snowy Owl Parka, a winter-ready layer that provides essential warmth. This made-for-play design has updated features like streamlined hood and interior details, and CORDURA® reinforced cuffs. The additional fabric in the sleeves lets the parka grow with your mini adventurer, and convenient glove hooks prevent mittens from being misplaced.':
    '놀이터에 쌓인 눈도 Snowy Owl 파카라면 걱정 없습니다. 겨울에 꼭 필요한 보온을 주는 아우터입니다. 마음껏 뛰어놀 수 있게 디자인했고, 후드와 안쪽 디테일을 간결하게 다듬고 CORDURA® 보강 커프스를 더했습니다. 소매에 여유 원단이 있어 아이가 자라는 만큼 늘려 입을 수 있고, 장갑 고리가 있어 장갑을 잃어버리지 않습니다.',
  'The Vanier Vest takes distinct design cues from our adult-sized Freestyle Vest. A classic transitional layer, it combines the high-performance durability of our iconic Arctic Tech® fabric with the essential warmth of lightweight down. Featuring reflective tape across the back collar for added visibility in low light.':
    'Vanier 베스트는 성인용 Freestyle 베스트의 디자인을 이어받았습니다. 환절기에 입기 좋은 클래식 레이어로, 캐나다구스를 대표하는 Arctic Tech® 원단의 내구성과 가벼운 다운의 보온을 함께 갖췄습니다. 뒷깃을 가로지르는 반사 테이프로 어두운 곳에서도 잘 보입니다.',
  'Developed for scientists working in Antarctica, this is the youth version of the Expedition Parka. Updated with streamlined hood details and added reflectivity across the back, this parka has a down-filled hood and brushed tricot chin guard for vital elemental protection and added warmth for comfortable wear.':
    '남극에서 일하는 과학자들을 위해 개발한 Expedition 파카의 유스 버전입니다. 후드 디테일을 간결하게 다듬고 등판에 반사 소재를 더했습니다. 다운을 채운 후드와 기모 트리코 친가드가 추위를 막고 보온을 더해 편안하게 입을 수 있습니다.',
  'Designed with a longer fit for added protection from cold and wind, our Juniper Parka offers exceptional warmth on the chilliest days. Fleece-lined pockets keep hands warm against cold winds. Updated hood details with fleece lined skirt gives a soft-to-the-touch feel around the face.':
    '기장을 길게 디자인해 추위와 바람을 더 잘 막는 Juniper 파카는 가장 추운 날에도 뛰어난 보온을 줍니다. 플리스 안감 포켓이 찬 바람 속에서도 손을 따뜻하게 지켜 줍니다. 후드 안쪽에 플리스 안감 스커트를 대 얼굴 주변에 부드럽게 닿습니다.',
  'The Logan Parka is a high-performance jacket that holds warmth in the harshest conditions. Additional fabric extends in the sleeves, so your parka will grow with your child.':
    'Logan 파카는 혹독한 환경에서도 보온을 지키는 고기능 재킷입니다. 소매에 여유 원단이 있어 아이가 자라는 만큼 늘려 입을 수 있습니다.',
  'The Crofton Vest is a lightweight style that packs into itself for easy travel. This version of the Crofton is crafted from Recycled EnduraLuxe for water-repellent protection and abrasion resistance. It features tricot-lined zippered hand pockets.':
    'Crofton 베스트는 자기 포켓 안에 접어 넣을 수 있어 여행에 가져가기 좋은 경량 스타일입니다. 이 버전은 Recycled EnduraLuxe 원단으로 만들어 발수와 내마모성을 갖췄습니다. 트리코 안감을 댄 지퍼 손 포켓이 있습니다.',
  "The Freestyle Crew Vest is crafted from Recycled Organic Arctic Tech®, a fabric that is rooted in heritage within the Canada Goose story. Designed with intention to protect you in all of nature's conditions. Dry to the touch, this durable fabric with a water-repellent finish is an easy option for coverage in unpredictable weather.":
    'Freestyle Crew 베스트는 캐나다구스의 역사와 함께해 온 Recycled Organic Arctic Tech® 원단으로 만들었습니다. 어떤 자연환경에서도 몸을 보호하도록 설계했습니다. 만졌을 때 보송하고 발수 마감을 한 튼튼한 원단이라 날씨를 가늠하기 어려운 날 가볍게 걸치기 좋습니다.',
  "Take on unpredictable weather conditions with a classic, quilt-through vest that offers enduring warmth where it's needed most. Crafted with a protective, hi-low hem and a standing collar, it shields against high winds.":
    '변덕스러운 날씨에 대비하는 클래식 퀼팅 베스트로, 가장 필요한 곳에 오래가는 보온을 줍니다. 뒤가 더 긴 밑단과 스탠드 칼라가 강한 바람을 막아 줍니다.',
  'The Langford Parka is crafted from Recycled Organic Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. With a sleek exterior, this style has ample pocket storage—four on the front and three inside. Nodding to the silhouette of our 2011 Chateau Parka, the Langford has a slightly longer length and hidden snaps on the placket.':
    'Langford 파카는 캐나다구스의 역사와 함께해 온 Recycled Organic Arctic Tech® 원단으로 만들어 추위를 최대한 막아 줍니다. 겉모습은 깔끔하면서도 앞쪽 4개, 안쪽 3개의 넉넉한 포켓을 갖췄습니다. 2011년 Chateau 파카의 실루엣을 이어받아 기장이 조금 더 길고 플래킷에 히든 스냅이 있습니다.',
  'Warm and windproof but compressing to almost nothing, the Lodge Hoodie is ideal for backcountry activities and lightweight packing. The full feature hood, drop down tail and extra nylon ripstop shell provide further protections, helping to keep valuable body heat in.':
    '따뜻하고 바람을 막아 주면서도 아주 작게 압축되는 Lodge 후디는 백컨트리 활동과 가벼운 짐 꾸리기에 알맞습니다. 기능을 모두 갖춘 후드, 뒤가 더 긴 밑단, 나일론 립스탑 겉감이 체온을 지켜 줍니다.',
  'The MacMillan Parka is updated with streamlined hood details, added backpack straps and two additional interior pockets. This hip-length parka pairs great warmth with stylized features including a quilt-through design and a curved hemline. The MacMillan Parka provides fundamental protection regardless of the weather.':
    'MacMillan 파카는 후드 디테일을 간결하게 다듬고 백팩 스트랩과 안쪽 포켓 2개를 더했습니다. 엉덩이를 덮는 기장에 뛰어난 보온을 갖췄고, 퀼팅 디자인과 곡선 밑단이 스타일을 더합니다. 날씨와 상관없이 든든하게 막아 줍니다.',
  "The Murray Parka is crafted from our signature Recycled Organic Arctic Tech®, a durable fabric that's core to our heritage. With an intentionally relaxed fit for effortless layering and ample pockets for ensuring your essentials are in easy reach.":
    'Murray 파카는 캐나다구스의 유산을 대표하는 튼튼한 원단, Recycled Organic Arctic Tech®로 만들었습니다. 일부러 여유 있게 재단해 겹쳐 입기 쉽고, 넉넉한 포켓에 소지품을 꺼내기 쉽게 넣어 둘 수 있습니다.',
  'The Wyndham Parka is crafted from our signature Recycled Organic Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. Featuring double-stacked zippered pockets for maximum storage while keeping a sleek exterior.':
    'Wyndham 파카는 캐나다구스의 역사와 함께해 온 Recycled Organic Arctic Tech® 원단으로 만들어 추위를 최대한 막아 줍니다. 위아래로 겹친 지퍼 포켓이 수납을 넉넉하게 하면서도 겉모습은 깔끔하게 유지합니다.',
  'The Freestyle Vest is crafted in our signature Recycled Organic Arctic Tech® for a dry touch, water-repellent finish. It features a slightly longer back hem for added coverage and brushed tricot lining at the collar for softness around the face.':
    'Freestyle 베스트는 캐나다구스 시그니처 원단인 Recycled Organic Arctic Tech®로 만들어 만졌을 때 보송하고 발수 마감이 되어 있습니다. 뒤 밑단이 조금 더 길어 더 많이 덮어 주고, 칼라 안쪽의 기모 트리코 안감이 얼굴 주변에 부드럽게 닿습니다.',
  "The Mystique Parka is crafted from Recycled Organic Arctic Tech®, a trusted, water-repellent fabric that's been part of our story since the beginning. Featuring ribbed knit cuffs, fleece-lined pockets, and a brushed tricot chin guard for soft touches throughout.":
    'Mystique 파카는 캐나다구스가 처음부터 써 온 믿을 수 있는 발수 원단, Recycled Organic Arctic Tech®로 만들었습니다. 리브 니트 커프스, 플리스 안감 포켓, 기모 트리코 친가드로 닿는 곳마다 부드럽습니다.',
  'The Shelburne Parka is crafted in Recycled Organic Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. Featuring our signature snorkel hood and back venting with snaps for customizable mobility.':
    'Shelburne 파카는 캐나다구스의 역사와 함께해 온 Recycled Organic Arctic Tech® 원단으로 만들어 추위를 최대한 막아 줍니다. 시그니처 스노클 후드와 스냅으로 여닫는 뒤트임이 있어 활동성을 조절할 수 있습니다.',

  // 노비스
  "Alta is a lightweight men's shell jacket, combining durable micro denier and stretch fabric, it's a transitional weather essential loaded with utilitarian details. Insulated with breathable PrimaLoft and built with a seam-sealed, windproof construction, it features magnetic pockets, ventilation, and reflective detailing.":
    'Alta는 튼튼한 마이크로 데니어 원단과 스트레치 원단을 결합한 남성용 경량 셸 재킷으로, 실용적인 디테일을 갖춘 환절기 필수 아이템입니다. 통기성 있는 PrimaLoft 충전재와 심실링·방풍 구조에 마그네틱 포켓, 벤틸레이션, 반사 디테일을 더했습니다.',
  "The classic Heritage men's parka in a fur-free option, insulated with premium Canadian duck down for reliable warmth in cold weather. Built with a seam-sealed, breathable shell and adjustable detailing, it delivers a clean, design with dependable all-season protection.":
    '클래식 Heritage 남성 파카의 퍼 없는 버전으로, 프리미엄 캐나다산 덕 다운을 채워 추운 날씨에도 든든하게 따뜻합니다. 심실링 처리한 통기성 겉감과 조절 가능한 디테일로 깔끔한 디자인에 사계절 믿을 수 있는 보호를 더했습니다.',
  "Milo is a men's down jacket redefines performance, insulated with premium Canadian duck down for exceptional warmth without added bulk. Built with a seam-sealed, waterproof, windproof shell, it features ventilation, a down-filled hood, and adjustable detailing for reliable comfort in cold, unpredictable conditions.":
    'Milo는 성능을 새롭게 정의한 남성용 다운 재킷으로, 프리미엄 캐나다산 덕 다운을 채워 부피감 없이 뛰어난 보온을 줍니다. 심실링 처리한 방수·방풍 겉감에 벤틸레이션, 다운을 채운 후드, 조절 가능한 디테일을 갖춰 춥고 변덕스러운 날씨에도 편안합니다.',
  "Ronin is a men's down jacket with a utilitarian design, insulated with premium Canadian duck down for dependable warmth in harsh conditions. Featuring a seam-sealed, breathable shell, magnetic pocket closures, and an adjustable waist, it delivers functional protection with modern utility-driven style.":
    'Ronin은 실용적인 디자인의 남성용 다운 재킷으로, 프리미엄 캐나다산 덕 다운을 채워 혹독한 환경에서도 든든하게 따뜻합니다. 심실링 처리한 통기성 겉감, 마그네틱 포켓 여밈, 조절 가능한 허리로 기능적인 보호와 모던한 유틸리티 스타일을 갖췄습니다.',

  // 투미
  'This compact backpack with a streamlined silhouette has smart organization for commuting and travel gear, as well as a dedicated padded laptop compartment.':
    '간결한 실루엣의 컴팩트한 백팩으로, 출퇴근과 여행 짐을 깔끔하게 정리하는 수납 구성과 패딩을 댄 노트북 전용 칸을 갖췄습니다.',
  'Modern and versatile, this generously sized backpack is ideal for daily commutes to work or school, and for travels that take you farther. Whatever you need, pack it all and carry it in comfort.':
    '모던하고 쓰임새가 넓은 넉넉한 크기의 백팩으로, 매일의 출근·통학은 물론 멀리 떠나는 여행에도 알맞습니다. 필요한 것을 모두 담고도 편안하게 멜 수 있습니다.',
  'Built for those who demand more from every journey. Take your office with you—and then some—with our iconic design. Intuitively crafted to be spacious and well-organized, every item has its place, from the organizational panel to the hidden phone pocket.':
    '어떤 여정에서도 더 많은 것을 원하는 분을 위해 만들었습니다. TUMI의 대표 디자인으로 사무실을 통째로 들고 다닐 수 있습니다. 넉넉하고 정리하기 쉽게 설계해 오거나이저 패널부터 숨은 휴대폰 포켓까지 모든 물건에 제자리가 있습니다.',

  // 룰루레몬
  "Wavy, textured, curly, or straight—whatever kind of hair you've got, this extra large clip will keep it together.":
    '웨이브, 볼륨, 곱슬, 생머리 — 어떤 모발이든 이 엑스트라 라지 클립이 단단히 잡아 줍니다.',
  'Lots of hold for lots of hair. This jumbo hair clip has extra long prongs to keep thick, voluminous hair in place.':
    '숱이 많은 머리도 단단히 고정합니다. 집게 날이 특히 길어 두껍고 풍성한 머리를 제자리에 잡아 줍니다.',
  'Designed for Trail Running': '트레일 러닝용으로 디자인했습니다.',
  // 알로 (2026-12-14)
  "They're iconic for a reason. The Airlift 7/8 Legging is sleek and sculpting, featuring a subtle sheen and a high-rise fit with a hold-you-in feel. They're perfect for everything from Pilates class to running errands to lounging around. Pair it with your favorite Airlift bra (we're a big fan of the Intrigue) for a complete look that requires no outfit changes. Our 7/8 length is perfect for petite girls or for taller girls who want to show a little ankle.":
    "괜히 대표 레깅스가 아닙니다. Airlift 7/8 레깅스는 매끈하게 몸매를 잡아 주며, 은은한 광택과 배를 잡아 주는 하이라이즈 핏이 특징입니다. 필라테스 수업부터 볼일 보러 나갈 때, 집에서 쉴 때까지 두루 어울립니다. 좋아하는 Airlift 브라(Intrigue를 특히 추천합니다)와 함께 입으면 갈아입을 필요 없는 완성된 룩이 됩니다. 7/8 기장은 키가 작은 분께도, 발목을 살짝 드러내고 싶은 키가 큰 분께도 잘 맞습니다.",
  "Waist-snatching corset body? Cute curved cut in front? Slim, smoothing fit? Check, check, and check. This jacket does more than flatter the figure, though: It has functional performance features, too, like a full front zipper, thumbholes and hip pockets. Plus, it's made from Airbrush—an ALO signature fabric that feels like wearing a cottony-soft hug.":
    "허리를 잘록하게 잡아 주는 코르셋 바디, 앞쪽의 곡선 커팅, 매끈하게 정리되는 슬림 핏을 모두 갖췄습니다. 몸매를 돋보이게 하는 데서 그치지 않고 풀 지퍼, 엄지 구멍, 힙 포켓 같은 기능성 디테일도 담았습니다. 면처럼 부드럽게 감싸 안기는 느낌의 알로 시그니처 원단 Airbrush로 만들었습니다.",
  "The Airlift Line Up Legging goes everywhere and makes it look easy. Made from our signature Airlift fabric, this high-compression style features cool flocking details and sweetheart shaping on the back for a versatile look that also stands out. Pair it with the matching Airlift Line Up Bra to complete your effortless, off-duty vibe. Our 7/8 length is perfect for petite girls or for taller girls who want to show a little ankle.":
    "Airlift Line Up 레깅스는 어디에나 잘 어울리고 손쉽게 멋을 냅니다. 시그니처 Airlift 원단으로 만든 강한 압박감의 레깅스로, 플로킹 디테일과 뒤쪽의 스위트하트 라인이 무난하면서도 눈에 띄는 룩을 만듭니다. 같은 라인의 Airlift Line Up 브라와 함께 입으면 편안한 오프 듀티 무드가 완성됩니다. 7/8 기장은 키가 작은 분께도, 발목을 살짝 드러내고 싶은 키가 큰 분께도 잘 맞습니다.",
  "Here's why the Intrigue Bra will be your new go-to: It's made from our signature Airlift fabric for a supportive, snug fit that's ready for everything from HIIT to headstands. The cut is simple but flattering, designed with a scoop-neck, adjustable straps that crisscross in back for extra lift, and a keyhole cutout. Wear it with sweats to cozy up at home, with matching Airlift leggings to make a cute set… Really, when won't you reach for it?":
    "Intrigue 브라는 시그니처 Airlift 원단으로 만들어 몸을 단단히 잡아 주는 밀착 핏이라, 고강도 인터벌 운동부터 물구나무서기까지 어떤 운동에도 준비되어 있습니다. 단순하지만 체형을 돋보이게 하는 디자인으로, 스쿱넥과 뒤에서 교차해 더 받쳐 주는 조절식 스트랩, 키홀 컷아웃을 갖췄습니다. 집에서는 스웨트팬츠와, 운동할 때는 같은 Airlift 레깅스와 세트로 입기 좋아 손이 가지 않을 때가 없습니다.",
  "The ALO Softsculpt 7/8 Define Legging is giving a new meaning to definition. This style features no front seam and an invisible interior scrunch, so it sculpts and lifts in a subtle, yet noticeable way. Made from our signature medium-compression fabric, it's smoothing, sculpting, and naturally breathable. It has a subtle sheen that keeps your look polished and an ultra-soft feel that's comfortable enough for all-day wear. Plus, our 7/8 length is perfect for petite girls or for taller girls who want to show a little ankle. Pair it with your favorite ALO Softsculpt Bra for a standout look that was made to move.":
    "ALO Softsculpt 7/8 Define 레깅스는 라인을 새롭게 정의합니다. 앞 솔기가 없고 안쪽에 보이지 않는 스크런치를 넣어 은근하지만 분명하게 라인을 잡고 올려 줍니다. 시그니처 중간 압박감 원단으로 만들어 매끈하게 정리되고 자연스럽게 통기됩니다. 은은한 광택이 깔끔한 인상을 주고, 아주 부드러운 촉감이라 하루 종일 입어도 편안합니다. 7/8 기장은 키가 작은 분께도, 발목을 살짝 드러내고 싶은 키가 큰 분께도 잘 맞습니다. 좋아하는 ALO Softsculpt 브라와 함께 입으면 움직이기 위해 만든 돋보이는 룩이 됩니다.",
  "The ALO Softsculpt High-Waist Legging was made for all-day wear. It's crafted from our signature medium-compression fabric that sculpts and smooths while allowing the freedom to move. The naturally breathable material has a subtle sheen that keeps your look polished and an ultra-soft feel that's comfortable enough for studio sessions and recovery moments. Pair it with your favorite ALO Softsculpt bra or shirt for an easy and effortless vibe.":
    "ALO Softsculpt 하이웨이스트 레깅스는 하루 종일 입도록 만들었습니다. 시그니처 중간 압박감 원단이 라인을 잡고 매끈하게 정리하면서도 자유롭게 움직일 수 있게 합니다. 자연스럽게 통기되는 소재에 은은한 광택이 있어 깔끔한 인상을 주고, 아주 부드러운 촉감이라 운동할 때도 회복할 때도 편안합니다. 좋아하는 ALO Softsculpt 브라나 상의와 함께 편하게 입기 좋습니다.",
  "Elevate your layers with the ALO Softsculpt Precision 1/4 Zip Long Sleeve. Designed in our signature medium-compression fabric, it offers a second-skin feel with natural breathability and a subtle sheen. The fabric has an ultra-soft feel that's comfortable enough for studio sessions and recovery moments alike. The slightly cropped silhouette pairs streamlined performance with chic style, while the high neckline adds a touch of modern edge. Wear it during warm-ups, cool-downs, or anytime you're on the go.":
    "ALO Softsculpt Precision 1/4 집 롱슬리브로 레이어드를 한층 끌어올려 보십시오. 시그니처 중간 압박감 원단으로 만들어 제2의 피부처럼 감기면서도 자연스럽게 통기되고 은은한 광택이 있습니다. 아주 부드러운 촉감이라 운동할 때도 회복할 때도 편안합니다. 살짝 짧은 실루엣이 매끈한 기능성과 세련된 스타일을 함께 살리고, 높은 넥라인이 모던한 느낌을 더합니다. 워밍업과 쿨다운은 물론 바쁘게 움직이는 어느 때나 입기 좋습니다.",
  "Fitted and ready for making moves. The Alosoft ½ Zip Rapid Pullover, made from velvety soft & breathable Alosoft, features invisible side zip pockets and elevated seams that contour the body for a perfect fit. Take it to the pavement with ALO performance leggings.":
    "몸에 맞게 붙어 언제든 움직일 준비가 되어 있습니다. Alosoft 1/2 집 Rapid 풀오버는 벨벳처럼 부드럽고 통기성 좋은 Alosoft 원단으로 만들었으며, 보이지 않는 사이드 지퍼 포켓과 몸의 굴곡을 따라가는 입체 솔기로 꼭 맞는 핏을 만듭니다. 알로 퍼포먼스 레깅스와 함께 러닝에 입기 좋습니다.",
  "A little sporty, a little cozy, and ready for anything. The Altitude Jacket pairs a lightweight, swishy exterior with a soft polar fleece lining for feel-good comfort. It's complete with a semi-relaxed, waist-grazing fit, hidden sleeve cuffs, and zippered pockets for storing the essentials, of course. Consider it your new go-to for layering up.":
    "조금은 스포티하고 조금은 포근해 어디에나 어울립니다. Altitude 재킷은 가볍게 사각거리는 겉감에 부드러운 폴라 플리스 안감을 대어 편안합니다. 허리선에 닿는 세미 릴랙스드 핏, 숨은 소매 커프스, 소지품을 넣는 지퍼 포켓까지 갖췄습니다. 새로운 레이어드 아이템으로 손색이 없습니다.",
  "The perfect balance of laid-back and put-together. The Altitude Pant combines a relaxed, wide-leg silhouette with a lightweight, swishy feel and soft polar fleece lining. It's finished with a comfortable elastic waistband with a high-rise fit and functional zippered pockets for storing the essentials. This style has a regular-length inseam for figures 5'7\" and under. It's the kind of pant you'll find every excuse to wear.":
    "편안함과 단정함 사이의 균형을 잡았습니다. Altitude 팬츠는 여유 있는 와이드 레그 실루엣에 가볍게 사각거리는 촉감과 부드러운 폴라 플리스 안감을 더했습니다. 편안한 밴딩 허리의 하이라이즈 핏에 소지품을 넣는 지퍼 포켓을 갖췄습니다. 키 170cm(5피트 7인치) 이하에 맞춘 레귤러 기장입니다. 어떻게든 핑계를 대서 입고 싶어지는 팬츠입니다.",
  "Elevate your post-workout look with the Cropped Serenity Coverup. With its ribbed mock neck and oversized, boxy silhouette, this style is the perfect piece that works for every recovery moment. Pair it with the Serenity Sweatpant for a chic outfit.":
    "Cropped Serenity 커버업으로 운동 후 룩을 한층 끌어올려 보십시오. 골지 모크넥과 오버사이즈 박시 실루엣이 운동 후 회복하는 모든 순간에 잘 어울립니다. Serenity 스웨트팬츠와 함께 입으면 세련된 차림이 완성됩니다.",
  "Done in plush sherpa, the Foxy is your new go-to layer. It has a removable hood, a tall collar, a front zipper and cozy ribbing at the cuffs and hem. Fitwise, it's relaxed with a hip-length hem. Wear it with a cute skirt on the weekend, with sneakers to catch a flight, or over a matching set to walk to your workout. Seriously—it's that versatile.":
    "도톰한 셰르파로 만든 Foxy는 새로운 데일리 레이어가 될 재킷입니다. 탈착식 후드, 높은 칼라, 앞 지퍼, 소매와 밑단의 포근한 립 조직을 갖췄습니다. 엉덩이에 닿는 기장의 여유 있는 핏입니다. 주말에는 스커트와, 비행기를 탈 때는 스니커즈와, 운동하러 갈 때는 세트 위에 걸쳐 입기 좋습니다. 정말 그만큼 쓰임새가 넓습니다.",
  "Stay seriously comfy from studio to street to lounge. The Muse Hoodie is made with a soft ribbed knit and has a relaxed, cropped silhouette and slits at sides. Pair it with the matching sweatpant to master off-duty.":
    "운동할 때도, 외출할 때도, 쉴 때도 아주 편안합니다. Muse 후디는 부드러운 립 니트로 만들었고, 여유 있는 크롭 실루엣에 옆트임이 있습니다. 같은 라인의 스웨트팬츠와 함께 입으면 편안한 오프 듀티 룩이 완성됩니다.",
  "Your cozy day uniform just got an upgrade. The Polar Fleece Cropped Retreat Jacket brings a fresh perspective to everyday layering with its plush fleece feel, relaxed hem, and flattering cropped silhouette. An elastic hem adds subtle shape, while zippered pockets and an adjustable drawstring collar deliver thoughtful functionality. It's an effortless addition to every off-duty wardrobe.":
    "포근한 데일리 유니폼을 한 단계 끌어올렸습니다. Polar Fleece Cropped Retreat 재킷은 도톰한 플리스 촉감, 여유 있는 밑단, 체형을 돋보이게 하는 크롭 실루엣으로 매일의 레이어드에 새로운 느낌을 줍니다. 밴딩 밑단이 은근하게 라인을 잡아 주고, 지퍼 포켓과 조절식 드로스트링 칼라가 실용성을 더합니다. 편하게 입는 옷장에 자연스럽게 더해지는 아이템입니다.",
  "Your off-duty wardrobe just got a little cozier. The Polar Fleece Mid-Rise Retreat Jogger combines the plush comfort of polar fleece with an easy, laid-back fit you'll want to live in. Complete with an adjustable drawcord waistband and side pockets, it's even better when paired with the matching Retreat Full Zip.":
    "편하게 입는 옷장이 조금 더 포근해졌습니다. Polar Fleece Mid-Rise Retreat 조거는 폴라 플리스의 도톰한 편안함에 계속 입고 싶어지는 여유로운 핏을 더했습니다. 조절식 드로코드 허리와 사이드 포켓을 갖췄고, 같은 라인의 Retreat 풀 집과 함께 입으면 더 좋습니다.",
  "Put some prep in your step in the Scholar Knit Jacket. It's designed with an oversized foldover collar, wide ribbing that cinches at the waist and the cuffs, and a full-zip front. And wait till you feel our new Scholar knit fabric—it's cozy yet soft, a little stretchy, and has a light, summerweight feel that's prime for sunset walks or breezy beach days.":
    "Scholar 니트 재킷으로 프레피한 멋을 더해 보십시오. 큼직한 폴드오버 칼라, 허리와 소매를 잡아 주는 넓은 립 조직, 앞 풀 지퍼로 디자인했습니다. 새로운 Scholar 니트 원단은 포근하면서도 부드럽고 살짝 신축성이 있으며, 가벼운 여름용 촉감이라 해 질 녘 산책이나 바람 부는 바닷가에 입기 좋습니다.",
  "Elevate your post-workout look with the Serenity Wide Leg Sweatpant. Made of our signature Accolade fabric, this style has all the necessary details like zippered pockets, an interior drawcord, and a ribbed waistband. Pair it with the Cropped Serenity Coverup for a chic look.":
    "Serenity 와이드 레그 스웨트팬츠로 운동 후 룩을 한층 끌어올려 보십시오. 시그니처 Accolade 원단으로 만들었고, 지퍼 포켓, 안쪽 드로코드, 골지 허리밴드까지 필요한 디테일을 모두 갖췄습니다. Cropped Serenity 커버업과 함께 입으면 세련된 룩이 완성됩니다.",
  "Comfiest. Bra. Ever. Don't let the delicate design fool you – the performance-tested Splendor Bra makes a perfect practice companion. Soft, supportive and ideal for solo or layered wear. We rock it with an oversized crop top.":
    "가장 편안한 브라입니다. 섬세한 디자인이지만, 착용 테스트를 거친 Splendor 브라는 요가 수련에 딱 맞는 짝입니다. 부드럽게 받쳐 주어 단독으로도, 레이어드로도 입기 좋습니다. 오버사이즈 크롭톱과 함께 입는 것을 추천합니다.",
  "She's iconic for a reason. The Suit Up Trouser is the cool-girl silhouette your closet has been missing. Crafted from a lightweight, swishy fabric, this style features a comfortable stretch, side pockets, and our signature boxer-style waistband that's easy to wear high or low-waisted. This style has a long-length inseam for figures 5'8\" and over. It has a loose, relaxed fit that's oh-so flattering and features front pleats that add a tailored touch to any look. Pair it with your favorite top, and you'll be ready for anything.":
    "괜히 대표 팬츠가 아닙니다. Suit Up 트라우저는 옷장에 없던 시크한 실루엣을 채워 줍니다. 가볍게 사각거리는 원단으로 만들어 편안하게 늘어나고, 사이드 포켓과 높게도 낮게도 입기 쉬운 시그니처 복서 스타일 허리밴드를 갖췄습니다. 키 173cm(5피트 8인치) 이상에 맞춘 롱 기장입니다. 체형을 돋보이게 하는 여유 있는 릴랙스드 핏에 앞 주름이 단정한 느낌을 더합니다. 좋아하는 상의와 함께 어디에나 입기 좋습니다.",
  "The Sway Full-Zip Hoodie has a kind of softness that makes you slow down. Crafted from a buttery-soft cotton modal, it has the perfect amount of stretch. Finished with a dual zipper and thumbholes, it's clean, minimal, and made to pair with literally everything in your closet. Pair it with the Sway Bootcut Sweatpant for a head-to-toe look you'll never want to take off.":
    "Sway 풀 집 후디는 저절로 여유를 찾게 만드는 부드러움을 지녔습니다. 버터처럼 부드러운 코튼 모달 원단으로 만들어 신축성도 알맞습니다. 투웨이 지퍼와 엄지 구멍으로 마무리해 깔끔하고 미니멀하며, 옷장의 어떤 옷과도 잘 어울립니다. Sway 부츠컷 스웨트팬츠와 함께 입으면 벗고 싶지 않은 셋업 룩이 됩니다.",
  "You asked and we answered. All your Accolade dreams are coming true with the new Full Zip Hoodie. Created with our signature French terry, this unisex style is the quintessential oversized silhouette you've been waiting for. Trust us when we say that this style is a wardrobe must-have.":
    "여러분의 요청에 응답했습니다. 새로운 풀 집 후디로 Accolade를 원하던 모든 바람이 이루어집니다. 시그니처 프렌치 테리로 만든 남녀 공용 스타일로, 기다려 온 정통 오버사이즈 실루엣입니다. 옷장에 꼭 있어야 할 아이템이라고 자신 있게 말씀드립니다.",
  "Everyone needs more Accolade. Meet the Accolade 1/4 Zip Pullover—your favorite fabric in a cool new silhouette. With its 1/4 zip feature and its stand-up collar, this pullover is sure to be a new favorite. Be sure to add this must-have style to your loungewear collection ASAP.":
    "Accolade는 언제나 더 필요합니다. Accolade 1/4 집 풀오버는 가장 사랑받는 원단을 새로운 실루엣에 담았습니다. 1/4 지퍼와 스탠드 칼라 덕분에 새로운 애착 아이템이 될 것입니다. 라운지웨어 컬렉션에 꼭 더해 보십시오.",
  "Okay, so we're pretty much obsessed with this new, straight-leg version of the Accolade Sweatpant — it's a super soft, leveled-up classic with a chrome ALO logo detail and powerful, performance tech for studio & street. Wear it in cold weather with a bold jacket and transition to warmer weather with slides. Find your fit and see all the ways to style it. EXPLORE ACCOLADE.":
    "Accolade 스웨트팬츠의 새로운 스트레이트 레그 버전입니다. 아주 부드러운 클래식을 한 단계 끌어올렸고, 크롬 ALO 로고 디테일과 운동과 일상 모두를 위한 기능성을 갖췄습니다. 추운 날에는 강렬한 재킷과, 따뜻한 날에는 슬라이드와 함께 입기 좋습니다.",
  // 캐나다구스 — 번역 누락분 (2026-12-14)
  "The Murray Parka is crafted from our signature Arctic Tech®, a durable fabric that's core to our heritage. With an intentionally relaxed fit for effortless layering and ample pockets for ensuring your essentials are in easy reach.":
    "Murray 파카는 캐나다구스의 뿌리와도 같은 튼튼한 시그니처 원단 Arctic Tech®로 만들었습니다. 편하게 겹쳐 입을 수 있도록 일부러 여유 있게 재단했고, 필수품을 쉽게 꺼낼 수 있는 넉넉한 포켓을 갖췄습니다.",
  "The Junction Parka is crafted from Enduraluxe, making it water-repellent, highly durable, and lightweight. This style features a removable hood and interior drawcord at the hem to customize the fit and lock in warmth. When the hood is removed the zipper can be tucked away for a clean-finish collar.":
    "Junction 파카는 발수 기능에 튼튼하고 가벼운 Enduraluxe로 만들었습니다. 탈착식 후드와 밑단 안쪽 드로코드로 핏을 조절하고 온기를 가둘 수 있습니다. 후드를 떼면 지퍼를 안으로 넣어 칼라를 깔끔하게 정리할 수 있습니다.",
  "The Montgomery Jacket is crafted from Lumina, a super soft, ultra-lightweight fabric with a subtle sheen finish. It features an adjustable hood, distinct A-line silhouette, and drawcord at the waist for a modern, personalized fit.":
    "Montgomery 재킷은 은은한 광택이 도는 아주 부드럽고 초경량인 원단 Lumina로 만들었습니다. 조절 가능한 후드, 뚜렷한 A라인 실루엣, 허리 드로코드로 모던하게 내 몸에 맞는 핏을 만듭니다.",
  "Loved on film sets and city streets, the Mystique Puffer offers the iconic style's recognizable, floor-length look in a lightweight puffer construction. Featuring a removable hood, ample pockets, and full coverage warmth. The Mystique is crafted from Lumina, a super soft, ultra-lightweight fabric with a subtle sheen finish.":
    "영화 촬영장과 도심 거리에서 사랑받는 Mystique 퍼퍼는 이 아이코닉한 스타일의 발목까지 오는 긴 실루엣을 가벼운 퍼퍼 구조로 옮겼습니다. 탈착식 후드와 넉넉한 포켓, 온몸을 감싸는 보온력을 갖췄습니다. 은은한 광택이 도는 아주 부드럽고 초경량인 원단 Lumina로 만들었습니다.",
  "The Alberni Reversible Fleece Bomber is crafted from Kind High Pile Fleece reversing to Cotton Nylon Bold Ripstop for two looks in one. The Alberni is lightly insulated for an extra cozy feel and protection from the cold.":
    "Alberni 리버서블 플리스 봄버는 한쪽은 Kind High Pile Fleece, 뒤집으면 Cotton Nylon Bold Ripstop이라 한 벌로 두 가지 스타일을 연출합니다. 가볍게 충전재를 넣어 더욱 포근하고 추위를 막아 줍니다.",
  "The Crofton Puffer is an all-season essential that packs into itself for easy travel. This version of the Crofton is crafted from EnduraLuxe for its premium feel and performance qualities. It features an adjustable hood and a drawcord at the hem to customize the fit and lock in warmth.":
    "Crofton 퍼퍼는 자체 포켓에 접어 넣을 수 있어 여행에 편한 사계절 필수 아이템입니다. 이 버전은 고급스러운 촉감과 기능성을 갖춘 EnduraLuxe로 만들었습니다. 조절 가능한 후드와 밑단 드로코드로 핏을 맞추고 온기를 가둘 수 있습니다.",
  "The Seymour Parka is made from our signature Arctic Tech®, a fabric deep rooted in our history, with a durable, water-repellent finish, designed to protect against the elements. With a quilt-through design and our distinctive snorkel hood to shield you against the cold in style.":
    "Seymour 파카는 캐나다구스의 역사가 깊이 밴 시그니처 원단 Arctic Tech®로 만들었으며, 오래가는 발수 가공으로 궂은 날씨를 막아 줍니다. 퀼팅 디자인과 특유의 스노클 후드로 추위를 멋스럽게 막아 줍니다.",
  "The Sterling Puffer Coat is made from Plain Weave Poly, a durable fabric with a matte finish that delivers wind-resistant and water-repellant protection. Featuring wide baffles, this classic style includes a cinchable hood and hem for complete customization.":
    "Sterling 퍼퍼 코트는 무광 마감의 튼튼한 원단 Plain Weave Poly로 만들어 바람과 물을 막아 줍니다. 넓은 배플의 클래식한 스타일로, 후드와 밑단을 조여 원하는 대로 핏을 맞출 수 있습니다.",
  "The Wyndham Parka is crafted from our signature Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. Featuring double-stacked zippered pockets for maximum storage while keeping a sleek exterior.":
    "Wyndham 파카는 캐나다구스의 역사와 함께해 온 시그니처 원단 Arctic Tech®로 만들어 혹한에서 최대한의 보호력을 제공합니다. 위아래로 겹친 지퍼 포켓이 수납공간을 넉넉히 확보하면서도 겉모습은 깔끔하게 유지합니다.",
  "The Abbott Hoodie is crafted from Feather Light, an abrasion-resistant fabric with a subtle shine that delivers water-repellent, wind-resistant protection. The down-filled hood features an adjustable drawcord that tucks away for a clean look.":
    "Abbott 후디는 은은한 광택이 도는 내마모성 원단 Feather Light로 만들어 물과 바람을 막아 줍니다. 다운을 채운 후드의 조절용 드로코드는 안으로 넣어 깔끔하게 정리할 수 있습니다.",
  "The Aethera Jacket is made from Ultra Light Ripstop, a durable downproof fabric designed to withstand against high winds, light rain, and snow. Ideal for travel, this style is packable into the right side pocket.":
    "Aethera 재킷은 강풍과 가벼운 비, 눈을 견디도록 만든 튼튼한 다운프루프 원단 Ultra Light Ripstop으로 만들었습니다. 오른쪽 포켓에 접어 넣을 수 있어 여행에 알맞습니다.",
  "The Chelsea Parka is crafted from Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. Featuring customizable details and classic quilting, this style has fleece-lined pockets and brushed tricot around the face for softness where it counts.":
    "Chelsea 파카는 캐나다구스의 역사와 함께해 온 원단 Arctic Tech®로 만들어 혹한에서 최대한의 보호력을 제공합니다. 조절 가능한 디테일과 클래식한 퀼팅에, 플리스 안감 포켓과 얼굴에 닿는 부분의 기모 트리코로 필요한 곳을 부드럽게 감쌉니다.",
  "The Chilliwack Puffer is crafted from EnduraLuxe, a matte finish fabric with subtle texture that delivers water-repellent protection. It features our signature snorkel hood, a slightly cropped length, and a drawcord at the bottom hem to customize the fit and lock in warmth.":
    "Chilliwack 퍼퍼는 은은한 질감의 무광 발수 원단 EnduraLuxe로 만들었습니다. 시그니처 스노클 후드와 살짝 짧은 기장, 밑단 드로코드로 핏을 맞추고 온기를 가둡니다.",
  "The Clair Coat is crafted with Aira, a two-way stretch fabric with a matte finish designed to move with you. It features a subtle A-line silhouette and shaping seams at the bust and back of the coat.":
    "Clair 코트는 움직임을 따라 늘어나는 무광 투웨이 스트레치 원단 Aira로 만들었습니다. 은은한 A라인 실루엣에 가슴과 등 쪽 셰이핑 솔기로 라인을 잡았습니다.",
  "The Fallon Puffer Coat is crafted from our featherlight Plain Weave Poly, a durable fabric that delivers wind-resistant and water-repellent protection. This streamlined style features customizable details to adapt to your warmth and expression. Intentionally designed with an oversized silhouette, consider sizing down for a relaxed fit.":
    "Fallon 퍼퍼 코트는 깃털처럼 가볍고 튼튼한 원단 Plain Weave Poly로 만들어 바람과 물을 막아 줍니다. 매끈한 실루엣에 조절 가능한 디테일로 보온과 스타일을 원하는 대로 맞출 수 있습니다. 일부러 오버사이즈로 디자인했으므로, 여유 있는 핏을 원하시면 한 치수 작게 고르시길 권합니다.",
  "The Montgomery Coat is crafted from Lumina, a super soft, ultra-lightweight fabric with a subtle sheen finish. It features a cinchable hood, distinct A-line silhouette and drawcord at the waist for a modern, personalized fit.":
    "Montgomery 코트는 은은한 광택이 도는 아주 부드럽고 초경량인 원단 Lumina로 만들었습니다. 조일 수 있는 후드, 뚜렷한 A라인 실루엣, 허리 드로코드로 모던하게 내 몸에 맞는 핏을 만듭니다.",
  "The Trillium Parka is crafted from Arctic Tech®, a fabric rooted in history within our story to provide maximum cold-weather protection. With an elasticized back waist, you can cinch the internal drawcord for a more emphasized look. Featuring a sleek exterior, this style has ample pocket storage—four on the front and three inside.":
    "Trillium 파카는 캐나다구스의 역사와 함께해 온 원단 Arctic Tech®로 만들어 혹한에서 최대한의 보호력을 제공합니다. 뒤 허리가 밴딩이라 안쪽 드로코드를 조이면 허리선이 더 살아납니다. 깔끔한 겉모습에 앞쪽 4개, 안쪽 3개의 넉넉한 포켓을 갖췄습니다.",
  "This best seller is cozy, comfortable, cute and done in classic neutrals and on-trend colors—each finished with a chrome ALO logo. It has a classic crewneck, ribbed cuffs and hem, and a laid-back dropped-shoulder fit. It's made from midweight French terry that's smooth on the outside and fleecy on the inside with the perfect drape. Pair with the Accolade sweatpants to make a matching set—and get one for your bestie, sibling, or partner, if you're into that. Find your fit and see all the ways to style it. EXPLORE ACCOLADE.":
    "포근하고 편안한 알로의 베스트셀러로, 클래식한 뉴트럴 컬러와 트렌디한 컬러로 나오며 모두 크롬 ALO 로고로 마무리했습니다. 클래식한 크루넥, 리브 커프스와 밑단, 드롭 숄더의 여유 있는 핏입니다. 겉은 매끈하고 안은 포근한 기모의 중간 두께 프렌치 테리로 만들어 자연스럽게 떨어집니다. Accolade 스웨트팬츠와 함께 입으면 셋업이 됩니다.",
  "The Dreamlight Cardigan is the kind of layer you'll reach for on repeat. This style is made of stretchy ribbed fabric with a silky-soft feel. It has a flattering deep V-neckline and a classic button-front design. Its hip-grazing silhouette makes it perfect for wearing on its own or layering over your favorite essentials.":
    "Dreamlight 카디건은 자꾸 손이 가는 레이어드 아이템입니다. 실크처럼 부드러운 촉감의 신축성 있는 립 원단으로 만들었습니다. 깊은 V넥과 클래식한 앞 단추 디자인이며, 엉덩이에 닿는 기장이라 단독으로도, 좋아하는 기본 아이템 위에 겹쳐 입기에도 좋습니다.",
  "With all the makings of a perfect chill pant, the Sway Bootcut Sweatpant elevates any lounge look with tailored lines and an elongating boot cut. The buttery-soft, cotton modal fabric moves with you while an external drawcord and a sweetheart back yoke lend a lifted look.":
    "편안한 팬츠의 조건을 모두 갖춘 Sway 부츠컷 스웨트팬츠는 단정한 라인과 다리가 길어 보이는 부츠컷으로 라운지 룩을 한층 세련되게 만듭니다. 버터처럼 부드러운 코튼 모달 원단이 움직임을 따라가고, 바깥 드로코드와 하트 모양 뒤 요크가 힙 라인을 올려 보이게 합니다.",
  "For on the mountain, après-ski and getting cozy anywhere, the Waffle Weekend Escape Mock Neck Long Sleeve is the luxe essential layer you need. Lightweight, breathable waffle knit ensures a comfy, warm fit. Layer up the wintery vibes with a beanie and puffer jacket.":
    "산에서도, 스키를 탄 뒤에도, 어디서든 포근하게 입기 좋은 Waffle Weekend Escape 모크넥 롱슬리브는 고급스러운 필수 레이어입니다. 가볍고 통기성 좋은 와플 니트라 편안하고 따뜻합니다. 비니와 퍼퍼 재킷을 더해 겨울 분위기를 살려 보십시오.",
  "Cozy texture? Check. Easy, laid-back silhouette? Double check. The Waffle Weekend Escape Pant is made from a soft, stretchy fabric with a dimensional waffle-knit texture. A hidden internal drawcord lets you customize the fit without interrupting the clean waistband, while zippered side pockets keep essentials secure. The wide-leg silhouette makes it an effortless choice for everything from travel days to off-duty plans. Pair it with the matching sweater for a cozy head-to-toe look you'll never want to take off.":
    "포근한 질감과 편안하고 여유로운 실루엣을 모두 갖췄습니다. Waffle Weekend Escape 팬츠는 입체적인 와플 니트 질감의 부드럽고 신축성 있는 원단으로 만들었습니다. 안쪽에 숨은 드로코드로 깔끔한 허리 밴드를 그대로 두고 핏을 조절할 수 있고, 지퍼 사이드 포켓이 소지품을 안전하게 지켜 줍니다. 와이드 레그 실루엣이라 여행하는 날부터 쉬는 날까지 편하게 입을 수 있습니다. 같은 소재의 스웨터와 함께 입으면 포근한 셋업이 됩니다.",
};

// ── 목록 항목 (명사구) ─────────────────────────────────────────────

const LINE_KO = {
  // 캐나다구스 — 확장 수집분 (2026-11-15)
  'Fixed hood with adjustable drawcord': '드로코드로 조절하는 고정 후드',
  'Rib-knit cuffs and hem': '리브 니트 커프스와 밑단',
  'High-abrasion areas are reinforced with CORDURA® fabric for added durability': '마찰이 잦은 부위를 CORDURA® 원단으로 보강해 내구성 강화',
  'Two exterior zippered side seam pockets': '옆선 바깥 지퍼 포켓 2개',
  'Webbing grab strap at upper back with Expedition emblem patch': '등 윗부분의 웨빙 손잡이 스트랩과 Expedition 엠블럼 패치',
  'Waist features interior drawcord to customize fit and retain warmth': '허리 안쪽 드로코드 — 핏 조절과 보온 유지',
  'Nylon elasticized snow skirt for added protection': '눈바람을 막는 나일론 밴딩 스노 스커트',
  'Placket with Velcro® closures over two-way zipper': '투웨이 지퍼 위 Velcro® 여밈 플래킷',
  'Storm flap underneath zipper adds a layer of protection': '지퍼 안쪽 스톰 플랩으로 한 겹 더 차단',
  'Four double-entry pockets with top flap Velcro® closures and zippered side entry': '위쪽 Velcro® 플랩과 옆쪽 지퍼로 양방향에서 여는 포켓 4개',
  'Utility pocket on left sleeve, utility pocket on right sleeve with top flap and Velcro® closure': '왼쪽 소매 유틸리티 포켓, 오른쪽 소매 Velcro® 플랩 유틸리티 포켓',
  'One zippered security pocket, two mesh drop-in pockets': '지퍼 보안 포켓 1개, 메시 드롭인 포켓 2개',
  'Down filled collar with brushed tricot fabric': '기모 트리코 원단을 댄 다운 충전 칼라',
  'Interior drawcord': '안쪽 드로코드',
  'Rib knit collar, cuffs and hem': '리브 니트 칼라·커프스·밑단',
  'Fully fashioned sleeves': '풀 패션드 소매',
  'Placket with hidden snap closures over zipper': '지퍼 위 히든 스냅 여밈 플래킷',
  'Two exterior zippered hand pockets': '바깥 지퍼 손 포켓 2개',
  'One interior drop-in mesh pocket': '안쪽 메시 드롭인 포켓 1개',
  'Placket with snap button closure over two-way zipper': '투웨이 지퍼 위 스냅 단추 여밈 플래킷',
  'Cordura® piping at sleeve hem': '소매 끝 Cordura® 파이핑',
  'Interior drawcord at hem': '밑단 안쪽 드로코드',
  'Two zippered side seam pockets': '옆선 지퍼 포켓 2개',
  'Two interior mesh drop-in pockets, one zippered security pocket': '안쪽 메시 드롭인 포켓 2개, 지퍼 보안 포켓 1개',
  'Adjustable snorkel hood with down-filled brim': '다운을 채운 챙의 조절식 스노클 후드',
  'Dropped shoulders': '드롭 숄더',
  'Interior backpack straps for hands-free carrying': '손을 쓰지 않고 멜 수 있는 안쪽 백팩 스트랩',
  'Two zippered pockets': '지퍼 포켓 2개',
  'One interior zippered security pocket, one drop-in pocket': '안쪽 지퍼 보안 포켓 1개, 드롭인 포켓 1개',
  'Rib-knit cuffs': '리브 니트 커프스',
  'Two fleece-lined welt pockets with hidden snap closures': '히든 스냅 여밈 플리스 안감 웰트 포켓 2개',
  'One interior zippered security pocket, two lower mesh pockets': '안쪽 지퍼 보안 포켓 1개, 아래쪽 메시 포켓 2개',
  'Adjustable down-filled snorkel hood': '조절식 다운 충전 스노클 후드',
  'Placket with hidden snap-closures over two-way zipper': '투웨이 지퍼 위 히든 스냅 여밈 플래킷',
  'Adjustable cuffs with snap closures': '스냅으로 조절하는 커프스',
  'Back vent with snap closure': '스냅 여밈 뒤트임',
  'Two exterior fleece-lined hand pockets with snap closures': '스냅 여밈 바깥 플리스 안감 손 포켓 2개',
  'Structured 4" high collar': '형태가 잡힌 10cm(4") 하이 칼라',
  'Dropped shoulder with relaxed sleeve': '드롭 숄더와 여유 있는 소매',
  'Two-way centre front zipper': '앞 중심 투웨이 지퍼',
  'Reinforced cuffs, right hand pocket and waist hem': '커프스·오른쪽 손 포켓·허리 밑단 보강',
  'Adjustable waist hem with interior drawcord': '안쪽 드로코드로 조절하는 허리 밑단',
  'Three exterior pockets: one zippered chest pocket, two zippered hand warmer pockets': '바깥 포켓 3개 — 지퍼 가슴 포켓 1개, 지퍼 손 포켓 2개',
  'Two-way zipper with binding': '바인딩 마감 투웨이 지퍼',
  'Adjustable hem with shock cord': '쇼크 코드로 조절하는 밑단',
  'Two contrast jersey-lined welt pockets with hidden zipper': '배색 저지 안감을 댄 히든 지퍼 웰트 포켓 2개',
  // 폴로 — 문장 단위로 쪼갠 뒤 찾는다 (splitSentences)
  'Rib-knit Polo collar.': '리브 니트 폴로 칼라',
  'Polo collar.': '폴로 칼라',
  'Rib-knit flap collar.': '리브 니트 플랩 칼라',
  'Rib-knit mockneck.': '리브 니트 모크넥',
  'Rib-knit crewneck.': '리브 니트 크루넥',
  'Crewneck.': '크루넥',
  'V-neck.': '브이넥',
  'Buttoned placket.': '단추 여밈 플래킷',
  'Two-button placket.': '2버튼 플래킷',
  'Quarter-zip placket.': '쿼터집 플래킷',
  'Full-zip front.': '앞판 풀집업',
  'Shell buttons.': '자개 단추',
  'Buttons custom-developed with a "Ralph Lauren RL" logo.': '"Ralph Lauren RL" 로고를 새긴 전용 단추',
  'Buttons custom-developed with an "RL Ralph Lauren" logo.': '"RL Ralph Lauren" 로고를 새긴 전용 단추',
  'Suede zipper pull custom-developed with a "Polo" logo.': '"Polo" 로고를 새긴 스웨이드 지퍼 풀',
  'Long sleeves with rib-knit cuffs.': '리브 니트 커프스를 단 긴소매',
  'Long sleeves with ribbed cuffs.': '리브 커프스를 단 긴소매',
  'Short sleeves with rib-knit armbands.': '리브 니트 밴드를 단 반소매',
  'Two front waist welt pockets.': '앞판 허리 양쪽 웰트 포켓',
  'Rib-knit hem.': '리브 니트 밑단',
  'Signature embroidered Pony at the left chest.': '왼쪽 가슴에 시그니처 포니 자수',
  'Body length and sleeve length are taken from the high point of the shoulder.':
    '총장과 소매 길이는 어깨 가장 높은 지점에서 잰 값입니다.',
  'Body length is taken from the high point of the shoulder.': '총장은 어깨 가장 높은 지점에서 잰 값입니다.',
  'Sleeve length changes 0.5" between sizes.': '소매 길이는 사이즈마다 0.5"(약 1.3cm)씩 달라집니다.',
  'Sleeve length is taken from the shoulder and changes 0.5" between sizes.':
    '소매 길이는 어깨에서 잰 값이며 사이즈마다 0.5"(약 1.3cm)씩 달라집니다.',
  'Sleeve length is taken from the shoulder seam and changes 0.5" between sizes.':
    '소매 길이는 어깨 솔기에서 잰 값이며 사이즈마다 0.5"(약 1.3cm)씩 달라집니다.',

  // 캐나다구스
  'This style features ultra-lightweight channel fill construction paired with lightweight fabrics and trims for weightless warmth and effortless movement':
    '초경량 채널 충전 구조에 가벼운 원단과 부자재를 더해 무게감 없이 따뜻하고 움직임이 자유로움',
  'Signature double-stripe reflective details along back': '등판의 시그니처 더블 스트라이프 반사 디테일',
  'Down-filled hood with reflective trim stitching adds warmth and element protection':
    '반사 스티치를 넣은 다운 충전 후드 — 보온과 외부 환경 차단',
  'Storm flap underneath one-way zipper keeps the elements out': '원웨이 지퍼 안쪽의 스톰 플랩으로 바람·눈 차단',
  'Sleek, low-bulk reflective Power Stretch® cuffs provide secured protection from the elements and added visibility in low light':
    '부피감 없는 반사 Power Stretch® 커프스 — 외부 환경 차단, 어두운 곳에서 시인성',
  'Goose I.D. hand-me-down label on interior': '안쪽에 물려 입을 때 이름을 적는 Goose I.D. 라벨',
  'Goose ID hand-me-down interior label': '안쪽에 물려 입을 때 이름을 적는 Goose I.D. 라벨',
  'Goose I.D. label on interior for identification and contact information': '안쪽에 이름·연락처를 적는 Goose I.D. 라벨',
  '2 exterior pockets: zippered hand warmer pockets': '바깥 포켓 2개 — 지퍼 손 포켓',
  'Gosling Graduate System: additional fabric in the sleeve allows for 1 1/2" extension to grow with your child. Look for the "red thread"':
    'Gosling Graduate System — 소매 여유 원단으로 1.5"(약 3.8cm) 늘려 입을 수 있음 ("빨간 실" 표시)',
  'Removable down-filled hood is adjustable and adds warmth and element protection':
    '탈착·조절 가능한 다운 충전 후드 — 보온과 외부 환경 차단',
  'Tricot lined lining and hood skirt for softness and comfort': '트리코 안감과 후드 스커트로 부드러운 착용감',
  'Reinforced elbows for durability': '내구성을 높인 팔꿈치 보강',
  'Placket with snap closures over two-way zipper keeps the elements out': '투웨이 지퍼 위 스냅 플래킷으로 바람·눈 차단',
  'CORDURA® piping on cuffs adds durability in high abrasian areas': '마찰이 잦은 커프스에 CORDURA® 파이핑 보강',
  'Glove clips in both sleeves to keep gloves from getting misplaced': '양쪽 소매에 장갑 클립',
  'Recessed rib knit cuffs add comfort and lock in heat': '안쪽에 숨은 리브 니트 커프스로 편안하게 열 보존',
  'Recessed rib-knit cuffs add comfort and lock in heat': '안쪽에 숨은 리브 니트 커프스로 편안하게 열 보존',
  '2 exterior hand warmer pockets': '바깥 손 포켓 2개',
  'Down-filled, brushed tricot lined collar': '다운을 채우고 기모 트리코 안감을 댄 칼라',
  'Brushed tricot chin guard': '기모 트리코 친가드',
  'Signature double stripe reflective on back collar': '뒷깃의 시그니처 더블 스트라이프 반사',
  'Two exterior pockets: fleece lined pocket with snap closure': '바깥 포켓 2개 — 스냅 여밈 플리스 안감 포켓',
  'Hood features a removable zipper guard for the option of changing your hood trim for a customized look and added protection (this jacket is not compatible with Heritage hood trims)':
    '후드 트림을 바꿔 달 수 있는 탈착식 지퍼 가드 (Heritage 후드 트림과는 호환되지 않음)',
  'Down-filled hood adds warmth and element protection': '다운 충전 후드 — 보온과 외부 환경 차단',
  'Brushed tricot chin guard for added warmth and comfort': '기모 트리코 친가드로 보온과 편안함',
  'Double-stripe reflective for visibility in low light': '어두운 곳에서 잘 보이는 더블 스트라이프 반사',
  'Storm guard over two-way centre front zipper. Unzip from the bottom for added range of motion':
    '앞 중앙 투웨이 지퍼 위 스톰 가드 — 아래에서 열면 움직임이 편함',
  'Interior snow skirt blocks out snow and harsh winds': '안쪽 스노 스커트로 눈과 강풍 차단',
  'Recessed rib-knit cuffs': '안쪽에 숨은 리브 니트 커프스',
  'Recessed rib knit cuffs': '안쪽에 숨은 리브 니트 커프스',
  'Recessed rib-knit cuffs ': '안쪽에 숨은 리브 니트 커프스',
  '8 exterior pockets: four large drop-in pockets with four zipper closure side entry pockets':
    '바깥 포켓 8개 — 큰 오픈 포켓 4개, 지퍼 옆트임 포켓 4개',
  'Finished with a Canada Goose disc': '캐나다구스 디스크 마감',
  'Down-filled removeable hood adds warmth and element protection': '탈착식 다운 충전 후드 — 보온과 외부 환경 차단',
  'Tricot chin guard for softness and comfort': '트리코 친가드로 부드러운 착용감',
  'Storm guard with snap closures over two-way zipper keeps the elements out. Unzip from the bottom for added range of motion or venting':
    '투웨이 지퍼 위 스냅 스톰 가드 — 아래에서 열면 움직임과 환기가 편함',
  '2 exterior pockets: fleece-lined hand-warmer pockets': '바깥 포켓 2개 — 플리스 안감 손 포켓',
  'Side vents with snap closures for extra ventilation and range of motion': '스냅으로 여닫는 옆트임 — 환기와 활동성',
  'Down-filled hood to block out harsh winds': '강풍을 막는 다운 충전 후드',
  'Longer hem in the back for extra protection': '더 많이 덮어 주는 긴 뒤 밑단',
  'Reinforced elbow patches for added durability': '내구성을 높인 팔꿈치 패치',
  'Reflective details for visibility in low light': '어두운 곳에서 잘 보이는 반사 디테일',
  'Glove hooks in both sleeves to keep gloves from getting misplaced': '양쪽 소매에 장갑 고리',
  '3 exterior pockets: one zippered chest pocket, two fleece-lined hand warmer pockets':
    '바깥 포켓 3개 — 지퍼 가슴 포켓 1개, 플리스 안감 손 포켓 2개',
  'Hem cut longer in back': '뒤가 더 긴 밑단',
  'Brushed tricot interior collar': '칼라 안쪽 기모 트리코',
  'Storm flap with snap closures over centre-front zipper': '앞 중앙 지퍼 위 스냅 스톰 플랩',
  'Two exterior pockets: hand warmer pockets': '바깥 포켓 2개 — 손 포켓',
  'Packable into interior left pocket. Converts into a cinchable bag with a carrying strap':
    '안쪽 왼쪽 포켓에 접어 넣으면 스트랩 달린 조임 파우치가 됨',
  'Two-way zipper': '투웨이 지퍼',
  'Two exterior tricot-lined zippered hand pockets': '트리코 안감을 댄 바깥 지퍼 손 포켓 2개',
  'Suede tricot-lined collar for warmth and comfort': '스웨이드 트리코 안감 칼라로 보온과 편안함',
  'Storm flap over center front zipper secured with snap buttons to keep out drafts':
    '앞 중앙 지퍼 위 스냅 스톰 플랩으로 외풍 차단',
  'Maximum storage with unique triple-function layered pockets and one interior security pocket':
    '3단으로 겹친 다기능 포켓과 안쪽 보안 포켓 1개로 넉넉한 수납',
  'Tricot-lined chin guard for comfort': '편안한 트리코 안감 친가드',
  'Storm flap over front zipper secured with snap buttons to keep out drafts': '앞 지퍼 위 스냅 스톰 플랩으로 외풍 차단',
  'Exterior fleece-lined handwarmer pockets and an interior zippered security pocket':
    '바깥 플리스 안감 손 포켓, 안쪽 지퍼 보안 포켓',
  'Hip-length, cut longer in the back for more protection from cold and wind':
    '엉덩이를 덮는 기장, 뒤를 길게 재단해 추위와 바람 차단',
  'Adjustable down-filled hood': '조절 가능한 다운 충전 후드',
  'Tricot-lined chin guard': '트리코 안감 친가드',
  'Placket with snap-closures over two-way zipper': '투웨이 지퍼 위 스냅 플래킷',
  'Placket with snap closures over two-way zipper': '투웨이 지퍼 위 스냅 플래킷',
  'CORDURA® piping detail around the cuffs adds durability in high-abrasion areas':
    '마찰이 잦은 커프스 둘레에 CORDURA® 파이핑 보강',
  'Interior backpack straps for hands-free carrying capabilities': '벗어서 멜 수 있는 안쪽 백팩 스트랩',
  'Two fleece-lined upper hand pockets, two lower flap pockets snap closures':
    '위쪽 플리스 안감 손 포켓 2개, 아래쪽 스냅 플랩 포켓 2개',
  'One interior zippered security pocket, two mesh drop-in pockets': '안쪽 지퍼 보안 포켓 1개, 메시 오픈 포켓 2개',
  'Packs into right interior zipper pocket': '안쪽 오른쪽 지퍼 포켓에 접어 넣을 수 있음',
  'Storm flap underneath two-way zipper': '투웨이 지퍼 안쪽 스톰 플랩',
  'Power Stretch® cuffs': 'Power Stretch® 커프스',
  'High-low hem with interior drawcord': '안쪽 조임끈이 있는 뒤가 긴 밑단',
  'Three exterior pockets: one zippered chest pocket, two zippered hand pockets':
    '바깥 포켓 3개 — 지퍼 가슴 포켓 1개, 지퍼 손 포켓 2개',
  'Two interior pockets: one zippered security pocket, one mesh drop-in pocket':
    '안쪽 포켓 2개 — 지퍼 보안 포켓 1개, 메시 오픈 포켓 1개',
  'Adjustable down-filled Snorkel hood adds warmth and element protection':
    '조절 가능한 다운 충전 스노클 후드 — 보온과 외부 환경 차단',
  'Chin guard is lined with tricot fabric for softness and comfort': '트리코 안감 친가드로 부드러운 착용감',
  'Sleek interior hanging lining with backpack straps allow jacket to be carried hands-free over the shoulders':
    '안쪽 백팩 스트랩으로 벗어서 어깨에 멜 수 있음',
  'Placket with snap closures over 2-way zipper keeps the elements out': '투웨이 지퍼 위 스냅 플래킷으로 바람·눈 차단',
  'Storm flap underneath 2-way zipper adds a layer of protection': '투웨이 지퍼 안쪽 스톰 플랩',
  'Sleeve cuffs reinforced with CORDURA® fabric for added durability in high-abrasion areas':
    '마찰이 잦은 소매 끝을 CORDURA® 원단으로 보강',
  'Hip-length, cut longer in the back': '엉덩이를 덮는 기장, 뒤가 더 긴 재단',
  '2 Exterior fleece lined front pockets with zipper closures': '바깥 플리스 안감 지퍼 앞 포켓 2개',
  '3 interior pockets: 1 security pocket with zipper closure, 2 mesh drop-in pockets':
    '안쪽 포켓 3개 — 지퍼 보안 포켓 1개, 메시 오픈 포켓 2개',
  'Adjustable fixed hood': '조절 가능한 고정형 후드',
  'Rib knit cuffs': '리브 니트 커프스',
  'Two fleece-lined side entry pockets with hidden snap closure, welt pocket and sleeve bellow pocket with pen slot':
    '히든 스냅 플리스 안감 옆트임 포켓 2개, 웰트 포켓, 펜꽂이가 있는 소매 주름 포켓',
  'One interior zippered security welt pocket, one drop-in pocket': '안쪽 지퍼 보안 웰트 포켓 1개, 오픈 포켓 1개',
  'Removable hood is adjustable two ways': '두 방향으로 조절되는 탈착식 후드',
  'Zippered fleece-lined hand pockets with double-entry capabilities': '양쪽으로 손을 넣는 플리스 안감 지퍼 손 포켓',

  // 룰루레몬
  'Strategic fabric placement for mobility and thermal comfort': '움직임과 체온 유지를 고려해 부위별로 원단 배치',
  'Adjustable stretch sternum straps keep your vest snug and secure as you run. Bonus: detach and use as a hair tie in a pinch':
    '조절 가능한 신축성 가슴 스트랩 — 달리는 동안 몸에 밀착, 떼어 내 머리끈으로도 사용 가능',
  'Reflective design element': '반사 디자인 요소',
  'Hiking poles, hydration flask, hydration bladder, phone, and bicycle light not included':
    '하이킹 폴, 물병, 하이드레이션 백, 휴대폰, 자전거 라이트는 포함되지 않음',
  'Strap on top of shoulder keeps your hydration hose in place': '어깨 위 스트랩으로 하이드레이션 호스 고정',
  'Whistle in front pocket': '앞 포켓에 호루라기',
  'Front drop-in pocket fits a 500ml hydration flask with an elasticated loop to keep flask in place':
    '500ml 물병이 들어가는 앞 오픈 포켓, 고무 루프로 물병 고정',
  'Secure zippered pockets fit your phone': '휴대폰이 들어가는 지퍼 포켓',
  'Drop-in pockets for running essentials': '러닝 소지품용 오픈 포켓',
  'Back storage fits a 1.5L hydration bladder': '1.5L 하이드레이션 백이 들어가는 등판 수납',
  'Attach your bicycle light to the loop on the lower back of the vest': '허리 뒤쪽 루프에 자전거 라이트 부착 가능',
  'Secure your hiking poles to your lower back with the adjustable shockcords':
    '조절 가능한 쇼크코드로 허리 뒤쪽에 하이킹 폴 고정',

  // 룰루레몬 · 폴로 · 캐나다구스 — 번역 누락분 (2026-12-14). 상세에 영문이 그대로 나가던 줄.
  "Relaxed Fit, Hip Length":
    "릴랙스드 핏, 힙 기장",
  "A loose fit with a little extra room":
    "여유가 조금 더 있는 넉넉한 핏",
  "Sits below the waistband for moderate, everyday coverage":
    "허리선 아래로 내려와 일상에 적당한 커버력",
  "Zippered hand pockets with hidden phone sleeve":
    "숨은 휴대폰 수납칸이 있는 지퍼 손 포켓",
  "Locker loop for easy hanging":
    "걸어 두기 편한 행거 루프",
  "Lightweight Swift Fabric":
    "가벼운 Swift 원단",
  "Lightweight":
    "가벼움",
  "Four-way stretch":
    "4방향 스트레치",
  "Sweat-wicking":
    "땀 흡수·배출",
  "Quick-drying":
    "빠른 건조",
  "High Rise, 29\" Length":
    "하이라이즈, 29\" 기장",
  "Full length intended to sit at ankle":
    "발목까지 오는 풀 기장",
  "Side drop-in pockets":
    "옆 오픈 포켓",
  "Zippered pockets on the back waistband and leg":
    "뒤 허리밴드와 다리에 지퍼 포켓",
  "Continuous drawcord":
    "끊김 없는 허리 드로코드",
  "Zippers at the cuff make them easy to get on and off quickly":
    "밑단 지퍼로 빠르게 입고 벗기 편함",
  "Reflective design elements":
    "반사 디자인 요소",
  "Warm Brushed Fabric":
    "따뜻한 기모 원단",
  "Brushed interior for added warmth":
    "보온을 더하는 안쪽 기모",
  "Water-repellent panels":
    "발수 패널",
  "Mid Rise, Full Length":
    "미드라이즈, 풀 기장",
  "Classic fit is an easy fit that floats away from your body":
    "몸에서 살짝 떨어지는 편안한 클래식 핏",
  "31.5\" inseam, intended to sit below ankle for heights of 5'5\"–5'8\"":
    "인심 31.5\", 키 165–173cm 기준 발목 아래까지 오는 기장",
  "Hand pockets, one with a hidden pocket for small items":
    "손 포켓, 한쪽에 작은 소지품용 숨은 포켓",
  "Waistband drawcord helps you customize the fit":
    "허리 드로코드로 핏 조절",
  "Hem drawcords let you adjust your look":
    "밑단 드로코드로 실루엣 조절",
  "Two-way stretch":
    "2방향 스트레치",
  "Low Rise, Full Length":
    "로우라이즈, 풀 기장",
  "Relaxed fit is roomy through glutes and thighs":
    "엉덩이와 허벅지가 넉넉한 릴랙스드 핏",
  "Extra-wide leg":
    "엑스트라 와이드 레그",
  "31.5\" inseam, intended to puddle at shoes for heights of 5'5\"-5'8\"":
    "인심 31.5\", 키 165–173cm 기준 신발 위로 자연스럽게 주름지는 기장",
  "Hand pockets, one with a card sleeve":
    "손 포켓, 한쪽에 카드 수납칸",
  "Back welt pockets are stitched closed—snip open to use":
    "뒤 웰트 포켓은 박음질로 막혀 있음 — 실을 뜯어 사용",
  "Cinch the interior drawcord to customize your fit":
    "안쪽 드로코드로 핏 조절",
  "Faux fly":
    "페이크 플라이",
  "Functional belt loops":
    "실제로 쓸 수 있는 벨트 고리",
  "Cottony-Soft Herringbone Luon™ Fabric":
    "면처럼 부드러운 헤링본 Luon™ 원단",
  "Cottony soft":
    "면처럼 부드러움",
  "Supportive":
    "잡아 주는 착용감",
  "Breathable":
    "통기성",
  "Added Lycra® fibre for stretch and shape retention":
    "늘어남과 형태 유지를 돕는 라이크라® 섬유 함유",
  "Slim Fit, Waist Length":
    "슬림 핏, 허리 기장",
  "Skims your body":
    "몸선을 따라 가볍게 떨어짐",
  "Not too short, not too long, just right around the waistband":
    "허리밴드에 딱 맞는, 짧지도 길지도 않은 기장",
  "Zippered pockets":
    "지퍼 포켓",
  "Thumbholes and Cuffins™ keep sleeves down and chills out":
    "엄지 구멍과 Cuffins™로 소매가 올라가지 않고 손이 따뜻함",
  "Zipper garage keeps chafe in check":
    "지퍼 가리개로 쓸림 방지",
  "Elastic zipper pull doubles as an emergency hair tie":
    "비상용 머리끈이 되는 고무 지퍼 풀",
  "Buttery-Soft and Weightless Nulu™ Fabric":
    "버터처럼 부드럽고 가벼운 Nulu™ 원단",
  "So buttery soft, it feels weightless":
    "버터처럼 부드러워 입은 듯 안 입은 듯 가벼움",
  "Slim Fit, Hip Length":
    "슬림 핏, 힙 기장",
  "Cottony-Soft Feel, Luon™ Fabric":
    "면처럼 부드러운 Luon™ 원단",
  "High Rise, 28\" Length":
    "하이라이즈, 28\" 기장",
  "Updated waistband storage system features three drop-in pockets and one back zippered pocket":
    "오픈 포켓 3개와 뒤 지퍼 포켓 1개로 바뀐 허리밴드 수납",
  "A rebalanced and bonded waistband provides a lighter on-body feel":
    "무게를 다시 나누고 본딩한 허리밴드로 더 가벼운 착용감",
  "No inseam for a smooth stride":
    "안쪽 솔기가 없어 매끄러운 보폭",
  "Pass a lightweight layer through the back waistband pocket under the bartack to stow it away mid-run":
    "달리는 중 가벼운 겉옷을 뒤 허리밴드 포켓의 바택 아래로 끼워 보관 가능",
  "Sleek and Weightless Nulux™ Fabric":
    "매끈하고 가벼운 Nulux™ 원단",
  "Weightless coverage":
    "가벼운 커버력",
  "Engineered four-way stretch":
    "설계된 4방향 스트레치",
  "Feels sleek and cool to the touch":
    "매끈하고 시원한 촉감",
  "Hand pockets, one with a hidden card sleeve":
    "손 포켓, 한쪽에 숨은 카드 수납칸",
  "Cinchable shockcord hem":
    "조일 수 있는 쇼크코드 밑단",
  "Soft Flannel Fabric":
    "부드러운 플란넬 원단",
  "Soft":
    "부드러움",
  "PrimaLoft® insulation adds a layer of warmth":
    "한 겹 더 따뜻한 PrimaLoft® 충전재",
  "Hand pockets with hidden card sleeve":
    "숨은 카드 수납칸이 있는 손 포켓",
  "Internal drawcord lets you customize your fit":
    "안쪽 드로코드로 핏 조절",
  "Cinchable shockcord hems":
    "조일 수 있는 쇼크코드 밑단",
  "Warm":
    "따뜻함",
  "Light Support, A–C Cups":
    "라이트 서포트, A–C컵",
  "Intended for low-impact activities":
    "저강도 운동용",
  "Bonded underband won't constrict, dig in, or ride up":
    "본딩 밑밴드 — 조이거나 파고들거나 말려 올라가지 않음",
  "Pockets for optional, removable cups":
    "탈착식 컵을 넣을 수 있는 포켓",
  "Super-Soft Fabric":
    "아주 부드러운 원단",
  "Super-soft on the outside with a luxuriously sleek lining":
    "겉은 아주 부드럽고 안감은 매끄러움",
  "Added Lycra® fibre provides enhanced stretch and excellent shape retention over time":
    "늘어남과 형태 유지가 오래가는 라이크라® 섬유 함유",
  "Light Support, C/D Cups, Updated Design":
    "라이트 서포트, C/D컵, 디자인 개선",
  "Some slight adjustments have been made to this bra's design—we smoothed out the fabric under the bust, reshaped the back strap, and removed the darts to create a sleeker look and improved fit.":
    "가슴 아래 원단을 매끈하게 정리하고, 뒤 스트랩 모양을 바꾸고, 다트를 없애 더 깔끔한 모양과 나은 핏으로 디자인을 조금 다듬었습니다.",
  "Lightweight elastic underband is thoughtfully constructed to optimize comfort with low-profile seams and soft, brushed fabric":
    "솔기를 낮게 잡고 부드러운 기모 원단을 쓴 가벼운 고무 밑밴드",
  "Optional, removable cups provide coverage and shaping. Insert cups into the laser-cut pocket openings on the inside of bra":
    "탈착식 컵으로 커버력과 모양 보완 — 브라 안쪽 레이저 커팅 포켓에 넣어 사용",
  "High Rise, Full Length":
    "하이라이즈, 풀 기장",
  "Sits away from body, hip to hem":
    "엉덩이부터 밑단까지 몸에서 떨어지는 실루엣",
  "32.5\" inseam, intended to skim the floor for heights of 5'5\"-5'8\"":
    "인심 32.5\", 키 165–173cm 기준 바닥에 살짝 닿는 기장",
  "Hugs your body from waist to knee":
    "허리부터 무릎까지 몸에 밀착",
  "Flares out from the knee to hem":
    "무릎부터 밑단까지 플레어",
  "Back drop-in waistband pocket holds a card, key, or cell phone":
    "카드·열쇠·휴대폰이 들어가는 뒤 허리밴드 오픈 포켓",
  "Tight Fit, Waist Length":
    "타이트 핏, 허리 기장",
  "Contours your body":
    "몸선을 따라 감싸는 핏",
  "Soft Ribbed Modal Fabric":
    "부드러운 골지 모달 원단",
  "Soft, ribbed texture":
    "부드러운 골지 질감",
  "Naturally breathable":
    "자연스러운 통기성",
  "Added elastane improves stretch and shape retention":
    "늘어남과 형태 유지를 돕는 엘라스테인 함유",
  "High Rise, 25\" Length":
    "하이라이즈, 25\" 기장",
  "Intended to sit above ankle":
    "발목 위로 오는 기장",
  "No front seam for a flat, smooth silhouette":
    "앞 솔기가 없어 평평하고 매끈한 실루엣",
  "Front liner panel for extra coverage":
    "커버력을 높이는 앞 안감 패널",
  "Quick-Dry Everlux™ Fabric Panels":
    "빠르게 마르는 Everlux™ 원단 패널",
  "Everlux™ fabric panels are quick-drying":
    "빠르게 마르는 Everlux™ 원단 패널",
  "Soft, brushed feel":
    "부드러운 기모 촉감",
  "Light Support, B/C Cups":
    "라이트 서포트, B/C컵",
  "Moulded foam cups are lightweight and malleable":
    "가볍고 몸에 맞게 휘는 몰드 폼 컵",
  "Sweat-Wicking Fabric":
    "땀 흡수·배출 원단",
  "Sweat-Wicking Ribbed Fabric":
    "땀 흡수·배출 골지 원단",
  "Smooth, ribbed texture":
    "매끈한 골지 질감",
  "Slim fit skims your body":
    "몸선을 따라 가볍게 떨어지는 슬림 핏",
  "Zippered hand pockets":
    "지퍼 손 포켓",
  "Large, zippered back pocket with a hidden phone sleeve":
    "숨은 휴대폰 수납칸이 있는 큰 등판 지퍼 포켓",
  "No-bounce loop keeps your hood in place":
    "후드가 흔들리지 않게 잡아 주는 루프",
  "Thumbholes":
    "엄지 구멍",
  "Water-Repellent Fabric":
    "발수 원단",
  "Water-repellent":
    "발수",
  "UV protective":
    "자외선 차단",
  "UPF 40+ provides very good UV protection to only covered areas. This item's protection may be reduced with use, or if it gets stretched or wet. Sun exposure causes skin damage":
    "UPF 40+는 옷이 덮는 부위만 자외선을 잘 막아 줍니다. 오래 입거나 늘어나거나 젖으면 차단력이 떨어질 수 있습니다. 햇빛 노출은 피부를 상하게 합니다.",
  "Oversized Fit, Hip Length":
    "오버사이즈 핏, 힙 기장",
  "An exaggerated fit that feels extra roomy":
    "아주 넉넉하게 과장된 핏",
  "Zippered kangaroo pocket with hidden phone sleeve":
    "숨은 휴대폰 수납칸이 있는 지퍼 캥거루 포켓",
  "High neck for added coverage":
    "목을 더 덮는 하이넥",
  "Cinchable hem":
    "조일 수 있는 밑단",
  "Polartec® 200 Series Fleece Fabric":
    "Polartec® 200 Series 플리스 원단",
  "Polartec® 200 Series fleece provides warmth without weight":
    "무겁지 않게 따뜻한 Polartec® 200 Series 플리스",
  "Has the smooth look and feel of classic fleece":
    "클래식 플리스처럼 매끈한 겉모양과 촉감",
  "Polartec® is a registered trademark of MMI-IPCO, LLC":
    "Polartec®은 MMI-IPCO, LLC의 등록상표입니다.",
  "Relaxed Fit, Waist Length":
    "릴랙스드 핏, 허리 기장",
  "Kangaroo pocket with a hidden card sleeve":
    "숨은 카드 수납칸이 있는 캥거루 포켓",
  "Cotton-Blend Waffle-Knit Fabric":
    "면 혼방 와플 니트 원단",
  "Waffle-knit fabric is softly textured on the outside":
    "겉은 부드러운 와플 질감",
  "Smooth against your skin":
    "피부에 닿는 면은 매끈함",
  "Classic Fit, Hip Length":
    "클래식 핏, 힙 기장",
  "This classic fit floats away from your body and feels a touch roomier than our original Scuba Full-Zip Hoodie":
    "몸에서 살짝 떨어지는 클래식 핏 — 기존 Scuba 풀집 후디보다 조금 더 여유 있음",
  "Elastic zipper pull doubles as an emergency hair tie—remove it from the zipper and pull it out horizontally to snap it into a round elastic for your hair or your wrist":
    "비상용 머리끈이 되는 고무 지퍼 풀 — 지퍼에서 빼 옆으로 당기면 둥근 고무줄이 되어 머리나 손목에 사용",
  "Improved two-sided zipper guard protects your chin against chafe":
    "턱 쓸림을 막는 개선된 양면 지퍼 가리개",
  "Two-way metal zipper":
    "투웨이 메탈 지퍼",
  "Thoughtful design details like discreet stitching, lined pockets, and refined construction give it a clean, elevated look":
    "눈에 띄지 않는 스티치, 안감 댄 포켓, 정돈된 봉제로 깔끔하고 고급스러운 모양",
  "Luxuriously Soft Cotton-Blend SuperLoft™ Light Fabric":
    "아주 부드러운 면 혼방 SuperLoft™ Light 원단",
  "Brushed on both sides for luxurious softness":
    "양면 기모로 고급스럽게 부드러움",
  "Cozy fleece interior":
    "포근한 플리스 안감",
  "Has a compact, lofty feel and a lighter drape":
    "도톰하면서도 가볍게 떨어지는 촉감",
  "Soft ribbed panels at the sides, hem, and cuffs":
    "옆선·밑단·소매 끝의 부드러운 골지 패널",
  "Oversized fit is exaggerated and feels extra roomy. Compared to our original Scuba oversized joggers, these will feel baggier and less tapered from the thighs down to the cuffs":
    "과장되게 넉넉한 오버사이즈 핏 — 기존 Scuba 오버사이즈 조거보다 더 헐렁하고 허벅지부터 밑단까지 덜 좁아짐",
  "28\" inseam, intended to sit at ankle for heights of 5'5\"-5'8\"":
    "인심 28\", 키 165–173cm 기준 발목까지 오는 기장",
  "Discreet pockets along the front seams have a hidden card sleeve on one side":
    "앞 솔기를 따라 숨은 포켓, 한쪽에 숨은 카드 수납칸",
  "Roll the waistband down to wear the interior drawcord on the outside":
    "허리밴드를 접어 내리면 안쪽 드로코드를 밖으로 꺼내 착용 가능",
  "Elasticated cuffs":
    "고무 밑단",
  "Thoughtful design details like discreet stitching, signature curved seamlines, and refined construction give it a clean, elevated look":
    "눈에 띄지 않는 스티치, 시그니처 곡선 솔기, 정돈된 봉제로 깔끔하고 고급스러운 모양",
  "Soft ribbed panelling down the sides matches back to our Scuba sweatshirts":
    "Scuba 스웨트셔츠와 맞춘 옆선의 부드러운 골지 패널",
  "33\" inseam, intended to sit at ankle for heights of 5'5\"-5'8\"":
    "인심 33\", 키 165–173cm 기준 발목까지 오는 기장",
  "Back drop-in pocket":
    "뒤 오픈 포켓",
  "Hand pockets with card sleeve":
    "카드 수납칸이 있는 손 포켓",
  "Waistband lies flat and won't dig in":
    "평평하게 붙어 파고들지 않는 허리밴드",
  "Silky Lightweight Fabric":
    "실크처럼 가벼운 원단",
  "Feels silky and cool to the touch":
    "실크처럼 시원한 촉감",
  "Four-way stretch performance":
    "4방향 스트레치 퍼포먼스",
  "An easy fit that floats away from your body":
    "몸에서 살짝 떨어지는 편안한 핏",
  "Falls straight down from hip to hem":
    "엉덩이부터 밑단까지 곧게 떨어짐",
  "31\" inseam, intended to sit below the ankle for heights of 5'5\"-5'8\"":
    "인심 31\", 키 165–173cm 기준 발목 아래까지 오는 기장",
  "Shockcord at the waist to customize fit":
    "허리 쇼크코드로 핏 조절",
  "Peach-Fuzz Soft, Softstreme™ Fabric":
    "복숭아 솜털처럼 부드러운 Softstreme™ 원단",
  "Peach-fuzz soft texture":
    "복숭아 솜털 같은 부드러운 질감",
  "Feels smooth next to skin":
    "피부에 매끄러운 촉감",
  "Weighty drape":
    "묵직하게 떨어지는 드레이프",
  "Shortened length won't ride up on long runs or race day":
    "장거리 러닝이나 대회 날에도 말려 올라가지 않는 짧은 기장",
  "Silverescent™ technology, powered by X-STATIC®, inhibits the growth of odour-causing bacteria on the garment":
    "X-STATIC® 기반 Silverescent™ 기술로 옷에서 냄새를 일으키는 세균 번식 억제",
  "Seamless Construction":
    "심리스 구조",
  "Our seamless knitting technique uses fewer seams to engineer targeted texture and breathability into the garment for minimal chafe and maximum comfort":
    "솔기를 줄인 심리스 니트로 부위별 질감과 통기성을 살려 쓸림은 적고 편안함은 높음",
  "Ribbed cuffs and hem":
    "골지 소매 끝과 밑단",
  "Heavyweight Fleece Fabric":
    "헤비웨이트 플리스 원단",
  "Heavyweight":
    "묵직한 두께",
  "Stretchy":
    "신축성",
  "Soft and smooth on the outside":
    "겉은 부드럽고 매끈함",
  "Plush, fleecy interior":
    "도톰한 플리스 안감",
  "Oversized fit is an exaggerated roomy fit":
    "과장되게 넉넉한 오버사이즈 핏",
  "Wide at thigh, curves from knee to taper at hem":
    "허벅지는 넓고 무릎부터 밑단까지 곡선으로 좁아지는 배럴 레그",
  "30.5\" inseam, intended to puddle at shoes for heights of 5'5\"-5'8\"":
    "인심 30.5\", 키 165–173cm 기준 신발 위로 자연스럽게 주름지는 기장",
  "Ribbed waistband with a continuous drawcord":
    "끊김 없는 드로코드를 단 골지 허리밴드",
  "Zippered exterior pockets with a hidden phone sleeve":
    "숨은 휴대폰 수납칸이 있는 바깥 지퍼 포켓",
  "Zippered back pocket":
    "뒤 지퍼 포켓",
  "Hood cinches at the back to maintain peripheral visibility":
    "뒤에서 조여 옆 시야를 가리지 않는 후드",
  "Reflective details":
    "반사 디테일",
  "Water-Resistant SoftSeal™ Fabric":
    "방수 SoftSeal™ 원단",
  "Water-resistant":
    "생활 방수",
  "Windproof":
    "방풍",
  "Super-soft fleece backing":
    "아주 부드러운 플리스 안면",
  "Four-way stretch, water-repellent tech fleece fabric is brushed for warmth":
    "보온을 위해 기모 처리한 4방향 스트레치 발수 테크 플리스 원단",
  "Relaxed Fit, Calf Length":
    "릴랙스드 핏, 종아리 기장",
  "Relaxed fit feels roomy and can be worn over larger layers. Size down if you prefer a slimmer fit":
    "두꺼운 옷 위에도 입을 수 있는 넉넉한 릴랙스드 핏 — 슬림하게 입으려면 한 사이즈 작게",
  "Removable hood":
    "탈착식 후드",
  "Cinch the interior waist drawcord to customize your fit":
    "안쪽 허리 드로코드로 핏 조절",
  "Interior pockets hold the essentials":
    "필수품을 넣는 안쪽 포켓",
  "Close-fitting interior cuffs help hold in heat":
    "열을 가두는 몸에 붙는 안쪽 커프스",
  "Water-Repellent SoftMatte™ Fabric":
    "발수 SoftMatte™ 원단",
  "Ultra Warmth":
    "최고 수준 보온",
  "Designed for comfort in temperatures as cold as -30ºC/-22ºF":
    "영하 30ºC(-22ºF)까지 편안하도록 설계",
  "Oversized Fit, Knee Length":
    "오버사이즈 핏, 무릎 기장",
  "Oversized fit is purposefully large with exaggerated proportions. Size down if you prefer a slimmer fit":
    "일부러 크게 과장한 오버사이즈 핏 — 슬림하게 입으려면 한 사이즈 작게",
  "Zippered hand pockets, one with a hidden phone sleeve":
    "지퍼 손 포켓, 한쪽에 숨은 휴대폰 수납칸",
  "Zippered interior chest pockets":
    "안쪽 가슴 지퍼 포켓",
  "Interior cinches at the hem and back waist":
    "밑단과 뒤 허리 안쪽 조임",
  "Close-fitting internal cuffs":
    "몸에 붙는 안쪽 커프스",
  "Two side drop-in pockets fit your phone":
    "휴대폰이 들어가는 옆 오픈 포켓 2개",
  "Hidden pocket in the waistband has space for your card and keys":
    "카드와 열쇠가 들어가는 허리밴드 숨은 포켓",
  "Waistband drawcord keeps your leggings in place so you don't have to pull them up":
    "허리 드로코드로 레깅스가 흘러내리지 않아 끌어올릴 필요 없음",
  "Quick-Drying Everlux™ Fabric":
    "빠르게 마르는 Everlux™ 원단",
  "Our fastest-drying fabric":
    "가장 빨리 마르는 원단",
  "Feels cool and sleek on the inside, soft and brushed on the outside":
    "안쪽은 시원하고 매끈하며 겉은 부드러운 기모",
  "No front-rise seam creates a smooth look and feel, thanks to our No-Line™ construction":
    "No-Line™ 구조로 앞 밑위 솔기가 없어 매끈한 모양과 촉감",
  "Quick-Dry Everlux™ Fabric":
    "빠르게 마르는 Everlux™ 원단",
  "Our Fastest-Drying, Everlux™ Fabric":
    "가장 빨리 마르는 Everlux™ 원단",
  "Medium Support, B/C Cups":
    "미디엄 서포트, B/C컵",
  "Intended for medium-impact activities":
    "중강도 운동용",
  "Back cut-out for airflow":
    "통기를 위한 등판 컷아웃",
  "Laser-cut pocket openings for optional, removable cups":
    "탈착식 컵용 레이저 커팅 포켓",
  "Liner is smooth, sweat-wicking, and four-way stretch":
    "매끈하고 땀을 배출하는 4방향 스트레치 안감",
  "Ultra-Soft and Lightweight Nulu™ Fabric":
    "아주 부드럽고 가벼운 Nulu™ 원단",
  "This is an ultra-soft version of our Nulu™ fabric":
    "Nulu™ 원단을 한층 더 부드럽게 만든 버전",
  "Brushed for a luxurious feel and an elevated look":
    "고급스러운 촉감과 모양을 위한 기모 가공",
  "Fabric is double layered for coverage, support, and a seriously soft feel on both sides":
    "커버력과 서포트를 위한 2겹 원단, 양면 모두 아주 부드러움",
  "This collection's great for low-impact workouts like yoga or whenever you want to feel really, really comfortable":
    "요가 같은 저강도 운동이나 정말 편하게 있고 싶을 때 어울리는 컬렉션",
  "Hidden waistband pocket fits a card or key, and won't get in your way":
    "카드나 열쇠가 들어가고 거슬리지 않는 허리밴드 숨은 포켓",
  "Lined for Coverage, High Rise, 6\" Length":
    "비침 방지 안감, 하이라이즈, 6\" 기장",
  "Wear this light colour with confidence. Our white and light colours are lined for coverage. The second layer of fabric adds a slightly thicker feel":
    "밝은 색도 안심하고 입을 수 있습니다. 흰색과 밝은 색은 비침을 막는 안감을 댔고, 원단이 한 겹 더 있어 조금 더 도톰합니다.",
  "Discreet side pockets":
    "눈에 띄지 않는 옆 포켓",
  "Back drop-in pocket can hold a key, card, or phone":
    "열쇠·카드·휴대폰이 들어가는 뒤 오픈 포켓",
  "Light Support":
    "라이트 서포트",
  "Sizes 0-14 fit A/B cups":
    "사이즈 0–14는 A/B컵",
  "Sizes 16-20 fit C/D cups":
    "사이즈 16–20은 C/D컵",
  "Tight fit contours your body":
    "몸선을 따라 감싸는 타이트 핏",
  "Cropped length is cut above the waist—perfect with high-rise pants":
    "허리 위에서 끝나는 크롭 기장 — 하이라이즈 팬츠와 잘 어울림",
  "Built-in shelf bra for added support and coverage":
    "서포트와 커버력을 더하는 내장 쉘프 브라",
  "Intended to provide support for B–G cups":
    "B–G컵을 받치도록 설계",
  "Back crossover straps are placed to clear shoulder blades for minimal distractions and have varied widths for dimension":
    "견갑골을 피해 배치하고 폭을 달리한 뒤 크로스 스트랩",
  "Lightweight elastic underband is thoughtfully constructed with low-profile seams for optimal comfort":
    "솔기를 낮게 잡아 편안한 가벼운 고무 밑밴드",
  "Smooth, Sweat-Wicking Fabric":
    "매끈한 땀 흡수·배출 원단",
  "Smooth":
    "매끈함",
  "Medium Support, B–D Cups":
    "미디엄 서포트, B–D컵",
  "Medium support that doesn't feel restrictive":
    "답답하지 않은 미디엄 서포트",
  "Light Support, C/D Cups":
    "라이트 서포트, C/D컵",
  "Minimal construction and moulded cups give shaping and a lightweight, comfortable sensation":
    "최소한의 구조와 몰드 컵으로 가볍고 편안하게 모양을 잡음",
  "Removable cup inserts provide extra coverage":
    "더 많이 커버하는 탈착식 컵",
  "High-stretch underband sits comfortably on body and is easy to put on and take off":
    "몸에 편안히 붙고 입고 벗기 쉬운 고신축 밑밴드",
  "This full-zip sweater utilizes an Aran-knit technique and wool-and-alpaca wool yarn for textural dimension.":
    "아란 니트 기법과 울·알파카 원사로 입체적인 질감을 살린 풀집 스웨터입니다.",
  "It is finished with custom-developed suede zipper pulls and a leather logo patch at the hem.":
    "전용으로 개발한 스웨이드 지퍼 풀과 밑단의 가죽 로고 패치로 마무리했습니다.",
  "This lightweight jacket is designed with a bi-swing construction that allows for ease of movement.":
    "움직이기 편한 바이스윙 구조로 디자인한 가벼운 재킷입니다.",
  "The crisp-weather essential also has a peached microfiber shell that's incredibly soft.":
    "쌀쌀한 날씨에 꼭 필요한 이 재킷은 아주 부드러운 피치 가공 마이크로파이버 겉감을 썼습니다.",
  "This soft sweater combines two of Polo's most iconic design elements: a textural cable-knit motif and our signature embroidered Pony.":
    "폴로의 가장 상징적인 두 디자인, 입체적인 케이블 니트 모티프와 시그니처 포니 자수를 담은 부드러운 스웨터입니다.",
  "It's made with roving cotton yarn, which offers a dimensional look.":
    "입체적인 느낌을 주는 로빙 코튼 원사로 만들었습니다.",
  "This quarter-zip sweater combines a wool-and-cashmere blend from Italy with our iconic cable-knit design.":
    "이탈리아산 울·캐시미어 혼방에 상징적인 케이블 니트 디자인을 더한 쿼터집 스웨터입니다.",
  "Made for easy layering, this lightweight jacket is crafted with a cotton-blend cloth and garment-dyed for a relaxed look.":
    "겹쳐 입기 좋은 가벼운 재킷으로, 면 혼방 원단에 가먼트 다잉을 해 편안한 느낌을 냈습니다.",
  "To create this sweater, we've reinterpreted our iconic mesh fabric with combined cotton yarn and a fine-knit construction.":
    "상징적인 메시 원단을 합사 면사와 촘촘한 니트 구조로 새롭게 해석한 스웨터입니다.",
  "This short-sleeve sweater features two of Polo's most iconic design elements: a textural cable-knit motif and our signature embroidered Pony.":
    "폴로의 가장 상징적인 두 디자인, 입체적인 케이블 니트 모티프와 시그니처 포니 자수를 담은 반소매 스웨터입니다.",
  "This Relaxed Fit baseball jacket pairs a classic cable-knit design with wool-and-cashmere yarn that was spun in Italy.":
    "클래식한 케이블 니트 디자인에 이탈리아에서 방적한 울·캐시미어 원사를 더한 릴랙스드 핏 야구 재킷입니다.",
  "A quilted interior and down-alternative fill provide lightweight insulation.":
    "퀼팅 안감과 대체 다운 충전재로 가볍게 보온합니다.",
  "Cut for a relaxed fit, this Polo shirt is made from a knit interpretation of classic corduroy that includes extra stretch.":
    "릴랙스드 핏으로 재단했으며, 클래식 코듀로이를 니트로 재해석하고 신축성을 더한 원단으로 만든 폴로 셔츠입니다.",
  "This chunky-knit sweater is embroidered with our logo as well as \"New York\" at the front, celebrating our founder's home state and the place where Polo Ralph Lauren began.":
    "창립자의 고향이자 Polo Ralph Lauren이 시작된 곳을 기리며 앞판에 로고와 \"New York\"을 수놓은 청키 니트 스웨터입니다.",
  "This short-sleeve sweater combines a silhouette inspired by Ralph Lauren's timeless Polo shirt with combed cotton yarn and a double rib-knit technique.":
    "랄프 로렌의 클래식 폴로 셔츠에서 가져온 실루엣에 코밍 코튼 원사와 더블 리브 니트 기법을 더한 반소매 스웨터입니다.",
  "To create this sweater, we reinterpreted a silhouette inspired by Ralph Lauren's iconic Polo shirt with a textured-knit construction and fine-gauge cotton yarn.":
    "랄프 로렌의 상징적인 폴로 셔츠 실루엣을 질감 있는 니트 구조와 세번수 면사로 재해석한 스웨터입니다.",
  "This jacket is crafted from water-repellent taffeta and insulated with down-alternative fill to help keep you warm, dry, and comfortable.":
    "발수 태피터로 만들고 대체 다운 충전재를 넣어 따뜻하고 뽀송하고 편안하게 지켜 주는 재킷입니다.",
  "Luxurious Italian wool and our signature embroidered Pony elevate this quarter-zip sweater.":
    "고급스러운 이탈리아산 울과 시그니처 포니 자수로 완성한 쿼터집 스웨터입니다.",
  "Italian wool and cashmere is cable-knit for a soft, chunky texture to create this relaxed-fitting pullover featuring a half-zip placket.":
    "이탈리아산 울과 캐시미어를 케이블 니트로 짜 부드럽고 도톰한 질감을 살린, 하프집 플래킷의 릴랙스드 핏 풀오버입니다.",
  "Our signature embroidered Pony accents the chest.":
    "가슴에 시그니처 포니 자수를 넣었습니다.",
  "This slim-fitting crewneck cardigan is made with chunky cashmere yarn in our iconic cable-knit construction.":
    "청키한 캐시미어 원사를 상징적인 케이블 니트로 짠 슬림 핏 크루넥 카디건입니다.",
  "This piece combines two of Ralph Lauren's most celebrated design elements: the iconic Polo shirt silhouette and cable-knit construction.":
    "랄프 로렌이 가장 아끼는 두 디자인, 폴로 셔츠 실루엣과 케이블 니트 구조를 합친 제품입니다.",
  "Cut for a slim fit, this shirt is made with combed cotton and is garment-washed for highs and lows throughout the fabric.":
    "슬림 핏으로 재단했으며, 코밍 코튼으로 만들고 가먼트 워싱으로 원단 전체에 자연스러운 농담을 냈습니다.",
  "Cable-knit with a soft blend of Italian wool and carded cashmere, this buttoned crewneck cardigan is accented with our signature embroidered Pony at the chest.":
    "이탈리아산 울과 카디드 캐시미어의 부드러운 혼방을 케이블 니트로 짠 단추 크루넥 카디건으로, 가슴에 시그니처 포니 자수를 넣었습니다.",
  "Reimagining Polo's iconic cable‑knit sweater, this jacket is crafted from a luxurious Italian wool‑and‑cashmere blend with a fully lined, lightly filled quilted twill interior.":
    "폴로의 상징적인 케이블 니트 스웨터를 재해석한 재킷으로, 고급스러운 이탈리아산 울·캐시미어 혼방에 가볍게 충전한 퀼팅 트윌 안감을 전체에 댔습니다.",
  "Engraved logo buttons accent the snapped placket, complemented by rib‑knit trim and our signature embroidered Pony at the chest.":
    "로고를 새긴 단추가 스냅 플래킷을 장식하고, 리브 니트 트림과 가슴의 시그니처 포니 자수가 어우러집니다.",
  "Cable-knit with a soft wool-and-cashmere-blend, this medium-weight V-neck sweater is designed in a slim silhouette and accented by our signature embroidered Pony.":
    "부드러운 울·캐시미어 혼방을 케이블 니트로 짠 미디엄 웨이트 브이넥 스웨터로, 슬림한 실루엣에 시그니처 포니 자수를 넣었습니다.",
  "The timeless silhouette of this V-neck cardigan is complemented by the exceptional softness of cashmere, a substantial jersey stitch, and elongated rib-knit trims.":
    "변함없는 실루엣의 브이넥 카디건으로, 캐시미어의 뛰어난 부드러움과 도톰한 저지 조직, 길게 뺀 리브 니트 트림이 어우러집니다.",
  "This short-sleeve sweater pairs a miniature version of our signature cable‑knit motif with classic Henley design elements.":
    "시그니처 케이블 니트 모티프를 작게 줄여 클래식 헨리 디자인과 짝지은 반소매 스웨터입니다.",
  "Knit with medium‑weight cotton yarn, it features a buttoned half-placket finished with lustrous shell buttons and is accented with our signature embroidered Pony.":
    "미디엄 웨이트 면사로 짰으며, 광택 있는 자개 단추로 마감한 하프 플래킷과 시그니처 포니 자수가 특징입니다.",
  "Finely crafted with thick-gauge wool-and-cashmere–blend yarns, this crewneck sweater showcases an intarsia-knit and embroidered version of the iconic Polo Bear in a signature Ralph Lauren ensemble.":
    "굵은 게이지의 울·캐시미어 혼방 원사로 정교하게 짠 크루넥 스웨터로, 랄프 로렌 시그니처 차림의 Polo Bear를 인타르시아 니트와 자수로 표현했습니다.",
  "Our monogram logo is cross-stitched at the left hem.":
    "왼쪽 밑단에 모노그램 로고를 크로스 스티치로 넣었습니다.",
  "Slim Fit: a narrow shoulder and gently tapered waist.":
    "슬림 핏 — 좁은 어깨와 완만하게 좁아지는 허리",
  "Intended to hit at the hip.":
    "엉덩이에 닿는 기장입니다.",
  "US size 8 has a 27.5\" back body length and a 33\" sleeve length.":
    "US 8 사이즈 기준 뒤 총장 27.5\"(약 69.9cm), 소매 길이 33\"(약 83.8cm)입니다.",
  "Back body length and sleeve length are taken from the center back of the neck.":
    "뒤 총장과 소매 길이는 목 뒤 중앙에서 잰 값입니다.",
  "Sleeve length changes 0.25\" between sizes.":
    "소매 길이는 사이즈마다 0.25\"(약 0.6cm)씩 달라집니다.",
  "Point collar.":
    "포인트 칼라",
  "Long sleeves with buttoned barrel cuffs.":
    "단추 배럴 커프스를 단 긴소매",
  "Stretch Slim Fit: a narrow shoulder and gently tapered waist reinforced by stretch.":
    "스트레치 슬림 핏 — 좁은 어깨와 완만하게 좁아지는 허리에 신축성을 더함",
  "US size 8 has a 28.5\" back body length and a 33\" sleeve length.":
    "US 8 사이즈 기준 뒤 총장 28.5\"(약 72.4cm), 소매 길이 33\"(약 83.8cm)입니다.",
  "Body length and sleeve length are taken from the center back of the neck.":
    "총장과 소매 길이는 목 뒤 중앙에서 잰 값입니다.",
  "Button-down point collar.":
    "버튼다운 포인트 칼라",
  "Back yoke.":
    "등판 요크",
  "Shirttail hem.":
    "셔츠테일 밑단",
  "Multicolored signature embroidered Pony at the left chest.":
    "왼쪽 가슴에 멀티컬러 시그니처 포니 자수",
  "Model is 5'10\" (178 cm) and wears a US size 4.":
    "모델 키 178cm · US 4 사이즈 착용",
  "Knit with thick-gauge wool-blend yarn, this relaxed-fitting sweater is modeled after the classic striped rugby shirt, with a contrast collar, split placket, and lustrous shell buttons.":
    "굵은 게이지 울 혼방 원사로 짠 릴랙스드 핏 스웨터로, 클래식한 줄무늬 럭비 셔츠를 본떠 배색 칼라, 트임 플래킷, 광택 있는 자개 단추를 달았습니다.",
  "Our signature embroidered Pony accents the left chest.":
    "왼쪽 가슴에 시그니처 포니 자수를 넣었습니다.",
  "Removable down-filled hood, adjustable two ways":
    "두 방향으로 조절되는 탈착식 다운 후드",
  "Down-filled placket with hidden snap closures over two-way zipper":
    "투웨이 지퍼 위 히든 스냅 다운 플래킷",
  "Two fleece-lined zippered hand pockets, one zippered security pocket underneath placket":
    "플리스 안감 지퍼 손 포켓 2개, 플래킷 아래 지퍼 보안 포켓 1개",
  "Two interior drop-in pockets":
    "안쪽 오픈 포켓 2개",
  "Fixed snorkel hood with adjustable drawcord":
    "드로코드로 조절되는 고정형 스노클 후드",
  "Placket with hidden coin snaps over two-way zipper":
    "투웨이 지퍼 위 히든 코인 스냅 플래킷",
  "Drawcord at waist":
    "허리 드로코드",
  "Two exterior zippered hand pockets, two upper welt pockets with hidden snap closures":
    "바깥 지퍼 손 포켓 2개, 히든 스냅 상단 웰트 포켓 2개",
  "As a boy growing up in the Bronx, Mr. Lauren loved going to Yankee Stadium™ to watch his hometown heroes play ball.":
    "브롱크스에서 자란 랄프 로렌은 어린 시절 양키 스타디움™에서 고향 팀의 경기를 즐겨 보았습니다.",
  "This brushed velour jacket celebrates Mr. Lauren's long-standing love of the Bronx Bombers™ and the game of baseball with New York Yankees™ logo patches.":
    "이 기모 벨루어 재킷은 New York Yankees™ 로고 패치로 랄프 로렌의 오랜 브롱크스 바머스™ 사랑과 야구에 대한 애정을 기립니다.",
  "Raglan sleeves":
    "래글런 소매",
  "Side A:":
    "A면:",
  "Kind High Pile Fleece with Ripstop enforcements on shoulders, cuffs, hem, and pocket openings":
    "어깨·커프스·밑단·포켓 입구를 립스톱으로 보강한 Kind High Pile Fleece",
  "Two hand pockets with hidden snap closure":
    "히든 스냅 손 포켓 2개",
  "Side B:":
    "B면:",
  "Cotton Nylon Mini Ripstop":
    "Cotton Nylon Mini Ripstop 원단",
  "Two side-entry hand pockets with hidden snap closure":
    "히든 스냅 사이드 손 포켓 2개",
  "Packable into interior left pocket. Converts into a zippered bag with a carrying strap":
    "안쪽 왼쪽 포켓에 접어 넣으면 손잡이 스트랩이 달린 지퍼 가방이 됩니다",
  "Down-filled adjustable hood with drawcord":
    "드로코드로 조절하는 다운 충전 후드",
  "Removable interior backpack straps for hands-free carrying capabilities":
    "손을 자유롭게 하는 탈착식 안쪽 백팩 스트랩",
  "Two fleece-lined zippered hand pockets":
    "플리스 안감 지퍼 손 포켓 2개",
  "Two interior mesh drop-in pockets":
    "안쪽 메시 드롭인 포켓 2개",
  "Adjustable snorkel hood":
    "조절 가능한 스노클 후드",
  "Recessed rib knit cuffs reinforced with CORDURA®":
    "CORDURA®로 보강한 안쪽 리브 니트 커프스",
  "Two exterior zippered pockets":
    "바깥 지퍼 포켓 2개",
  "Fixed hood with hidden cord lock":
    "히든 코드록 고정 후드",
  "Placket with hidden snap closures over two-way zipper":
    "투웨이 지퍼 위 히든 스냅 플래킷",
  "Exposed bottom snap":
    "밑단 노출 스냅",
  "Elastic drawcord at hem":
    "밑단 탄성 드로코드",
  "Elasticized cuffs":
    "밴딩 커프스",
  "Two exterior zippered welt pockets":
    "바깥 지퍼 웰트 포켓 2개",
  "Underarm gussets prevent constriction and increase mobility":
    "겨드랑이 거싯으로 조임 없이 움직임이 편함",
  "Two exterior pockets with hidden snap-button closures":
    "히든 스냅 단추 바깥 포켓 2개",
  "Adjustable hem":
    "조절 가능한 밑단",
  "Two zippered front pockets":
    "앞 지퍼 포켓 2개",
  "Packable pocket on wearer's right side":
    "오른쪽 포켓에 접어 넣을 수 있음",
  "Waist features interior drawcord to customize fit":
    "허리 안쪽 드로코드로 핏 조절",
  "Two exterior fleece-lined zippered hand pockets":
    "플리스 안감 바깥 지퍼 손 포켓 2개",
  "Placket with hidden snap closure over two-way zipper":
    "투웨이 지퍼 위 히든 스냅 플래킷",
  "Two fleece-lined zippered hand pockets, one zippered pocket on sleeve":
    "플리스 안감 지퍼 손 포켓 2개, 소매 지퍼 포켓 1개",
  "One interior drop-in pocket":
    "안쪽 드롭인 포켓 1개",
  "Sueded tricot chin guard":
    "스웨이드 느낌 트리코 친가드",
  "One interior zippered security pocket":
    "안쪽 지퍼 보안 포켓 1개",
  "Fixed hood with adjustable drawcords":
    "드로코드로 조절하는 고정 후드",
  "Interior drawcord at waist":
    "허리 안쪽 드로코드",
  "Elastic cuffs":
    "밴딩 커프스",
  "Down-filled snorkel hood is adjustable two ways":
    "두 방향으로 조절하는 다운 충전 스노클 후드",
  "Back of the waist is elasticized for enhanced fit and comfort":
    "뒤 허리 밴딩으로 핏과 편안함을 더함",
  "Two fleece-lined upper hand pockets, two lower patch pockets with snap closures":
    "플리스 안감 상단 손 포켓 2개, 스냅 하단 패치 포켓 2개",
  "3 interior pockets: 1 security pocket with zipper closure and 2 mesh drop-in pockets":
    "안쪽 포켓 3개: 지퍼 보안 포켓 1개, 메시 드롭인 포켓 2개",
  "Adjustable straps":
    "조절식 스트랩",
  // 폴로 아동 — 확장 수집분 (2026-12-15)
  "A cable-knit pattern along with our signature embroidered Pony lend classic Polo style.":
    "케이블 니트 패턴과 시그니처 포니 자수가 클래식한 폴로 스타일을 완성합니다.",
  "A removable hood adds protection from rainy weather.":
    "탈착식 후드가 비 오는 날씨를 막아 줍니다.",
  "A teddy fleece collar adds an extra-cute finish.":
    "테디 플리스 칼라로 한층 귀엽게 마무리했습니다.",
  "An icon sporting an icon, our Polo Bear from 1992 wears the Ralph Lauren American flag sweater on this cotton layer.":
    "아이콘이 아이콘을 입었습니다. 1992년에 탄생한 폴로 베어가 랄프 로렌의 성조기 스웨터를 입은 모습을 담은 코튼 니트입니다.",
  "At the chest, our iconic embroidered Pony adds a signature Polo finish.":
    "가슴의 포니 자수로 폴로다운 마무리를 더했습니다.",
  "At the left chest, it is intricately embroidered with our signature Pony.":
    "왼쪽 가슴에 시그니처 포니를 정교하게 수놓았습니다.",
  "Designed for chilly, rainy weather, this parka is developed with water-resistant fabric and 650-fill-power down.":
    "쌀쌀하고 비 오는 날씨를 위해 방수 원단과 650 필파워 다운으로 만든 파카입니다.",
  "Developed with a packable design, it comes with a drawstring pouch for on-the-go storage.":
    "작게 접어 넣을 수 있는 패커블 디자인이며, 휴대용 드로스트링 파우치가 함께 제공됩니다.",
  "Embroidered with the iconic Polo Pony, this cable-knit sweater is a classic Ralph Lauren layer.":
    "폴로 포니 자수를 넣은 케이블 니트 스웨터로, 랄프 로렌의 클래식한 레이어드 아이템입니다.",
  "Great for blustery days, this vest is designed with a water-repellent fabric and 650-fill-power down fill.":
    "바람 부는 날에 좋은 베스트로, 발수 원단과 650 필파워 다운 충전재로 만들었습니다.",
  "It is detailed with 13 embroidered stars inspired by early American flags.":
    "초기 미국 국기에서 영감을 얻은 별 13개를 수놓았습니다.",
  "It packs into its own pocket for easy storage and transport.":
    "자체 포켓에 접어 넣을 수 있어 보관과 휴대가 간편합니다.",
  "Knit with medium-weight cotton, this cardigan features a mini-cable pattern and our beloved Polo Bear in a signature Ralph Lauren look.":
    "미디엄 웨이트 코튼으로 짠 카디건으로, 미니 케이블 패턴과 폴로 베어가 랄프 로렌다운 멋을 냅니다.",
  "Knit with soft cotton yarns, The Iconic Flag Sweater reflects Ralph Lauren's long-standing love of American style.":
    "부드러운 코튼 원사로 짠 아이코닉 플래그 스웨터는 아메리칸 스타일에 대한 랄프 로렌의 오랜 애정을 담고 있습니다.",
  'Made with a water-repellent cotton-blend twill, it can either be worn on its own or zipped onto a "P-Layer 2" piece (sold separately) for added insulation.':
    '발수 코튼 혼방 트윌로 만들었으며, 단독으로 입거나 "P-Layer 2"(별도 판매)에 지퍼로 연결해 보온성을 높일 수 있습니다.',
  "Made with medium-weight combed cotton, this cardigan is a cute season-spanning layer.":
    "미디엄 웨이트 코밍 코튼으로 만든 카디건으로, 사계절 내내 귀엽게 걸치기 좋습니다.",
  "Made with water-repellent fabric, this quilted jacket features an insulating fill and a removable drawstring hood.":
    "발수 원단으로 만든 퀼티드 재킷으로, 보온 충전재와 드로스트링이 달린 탈착식 후드를 갖췄습니다.",
  "Our embroidered Pony adds a signature Polo finish.":
    "포니 자수로 폴로다운 마무리를 더했습니다.",
  "Our embroidered Pony adds a signature finish.":
    "시그니처 포니 자수로 마무리했습니다.",
  "Perfect for when temperatures dip, this cable-knit sweater is made with soft combed cotton and embroidered with our signature Pony.":
    "기온이 떨어질 때 입기 좋은 케이블 니트 스웨터로, 부드러운 코밍 코튼에 시그니처 포니 자수를 넣었습니다.",
  "Soft combed cotton and our iconic embroidered Pony make this cardigan a smart layer for any season.":
    "부드러운 코밍 코튼과 포니 자수로 어느 계절에나 단정하게 걸치기 좋은 카디건입니다.",
  "Soft cotton yarn and our iconic embroidered Pony make this cardigan a great layer for any season.":
    "부드러운 코튼 원사와 포니 자수로 어느 계절에나 걸치기 좋은 카디건입니다.",
  "Teddy fleece lining at the upper body and hood makes it extra cozy.":
    "상체와 후드 안쪽의 테디 플리스 안감이 한층 포근합니다.",
  "This V-neck sweater is made with combed cotton and then washed for added softness.":
    "코밍 코튼으로 만든 뒤 워싱해 더욱 부드러운 브이넥 스웨터입니다.",
  "This cable-knit cardigan is crafted with combed cotton yarn and finished with our iconic embroidered Pony for cute Polo style.":
    "코밍 코튼 원사로 짜고 포니 자수로 마무리해 귀여운 폴로 스타일을 살린 케이블 니트 카디건입니다.",
  "This cable-knit full-zip sweater features the iconic Polo Bear and our logo embroidered at the left chest for a signature look.":
    "폴로 베어와 왼쪽 가슴의 로고 자수로 시그니처 룩을 완성한 케이블 니트 풀집 스웨터입니다.",
  "This cardigan achieves an adorable heritage-inspired look with its shawl-collar silhouette, braided faux-leather buttons, and our signature cable-knit pattern.":
    "숄 칼라 실루엣, 꼰 인조 가죽 단추, 시그니처 케이블 니트 패턴으로 헤리티지 감성의 사랑스러운 룩을 완성한 카디건입니다.",
  "This cotton-blend hoodie is made with ultrasoft and lightweight fleece and then washed for even greater comfort.":
    "아주 부드럽고 가벼운 플리스로 만든 뒤 워싱해 한층 편안한 코튼 혼방 후디입니다.",
  "This crewneck sweater is cable-knit with medium-weight combed cotton and finished with our signature embroidered Pony.":
    "미디엄 웨이트 코밍 코튼을 케이블 니트로 짜고 시그니처 포니 자수로 마무리한 크루넥 스웨터입니다.",
  "This crewneck sweater utilizes more than 20 different yarns to depict our beloved Polo Bear dressed for a day of fishing.":
    "20가지가 넘는 원사로 낚시하러 나선 폴로 베어를 표현한 크루넥 스웨터입니다.",
  "This jacket features water-repellent ripstop fabric, 650-fill-power down, and a removable hood for added protection.":
    "발수 립스톱 원단, 650 필파워 다운, 보호력을 더하는 탈착식 후드를 갖춘 재킷입니다.",
  "This jacket is developed with 650-fill-power down and wide-wale cotton corduroy that's treated to repel water.":
    "650 필파워 다운과 발수 처리한 와이드 웨일 코튼 코듀로이로 만든 재킷입니다.",
  "This layering piece gets a Polo upgrade with combed cotton yarn and our signature embroidered Pony.":
    "코밍 코튼 원사와 시그니처 포니 자수로 폴로답게 완성한 레이어드 아이템입니다.",
  "This maritime-inspired set includes a sailor-collar sweater and skirt that are made with medium-weight combed cotton knit in a classic cable pattern.":
    "마린 무드의 세트로, 미디엄 웨이트 코밍 코튼을 클래식 케이블 패턴으로 짠 세일러 칼라 스웨터와 스커트로 구성됩니다.",
  "This mockneck jacket is crafted from a water-repellent fabric and insulated with a down-alternative fill.":
    "발수 원단으로 만들고 대체 다운 충전재를 넣은 모크넥 재킷입니다.",
  "This modern interpretation of the classic toggle coat is crafted from a knit fabric that is felted for exceptional softness.":
    "클래식한 토글 코트를 현대적으로 재해석한 제품으로, 펠트 가공한 니트 원단이 남다르게 부드럽습니다.",
  "This sweater combines the silhouette of our iconic Polo shirt with combed cotton yarns and our signature cable-knit pattern.":
    "상징적인 폴로 셔츠 실루엣에 코밍 코튼 원사와 시그니처 케이블 니트 패턴을 더한 스웨터입니다.",
  "This sweater reimagines our iconic Polo shirt with medium-weight combed cotton in a mini cable-knit pattern.":
    "상징적인 폴로 셔츠를 미디엄 웨이트 코밍 코튼의 미니 케이블 니트로 재해석한 스웨터입니다.",
  "This sweatshirt is made with cotton-blend fleece and washed for enhanced softness.":
    "코튼 혼방 플리스로 만든 뒤 워싱해 더욱 부드러운 스웨트셔츠입니다.",
  "This ultrasoft cardigan is accented with seed-stitched trim for a textural twist on a classic.":
    "아주 부드러운 카디건으로, 씨드 스티치 트림이 클래식한 디자인에 질감을 더합니다.",
  "This unisex jacket is part of our versatile P-Layer system, which allows for customization of warmth between seasons in pure Polo style.":
    "다양하게 활용하는 P-Layer 시스템의 남녀공용 재킷으로, 계절에 따라 보온을 조절하며 폴로다운 스타일을 즐길 수 있습니다.",
  "This version of our iconic cable-knit sweater is made with combed cotton yarn and washed for added softness.":
    "상징적인 케이블 니트 스웨터를 코밍 코튼 원사로 만들고 워싱해 더욱 부드럽게 완성했습니다.",
  "This version of our iconic cable-knit sweater is made with medium-weight combed cotton and washed for added softness.":
    "상징적인 케이블 니트 스웨터를 미디엄 웨이트 코밍 코튼으로 만들고 워싱해 더욱 부드럽게 완성했습니다.",
  "With its corduroy details and roomy pockets, this layer combines the look of our signature barn jacket with water-repellent fabric and lightweight, down-alternative fill.":
    "코듀로이 디테일과 넉넉한 포켓으로 시그니처 반 재킷의 멋을 살리고, 발수 원단과 가벼운 대체 다운 충전재를 더했습니다.",
  "With its corduroy details and roomy pockets, this version of our signature barn jacket is crafted with water-repellent shell fabric and insulated with down-alternative fill.":
    "코듀로이 디테일과 넉넉한 포켓을 갖춘 시그니처 반 재킷으로, 발수 겉감에 대체 다운 충전재를 넣었습니다.",
};

const FIT_KO = {
  'Regular Fit: wider at the chest while still maintaining a modern silhouette.': {
    label: '레귤러 핏',
    text: '가슴은 넉넉하면서도 모던한 실루엣을 유지합니다.',
  },
  'Slim fit.': { label: '슬림 핏', text: null },
  'Slim fit. Intended to hit at the hip.': { label: '슬림 핏', text: '엉덩이에 닿는 기장입니다.' },
  'Relaxed fit. Intended to hit at the hip.': { label: '릴랙스드 핏', text: '엉덩이에 닿는 기장입니다.' },
  'Straight, slightly slim fit. Intended to hit at the hip.': {
    label: '스트레이트 핏',
    text: '약간 슬림하고 엉덩이에 닿는 기장입니다.',
  },
};

// ── 패턴 ─────────────────────────────────────────────────────────

const SIZE_NAME = { 'extra small': 'XS', small: 'S', medium: 'M', large: 'L', 'extra large': 'XL' };
const MEASURE_KO = {
  'body length': '총장',
  shoulder: '어깨너비',
  chest: '가슴둘레',
  'sleeve length': '소매 길이',
};
const cm = (inch) => `${Math.round(inch * 2.54 * 10) / 10}cm`;

/** `Size medium has a 26.75" body length (front and back), a 16" shoulder, and a 40" chest.` */
function koSizeSentence(s) {
  const m = s.match(/^Size (extra small|small|medium|large|extra large) has (.+)\.$/i);
  if (!m) return null;
  // `(front and back)` 안의 and 에서 쪼개지지 않게 먼저 표시로 바꿔 둔다
  const parts = m[2].replace(/ \(front and back\)/gi, ' (front+back)').split(/,\s*(?:and\s+)?|\s+and\s+/);
  const out = [];
  for (const p of parts) {
    const pm = p.trim().match(/^an? ([\d.]+)" (body length|shoulder|chest|sleeve length)( \(front\+back\))?$/i);
    if (!pm) return null; // 하나라도 모르면 통째로 포기 — 반만 옮긴 치수는 틀린 치수다
    const inch = Number(pm[1]);
    out.push(`${MEASURE_KO[pm[2].toLowerCase()]} ${cm(inch)} (${pm[1]}"${pm[3] ? ', 앞뒤 동일' : ''})`);
  }
  // 치수마다 한 줄 — 한 줄에 몰면 어느 숫자가 어느 부위인지 읽기 어렵다
  return { size: SIZE_NAME[m[1].toLowerCase()], items: out };
}

/** `Model is 6'1" (185 cm) and wears a size medium.` */
function koModelSentence(s) {
  const m = s.match(/^Model is .+?\((\d+) cm\) and wears a size (extra small|small|medium|large|extra large)\.$/i);
  if (!m) return null;
  return `모델 키 ${m[1]}cm · ${SIZE_NAME[m[2].toLowerCase()]} 사이즈 착용`;
}

/** 마침표 뒤 대문자에서 문장을 나눈다. `26.75"` 같은 숫자 안의 점은 안 건드린다. */
// `Mr. Lauren` 의 점에서 나누면 문장 반쪽 두 개가 된다 (폴로 Yankees 재킷)
const splitSentences = (line) => norm(line).split(/(?<!\b(?:Mr|Mrs|Ms|Dr|St)\.)(?<=\.)\s+(?=[A-Z])/);

// 고시(material · care · origin)가 이미 말하는 것, 그리고 화면에 둘 이유가 없는 것
const MATERIAL_OR_CARE =
  /^(\d+% |Body: \d+%|Cotton\.$|Imported\.$|Hand wash|Machine wash|Dry clean)/i;
/*
 * `#` 줄은 사람이 채우는 메모 자리이고, 숫자만 있는 줄은 `Style Number` 다음 줄의 코드다 —
 * 등록기(스크래핑 intake)가 만든 details.txt 모양이다(2026-11-15 폴로 10건).
 */
const NOISE =
  /^(#.*|[0-9]{3,}|Details|Overall Fit|Based on User Reviews|Runs Small|Runs Large|Style Number:?.*|Style:|By choosing our cotton|This product is sourced via|Fit$)/i;

// ── 브랜드별 파서 ─────────────────────────────────────────────────

function parsePolo(text) {
  const lines = text.split('\n').map(norm).filter(Boolean);
  let fit = null;
  const detail = [];
  const sizing = [];
  let sizeName = null;
  const model = [];
  const unknown = [];

  for (const line of lines) {
    if (NOISE.test(line) || /CAD$/.test(line)) continue;
    if (FIT_KO[line]) {
      fit = FIT_KO[line];
      continue;
    }
    for (const s of splitSentences(line)) {
      if (MATERIAL_OR_CARE.test(s)) continue;
      const size = koSizeSentence(s);
      if (size) {
        sizeName = size.size;
        sizing.unshift(...size.items);
        continue;
      }
      const mod = koModelSentence(s);
      if (mod) {
        model.push(mod);
        continue;
      }
      const ko = LINE_KO[s];
      if (!ko) {
        unknown.push(s);
        detail.push(s);
      } else if (/잰 값|달라집니다/.test(ko)) sizing.push(ko);
      else detail.push(ko);
    }
  }

  const groups = [];
  if (detail.length) groups.push({ label: '디테일', values: detail });
  if (sizing.length) groups.push({ label: sizeName ? `실측 · ${sizeName} 기준` : '실측', values: sizing });
  if (model.length) groups.push({ label: '모델', values: model });
  return { description: null, fit, groups, unknown };
}

const CG_KEYS = new Set(['ORIGIN', 'DISC', 'HOOD TRIM', 'Temperature Rating']);

/**
 * 캐나다구스 보온 등급 줄. `5°C TO -5°C | TEI1` → `5°C ~ -5°C (TEI 1)`,
 * `-30°C & Below | TEI 5` → `-30°C 이하 (TEI 5)`. 아니면 null.
 */
function cgTemp(l) {
  const range = l.match(/^(-?\d+°C)\s*to\s*(-?\d+°C)(?:\s*\|\s*TEI\s*(\d))?$/i);
  if (range) return `${range[1]} ~ ${range[2]}${range[3] ? ` (TEI ${range[3]})` : ''}`;
  const below = l.match(/^(-?\d+°C)\s*(?:&|and)\s*below(?:\s*\|\s*TEI\s*(\d))?$/i);
  if (below) return `${below[1]} 이하${below[2] ? ` (TEI ${below[2]})` : ''}`;
  return null;
}

function parseCanadaGoose(text) {
  const lines = text
    .split('\n')
    .map(norm)
    .filter((l) => l && !l.startsWith('#'));
  const descParts = [];
  const bullets = [];
  let temp = null;
  let i = 0;

  // 첫 키 줄 전까지가 설명 문단이다
  for (; i < lines.length; i++) {
    if (CG_KEYS.has(lines[i]) || /^Style( Number)?:?$/.test(lines[i])) break;
    descParts.push(lines[i]);
  }
  for (; i < lines.length; i++) {
    const l = lines[i];
    if (/^Style( Number)?:?$/.test(l)) break; // 그 뒤는 스타일 번호·가격·고시값
    if (CG_KEYS.has(l)) {
      if (l === 'Temperature Rating') temp = lines[i + 1] ?? null;
      i++; // 값 줄을 건너뛴다. 원산지·디스크·트림은 고시와 옵션이 말한다
      continue;
    }
    // 키 없이 줄로만 온 보온 등급 — `-30°C & Below | TEI 5`
    if (!temp && cgTemp(l)) {
      temp = cgTemp(l);
      continue;
    }
    bullets.push(l);
  }

  const unknown = [];
  const description = descParts.length ? descParts.join(' ') : null;
  const values = bullets.map((b) => {
    const ko = LINE_KO[b];
    if (!ko) unknown.push(b);
    return ko ?? b;
  });
  const groups = [];
  if (temp) groups.push({ label: '보온 등급', values: [cgTemp(temp) ?? temp.replace(/ to /i, ' ~ ')] });
  if (values.length) groups.push({ label: '디테일', values });
  return { description, fit: null, groups, unknown };
}

/** 노비스 · 투미 — 설명 문단 하나뿐이다. `Style Number` 앞까지. */
function parseParagraph(text) {
  const lines = text
    .split('\n')
    .map(norm)
    .filter((l) => l && !l.startsWith('#'));
  const desc = [];
  for (const l of lines) {
    if (/^Style( Number)?:?$/.test(l) || /CAD$/.test(l)) break;
    desc.push(l);
  }
  return { description: desc.length ? desc.join(' ') : null, fit: null, groups: [], unknown: [] };
}

/** 룰루레몬 — `제목(Click to Close)` 아코디언. 소재·관리 구획은 고시가 맡는다. */
function parseLululemon(text) {
  const lines = text.split('\n').map(norm).filter((l) => l && l !== '•');
  const sections = [];
  let cur = { h: null, lines: [] };
  let afterStyle = false;
  for (const l of lines) {
    /*
     * 등록기가 만든 details.txt 는 페이지 제목 · `Style Number` · 코드 · `#` 메모만 담는다.
     * 그걸 설명 문단으로 읽어 상세에 `# 아래는 사람이 채운다 …` 가 그대로 나갔다 (2026-12-14, 49개).
     */
    if (afterStyle) {
      afterStyle = false;
      if (/^[a-z0-9]{6,}$/i.test(l)) continue;
    }
    if (/^Style Number/i.test(l)) {
      afterStyle = true;
      continue;
    }
    if (NOISE.test(l) || /^Shop the .+\| ?lululemon$/i.test(l)) continue;
    const m = l.match(/^(.+)\(Click to Close\)$/);
    if (m) {
      sections.push(cur);
      cur = { h: m[1], lines: [] };
    } else if (!/CAD$/.test(l)) cur.lines.push(l);
  }
  sections.push(cur);

  const unknown = [];
  const tr = (v) => {
    const ko = LINE_KO[v];
    if (!ko) unknown.push(v);
    return ko ?? v;
  };
  let description = null;
  const groups = [];
  for (const s of sections) {
    if (s.h === null || s.h === 'Product Details') description = s.lines.join(' ') || description;
    else if (s.h === 'Fabric') groups.push({ label: '원단', values: s.lines.map(tr) });
    else if (s.h === 'Chest Measurements') groups.push({ label: '가슴둘레', values: s.lines });
    else if (s.h === 'Product Features') groups.push({ label: '특징', values: s.lines.map(tr) });
    // Material and care → 고시
  }
  return { description, fit: null, groups, unknown };
}

// ── 알로 ──────────────────────────────────────────────────────────
/*
 * details.txt = 설명 문단 → `Fit` 목록 → `Fabrication` 목록 → `Style Number` (intake.ts aloAttribsOf).
 * Fabrication 의 혼용률·세탁 줄은 고시(material · care)로 가고 화면 목록에는 싣지 않는다 — 두 번 쓰면 어긋난다.
 */

/** 알로 FIT 줄. 명사구로 둔다. 키는 norm() 뒤의 값, 끝 마침표는 떼고 찾는다. */
const ALO_LINE_KO = {
  'True to size': '정사이즈',
  'True to size—designed with high compression for a snug fit': '정사이즈 — 압박감이 강해 몸에 밀착되는 핏',
  'True to size—designed for a close, bodycon fit': '정사이즈 — 몸에 가깝게 붙는 바디콘 핏',
  'Designed with high compression for a snug fit—we recommend sizing up if you have a fuller cup size':
    '압박감이 강해 몸에 밀착되는 핏 — 컵 사이즈가 큰 편이면 한 치수 크게 권장',
  'True to size—designed for a breathable fit with medium compression': '정사이즈 — 중간 압박감에 통기성이 좋은 핏',
  'Designed with no front seam and an invisible scrunch at the back': '앞 솔기 없이 뒤쪽에 보이지 않는 스크런치',
  'Designed as a close-fitting performance style—size up if you prefer a looser fit':
    '몸에 붙는 퍼포먼스 핏 — 여유 있게 입으려면 한 치수 크게 권장',
  'True to size—designed for a semi-relaxed fit with a waist-grazing silhouette':
    '정사이즈 — 허리선에 닿는 기장의 세미 릴랙스드 핏',
  'True to size—designed with an elastic waistband and a high-waisted silhouette':
    '정사이즈 — 밴딩 허리의 하이웨이스트 실루엣',
  'True to size—designed with a boxy, relaxed fit': '정사이즈 — 박시하고 여유 있는 핏',
  'Designed for a relaxed fit—for a more oversized fit, we recommend sizing up':
    '릴랙스드 핏 — 더 오버사이즈로 입으려면 한 치수 크게 권장',
  'Removable hood and zippered pockets': '탈착식 후드와 지퍼 포켓',
  'True to size—designed for a cropped fit': '정사이즈 — 짧은 기장의 크롭 핏',
  'True to size—designed for a relaxed fit with a cropped silhouette and elastic hem':
    '정사이즈 — 크롭 실루엣과 밴딩 밑단의 릴랙스드 핏',
  'True to size—designed with a drawcord waistband and mid-rise silhouette':
    '정사이즈 — 드로코드 허리의 미드라이즈 실루엣',
  'Designed for a cropped silhouette with a closer fit at the ribbed-knit hem—size down if you prefer a closer fit':
    '크롭 실루엣에 립 니트 밑단이 몸에 붙는 핏 — 더 붙게 입으려면 한 치수 작게 권장',
  'True to size—designed for a loose, wide-leg fit with a longer inseam': '정사이즈 — 안쪽 기장이 긴 여유 있는 와이드 레그 핏',
  'Inseam lengths by measurement: XXS, XS, & S - 31 1/2"; M & L - 32"':
    '사이즈별 안쪽 기장: XXS·XS·S 31.5인치(약 80cm), M·L 32인치(약 81cm)',
  'True to size—designed for light support': '정사이즈 — 가벼운 서포트',
  'Adjustable straps': '조절식 스트랩',
  "Designed for a loose, relaxed fit—we recommend sizing down for the best fit. This style has a long-length inseam for figures 5'8\" and over":
    '여유 있는 릴랙스드 핏 — 한 치수 작게 권장. 키 173cm(5피트 8인치) 이상을 위한 롱 기장',
  'Designed with high compression for a snug fit—size up if you prefer a less compressive fit':
    '압박감이 강해 몸에 밀착되는 핏 — 덜 조이게 입으려면 한 치수 크게 권장',
  'Unisex style. Designed for a boxy, oversized look—size down once if you prefer a closer fit':
    '남녀 공용 — 박시한 오버사이즈 핏. 몸에 더 붙게 입으려면 한 치수 작게 권장',
  'Unisex style. Designed for an oversized look with a longer inseam—size down once or twice if you prefer a closer fit':
    '남녀 공용 — 안쪽 기장이 긴 오버사이즈 핏. 몸에 더 붙게 입으려면 한두 치수 작게 권장',
  'Inseam lengths by measurement: XXS - 30 ½", XS & S - 31", M, L, XL & 2XL - 31 ½"':
    '사이즈별 안쪽 기장: XXS 30.5인치(약 77cm), XS·S 31인치(약 79cm), M·L·XL·2XL 31.5인치(약 80cm)',

  // FABRICATION 의 원단 설명 줄
  'High-compression signature Airlift performance fabric with a subtle sheen': '은은한 광택에 압박감이 강한 시그니처 Airlift 퍼포먼스 원단',
  'Medium-compression signature Airbrush performance fabric': '중간 압박감의 시그니처 Airbrush 퍼포먼스 원단',
  'Signature, micro-performance, double-knit Airlift fabric': '마이크로 퍼포먼스 더블 니트 시그니처 Airlift 원단',
  'Naturally-breathable signature ALO Softsculpt fabric with medium compression and a soft, subtle sheen':
    '통기성이 좋고 중간 압박감에 부드럽고 은은한 광택의 시그니처 ALO Softsculpt 원단',
  'Velvety, breathable Alosoft': '벨벳처럼 부드럽고 통기성 좋은 Alosoft 원단',
  'Lightweight swishy fabric with a polar fleece lining': '폴라 플리스 안감을 댄 가볍고 사각거리는 원단',
  'Lightweight, swishy fabric with a polar fleece lining': '폴라 플리스 안감을 댄 가볍고 사각거리는 원단',
  "Soft French terry that's smooth on the outside and fleecy on the inside": '겉은 매끈하고 안은 포근한 기모의 부드러운 프렌치 테리',
  "French terry that's smooth on the outside and fleecy on the inside": '겉은 매끈하고 안은 포근한 기모의 프렌치 테리',
  "French terry that's smooth on outside and fleecy on the inside": '겉은 매끈하고 안은 포근한 기모의 프렌치 테리',
  'Plush sherpa': '도톰한 셰르파',
  'Plush, soft, wide-ribbed fabric': '도톰하고 부드러운 와이드 립 원단',
  'Ultra-soft fleecy fabric': '아주 부드러운 기모 원단',
  'Light, drapey, summerweight Scholar fabric': '가볍고 자연스럽게 떨어지는 여름용 Scholar 원단',
  'Sculpting signature Airbrush fabric': '라인을 잡아 주는 시그니처 Airbrush 원단',
  'Lightweight, slightly swishy, stretch-infused fabric': '가볍고 살짝 사각거리는 신축성 원단',
  'Buttery-soft cotton modal fabric': '버터처럼 부드러운 코튼 모달 원단',
  "Designed for a boxy, oversized look—size down once if you prefer a closer fit":
    "박시한 오버사이즈 핏 — 몸에 더 붙게 입으려면 한 치수 작게 권장",
  "Unisex style":
    "남녀 공용",
  "True to size—designed for a hip-grazing fit":
    "정사이즈 — 엉덩이에 닿는 기장",
  "Stretchy ribbed fabric with a soft feel":
    "부드러운 촉감의 신축성 립 원단",
  "True to size—designed for a body-skimming fit through the hip and thigh with a bootcut flare after the knee":
    "정사이즈 — 엉덩이와 허벅지는 몸을 따라 흐르고 무릎 아래로 퍼지는 부츠컷",
  "Inseam lengths by measurement: XXS, XS & S - 32 3/4\", M & L - 33 1/4\"":
    "사이즈별 안쪽 기장: XXS·XS·S 32.75인치(약 83cm), M·L 33.25인치(약 84cm)",
  "Buttery-soft, flowy cotton modal fabric":
    "버터처럼 부드럽고 하늘거리는 코튼 모달 원단",
  "Designed with snug ribbing at the cuffs and hem—size down if you prefer a closer fit":
    "커프스와 밑단 리브가 몸에 붙는 디자인 — 더 붙게 입으려면 한 치수 작게 권장",
  "This soft, stretchy fabric is knit with teeny textured squares for a little extra warmth and weight":
    "작은 사각 질감으로 짜 약간의 보온과 무게감을 더한 부드러운 신축성 원단",
  "Designed for a roomy, relaxed fit—size down if you prefer a closer fit":
    "넉넉한 릴랙스드 핏 — 더 붙게 입으려면 한 치수 작게 권장",
  "Soft, stretchy waffle-knit fabric":
    "부드럽고 신축성 있는 와플 니트 원단",
};

/** 알로 세탁 문장 → 고시 `care`. 단어 치환(FABRIC_KO)으로는 어순이 무너져 문장째 둔다. */
const ALO_CARE_KO = {
  'Machine wash cold and tumble dry low': '찬물 기계 세탁, 낮은 온도로 건조기 사용',
  'Machine-wash cold and tumble dry low': '찬물 기계 세탁, 낮은 온도로 건조기 사용',
  'Machine wash cold on gentle cycle, inside out, with like colors. Do not wash with towels. Tumble dry low; low iron. Do not dry clean':
    '뒤집어서 같은 색끼리 찬물에 약하게 기계 세탁, 수건과 함께 세탁 금지, 낮은 온도로 건조기 사용, 낮은 온도 다림질, 드라이클리닝 금지',
  'Machine-wash inside out on cold and air dry': '뒤집어서 찬물 기계 세탁, 자연 건조',
  'Wash separately, by hand, in cold water. Lay flat to dry. Low iron. Do not dry clean':
    '찬물에 단독 손세탁, 뉘어서 건조, 낮은 온도 다림질, 드라이클리닝 금지',
  'Machine wash separately on cold, gentle cycle. Tumble dry low, gentle cycle':
    '찬물에 단독으로 약하게 기계 세탁, 낮은 온도로 약하게 건조기 사용',
  "Machine wash separately on cold, gentle cycle. Tumble dry low, gentle cycle. Low iron":
    "찬물에 단독으로 약하게 기계 세탁, 낮은 온도로 약하게 건조기 사용, 낮은 온도 다림질",
};

const ALO_MATERIAL = /\d{1,3}\s*%/;
const ALO_CARE = /^(?:machine|hand|wash|tumble|dry clean|do not|lay flat)/i;
const dropDot = (l) => l.replace(/[.\s]+$/, '');

/** `24" Inseam` → `안쪽 기장 24인치(약 61cm)` */
function aloInseam(l) {
  const m = l.match(/^(\d+(?:\.\d+)?)\s*"\s*Inseam$/i);
  return m ? `안쪽 기장 ${m[1]}인치(약 ${Math.round(Number(m[1]) * 2.54)}cm)` : null;
}

/** 알로 details.txt 를 구획으로 나눈다 */
function aloSections(text) {
  const out = { desc: [], fit: [], fabrication: [] };
  let cur = 'desc';
  for (const raw of (text ?? '').split('\n')) {
    const l = norm(raw);
    if (!l || l.startsWith('#')) continue;
    if (/^Style( Number)?:?$/.test(l) || /CAD$/.test(l)) break;
    if (l === 'Fit') cur = 'fit';
    else if (l === 'Fabrication') cur = 'fabrication';
    else out[cur].push(l);
  }
  return out;
}

function parseAlo(text) {
  const s = aloSections(text);
  const unknown = [];
  const tr = (l) => {
    const ko = aloInseam(l) ?? ALO_LINE_KO[dropDot(l)] ?? ALO_LINE_KO[l];
    if (!ko) unknown.push(l);
    return ko ?? l;
  };
  const groups = [];
  if (s.fit.length) groups.push({ label: '핏', values: s.fit.map(tr) });
  const fabric = s.fabrication.filter((l) => !ALO_MATERIAL.test(l) && !ALO_CARE.test(l));
  if (fabric.length) groups.push({ label: '원단', values: fabric.map(tr) });
  return { description: s.desc.length ? s.desc.join(' ') : null, fit: null, groups, unknown };
}

/**
 * 알로 고시용 소재·취급. 소재는 영문 그대로 돌려주고(import-catalog 의 FABRIC_KO 가 옮긴다),
 * 취급은 문장 사전으로 옮긴다 — 없으면 영문 그대로 두고 경고한다.
 */
export function aloMaterialCare(text, warn = () => {}) {
  const fab = aloSections(text).fabrication;
  const material = fab.filter((l) => ALO_MATERIAL.test(l)).join(' / ') || null;
  const careLines = fab.filter((l) => ALO_CARE.test(l)).map((l) => {
    const ko = ALO_CARE_KO[dropDot(l)];
    if (!ko) warn(`세탁 문장 번역 없음: "${l}"`);
    return ko ?? l;
  });
  return { material, care: careLines.join(', ') || null };
}

const PARSERS = {
  polo: parsePolo,
  'canada-goose': parseCanadaGoose,
  nobis: parseParagraph,
  tumi: parseParagraph,
  alo: parseAlo,
  lululemon: parseLululemon,
};

/**
 * 확장이 걷어 온 디테일 목록(scripts/product-text.json 의 `lines`)을 그룹으로 만든다.
 * details.txt 에 목록이 없을 때만 쓴다.
 */
function fromCollectedLines(brandSlug, lines) {
  if (brandSlug === 'polo') {
    const r = parsePolo(['Details', ...lines].join('\n'));
    return { fit: r.fit, groups: r.groups, unknown: r.unknown };
  }
  const unknown = [];
  let temp = null;
  const values = [];
  for (const raw of lines) {
    const l = norm(raw);
    if (/^(made|manufactured|crafted) in /i.test(l)) continue; // 원산지는 고시가 말한다
    if (NOISE.test(l) || MATERIAL_OR_CARE.test(l)) continue;
    const t = cgTemp(l);
    if (t) {
      temp = t;
      continue;
    }
    const ko = LINE_KO[l];
    if (!ko) unknown.push(l);
    values.push(ko ?? l);
  }
  const groups = [];
  if (temp) groups.push({ label: '보온 등급', values: [temp] });
  if (values.length) groups.push({ label: brandSlug === 'lululemon' ? '특징' : '디테일', values });
  return { fit: null, groups, unknown };
}

/**
 * @param collected  scripts/product-text.json 의 그 상품 값 `{ description, lines }`. 없으면 null.
 *   **details.txt 가 이긴다** — 사람이 옮겨 둔 값이다. 수집값은 details.txt 에 없는 부분만 채운다.
 * @returns `CatalogProduct['details']` 모양, 또는 쓸 내용이 없으면 null.
 *   코치는 색상별 `ProductSpecs` 가 맡으므로 여기서 다루지 않는다.
 */
export function brandDetails(brandSlug, detailsText, sourceUrl, warn = () => {}, collected = null) {
  const parse = PARSERS[brandSlug];
  if (!parse) return null;
  const r = detailsText ? parse(detailsText) : { description: null, fit: null, groups: [], unknown: [] };

  if (collected) {
    if (!r.description && collected.description) r.description = collected.description;
    if (!r.fit && r.groups.length === 0 && collected.lines?.length) {
      const c = fromCollectedLines(brandSlug, collected.lines);
      r.fit = c.fit;
      r.groups = c.groups;
      r.unknown.push(...c.unknown);
    }
  }

  let description = null;
  if (r.description) {
    description = DESC_KO[norm(r.description)] ?? null;
    if (!description) {
      warn(`설명 번역 없음: "${r.description.slice(0, 60)}…"`);
      description = r.description;
    }
  }
  for (const u of r.unknown) warn(`문장 번역 없음: "${u}"`);

  if (!description && !r.fit && r.groups.length === 0) return null;
  return { description, productTip: null, fit: r.fit, groups: r.groups, sourceUrl: sourceUrl ?? null };
}
