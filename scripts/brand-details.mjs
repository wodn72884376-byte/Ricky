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
const splitSentences = (line) => norm(line).split(/(?<=\.)\s+(?=[A-Z])/);

// 고시(material · care · origin)가 이미 말하는 것, 그리고 화면에 둘 이유가 없는 것
const MATERIAL_OR_CARE =
  /^(\d+% |Body: \d+%|Cotton\.$|Imported\.$|Hand wash|Machine wash|Dry clean)/i;
/*
 * `#` 줄은 사람이 채우는 메모 자리이고, 숫자만 있는 줄은 `Style Number` 다음 줄의 코드다 —
 * 등록기(스크래핑 intake)가 만든 details.txt 모양이다(2026-11-15 폴로 10건).
 */
const NOISE =
  /^(#.*|[0-9]{3,}|Details|Overall Fit|Based on User Reviews|Runs Small|Runs Large|Style Number:?.*|Style:|By choosing our cotton|This product is sourced via)/i;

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
  for (const l of lines) {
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

const PARSERS = {
  polo: parsePolo,
  'canada-goose': parseCanadaGoose,
  nobis: parseParagraph,
  tumi: parseParagraph,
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
