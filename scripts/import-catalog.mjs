/**
 * 카탈로그 임포터 — 아크테릭스 · 코치 · 폴로 · 룰루레몬.
 *
 *   1. 브랜드별 폴더(+아크테릭스 가격표)를 파싱한다
 *   2. 원본 이미지를 카드용(4:5)·상세용 webp 두 크기로 변환해 public/images/products/에 넣는다
 *   3. src/lib/catalog.generated.ts 를 만든다
 *
 * 사용: npm run catalog:import
 * 원본 폴더는 읽기만 한다. 재실행하면 결과물만 다시 만든다.
 *
 * **가격 공식은 src/lib/pricing 과 같아야 한다.** 여기 상수를 고치면 거기도 고친다.
 */
import { mkdir, writeFile, rm, readFile, rename, stat } from 'node:fs/promises';
import { readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { colourKey, parseAll } from './parse-arcteryx.mjs';
import { parseNewBrands, parseWarnings } from './parse-brands.mjs';
import { coachSpecs } from './coach-specs.mjs';
import { countryCode, loadArcteryxDetails } from './arcteryx-details.mjs';
import { aloMaterialCare, brandDetails } from './brand-details.mjs';
import { officialSizes } from './official-sizes.mjs';
import { computeStorePrice } from '../src/lib/pricing/index.ts';


const ROOT = fileURLToPath(new URL('..', import.meta.url));

/**
 * 재고 수집기가 해석해 둔 상품별 공식몰 URL.
 *
 * 브랜드 홈이 아니라 **그 상품의 페이지**다. 운영자가 원가·재고를 대조할 때 쓴다.
 * 없는 브랜드(캐나다구스)는 null 로 둔다 — 브랜드 홈으로 대신 채우면
 * "이 상품 페이지"와 "그냥 브랜드 홈"이 구분되지 않는다.
 */
async function loadOfficialUrls(warn) {
  const out = {};

  try {
    const raw = await readFile(join(ROOT, '스크래핑/data/supplier-urls.json'), 'utf8');
    for (const [slug, v] of Object.entries(JSON.parse(raw))) {
      const url = v.urls?.[0] ?? v.url ?? null;
      if (url) out[slug] = url;
    }
  } catch {
    warn('스크래핑/data/supplier-urls.json 이 없다 — 수집기가 해석한 URL 없이 진행한다');
  }

  /*
   * 손으로 넣은 값이 **이긴다.** 수집기가 다시 돌아도 남아야 하기 때문이다 —
   * 수집기가 못 찾은 상품을 메우는 것이 이 파일의 존재 이유다.
   */
  const manual = await loadManualUrls('scripts/official-urls.json', warn);
  Object.assign(out, manual.byProduct);

  return { byProduct: out, byColor: manual.byColor, byDir: await loadIntakeUrls(warn) };
}

/**
 * intake 가 받아 온 상품의 공식몰 주소 (`scripts/product-urls.json`).
 *
 * **키가 색상 폴더 경로다.** 슬러그가 아니다 — 슬러그를 만드는 규칙은 이 파일에 있고,
 * 스크래핑 쪽에서 그걸 흉내 내면 두 곳이 서로 다르게 변해도 아무도 모른다.
 * 폴더는 양쪽이 다 아는 값이라 어긋날 자리가 없다.
 *
 * 손으로 넣은 `official-urls.json` 이 언제나 이긴다. 이건 그게 없을 때의 바닥이다.
 */
async function loadCollectedDisclosure(warn, file = 'scripts/product-disclosure.json') {
  let raw;
  try {
    raw = await readFile(join(ROOT, file), 'utf8');
  } catch {
    return {}; // 아직 수집 전이다
  }
  try {
    const parsed = JSON.parse(raw);
    return Object.fromEntries(Object.entries(parsed).filter(([k]) => !k.startsWith('_')));
  } catch (e) {
    warn(`${file} 이 올바른 JSON 이 아니다 (${e.message}) — 수집한 값을 쓰지 않는다`);
    return {};
  }
}

/**
 * 한국 공식몰 고시 (`scripts/korean-disclosure.json`, 사람이 원문을 보고 적는 파일).
 * 규칙 5 가 인정하는 출처이고 한국어 고시 그대로라 **다른 출처보다 먼저 쓴다.**
 * origin 은 이미 ISO 코드다.
 */
async function loadKoreanDisclosure(warn) {
  let raw;
  try {
    raw = await readFile(join(ROOT, 'scripts/korean-disclosure.json'), 'utf8');
  } catch {
    return {};
  }
  try {
    const parsed = JSON.parse(raw);
    return Object.fromEntries(Object.entries(parsed).filter(([k]) => !k.startsWith('_')));
  } catch (e) {
    warn(`scripts/korean-disclosure.json 이 올바른 JSON 이 아니다 (${e.message}) — 한국 고시를 쓰지 않는다`);
    return {};
  }
}

async function loadIntakeUrls(warn) {
  const byDir = {};
  let raw;
  try {
    raw = await readFile(join(ROOT, 'scripts/product-urls.json'), 'utf8');
  } catch {
    return byDir; // 아직 intake 를 안 돌린 것뿐이다
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    warn(`scripts/product-urls.json 이 올바른 JSON 이 아니다 (${e.message}) — 이 파일의 URL 을 전부 버린다`);
    return byDir;
  }
  for (const [key, v] of Object.entries(parsed)) {
    if (key.startsWith('_')) continue;
    if (v?.url) byDir[key] = v.url;
  }
  return byDir;
}

/**
 * 손으로 채우는 URL 파일을 읽는다. `official-urls.json` 과 `smartstore-urls.json` 이
 * 같은 모양을 쓴다 — 한쪽은 "원본이 어디 있나", 다른 쪽은 "어디서 사나"일 뿐 구조가 같다.
 *
 *   { "<슬러그>": { "url": "..." } }                       상품 하나에 페이지 하나
 *   { "<슬러그>": { "byColor": { "Black": "..." } } }       색상마다 페이지가 다를 때
 *
 * 파일이 없으면 조용히 빈 값을 준다 — 아직 안 만들었을 수 있고, 그것은 오류가 아니다.
 * 반대로 **있는데 못 읽으면 시끄럽게 경고한다.** JSON 이 깨진 채로 지나가면 채워 넣은
 * 값이 통째로 사라지는데, 화면에는 그냥 "URL 없음"으로 보여서 알아채기 어렵다.
 */
async function loadManualUrls(relPath, warn) {
  const byProduct = {};
  const byColor = {};

  let raw;
  try {
    raw = await readFile(join(ROOT, relPath), 'utf8');
  } catch {
    return { byProduct, byColor };   // 파일이 없는 것은 정상이다
  }

  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    warn(`${relPath} 이 올바른 JSON 이 아니다 (${e.message}) — 이 파일의 URL 을 전부 버린다`);
    return { byProduct, byColor };
  }

  for (const [slug, v] of Object.entries(parsed)) {
    if (slug.startsWith('_')) continue;
    if (v.url) byProduct[slug] = v.url;
    // 빈 문자열은 "아직 안 채웠다"는 뜻이다. 값으로 취급하면 빈 링크가 화면에 뜬다.
    if (v.byColor) {
      const filled = Object.entries(v.byColor).filter(([, url]) => url);
      if (filled.length > 0) byColor[slug] = Object.fromEntries(filled);
    }
  }

  return { byProduct, byColor };
}
const OUT_IMG = join(ROOT, 'public/images/products');
/*
 * 이미지는 **여기에 다 만든 뒤 마지막에 한 번에 바꿔 끼운다.**
 * 예전엔 OUT_IMG 를 먼저 지우고 한 장씩 채웠다. 변환이 5분 넘게 걸리는데, 그 사이에
 * 끊기면(감시 서비스 재시작·PC 종료·타임아웃) 상품 이미지가 통째로 빈다 — 실측(2026-11-07):
 * 5분 제한에 걸려 218장이 지워진 채 남았다. 공식몰 URL 등록이 이 스크립트를 사람 없이
 * 돌리므로, 중간에 죽어도 지난번 이미지가 그대로 남아야 한다.
 * node_modules 아래라 저장소에도 배포에도 들어가지 않는다.
 */
const STAGE_IMG = join(ROOT, 'node_modules/.cache/import-catalog/products');
const CARD_W = 900;
const DETAIL_W = 1600;

/*
 * 판매가·배송비는 src/lib/pricing 의 computeStorePrice 하나가 정한다 (2026-11-16 운영자 결정).
 * 재고 적재(price-sync)·DB 시드와 같은 함수다 — 이 스크립트에 공식을 옮겨 적지 않는다.
 * 그래서 이 스크립트는 node 가 아니라 tsx 로 돈다 (package.json catalog:import).
 */
function slug(s) {
  return String(s).toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** 판매가·배송비. 계산은 computeStorePrice 가 한다. */
function priceFromCad(cad, category, brandSlug = '', anchors = {}) {
  const r = computeStorePrice(Math.round(cad * 100), category, brandSlug, anchors);
  return { costKrw: r.costKrw, priceKrw: r.priceKrw, shippingKrw: r.shippingKrw };
}

/** 색상·소재 한국어 표기. 없으면 영문 그대로 둔다 — 지어내지 않는다. */
const KO = {
  // Arc'teryx
  Black: '블랙', 'Graphite Black': '그래파이트 블랙', '24K Black': '24K 블랙',
  'Sea Salt': '씨솔트', 'Cloud Void': '클라우드 보이드', Cloud: '클라우드',
  Void: '보이드', 'Void Cloud': '보이드 클라우드', Headwaters: '헤드워터스',
  Habitat: '해비탯', Mongoose: '몽구스', Tatsu: '타츠', 'Alpine Rose': '알파인 로즈',
  'Alpine Blue': '알파인 블루', 'Arctic Silk': '아틱 실크', 'Atmos Solitude': '아트모스 솔리튜드',
  'Lt Renegade': '라이트 레니게이드', 'Lt Renegade Renegade': '라이트 레니게이드', 'Arctic Silk Sea Salt': '아틱 실크 씨솔트',
  'Mongoose Sea Salt': '몽구스 씨솔트',
  // 소재 (코치)
  'pebbled leather': '페블 레더', 'polished pebble leather': '폴리시드 페블 레더',
  'natural grain leather': '내추럴 그레인 레더', 'smooth leather': '스무스 레더',
  'nappa leather': '나파 레더', 'crinkle leather': '크링클 레더',
  'signature canvas': '시그니처 캔버스', suede: '스웨이드', straw: '스트로',
  // 색상 (코치)
  Maple: '메이플', Chalk: '초크', Walnut: '월넛', Tan: '탄', Brown: '브라운',
  'Walnut Black': '월넛 블랙', 'Tan Brown': '탄 브라운', 'Dark Chocolate': '다크 초콜릿',
  'Warm Brown': '웜 브라운', 'Blush Pink': '블러쉬 핑크', 'Dark Fuchsia': '다크 푸시아',
  'Dark Stone': '다크 스톤',
  // 색상 (폴로)
  'Polo Black': '폴로 블랙', 'Hunter Navy': '헌터 네이비', 'Andover Cream': '앤도버 크림',
  'Authentic Cream': '어센틱 크림', 'Fawn Grey Heather': '폰 그레이 헤더',
  'Flannel Grey Heather': '플란넬 그레이 헤더', 'Blue Borage Heather': '블루 보리지 헤더',
  'Sea Salt Blue Heather': '씨솔트 블루 헤더', 'Dockside Blue Heather': '독사이드 블루 헤더',
  'New Litchfield Blue': '뉴 리치필드 블루', 'Camel Melange': '카멜 멜란지',
  'Collection Camel Melange': '컬렉션 카멜 멜란지', 'Damson Melange': '댐슨 멜란지',
  'Carmel Pink': '카멜 핑크', White: '화이트', white: '화이트', cream: '크림',
  'Polo Black / White': '폴로 블랙 / 화이트',
  // 색상 (룰루레몬)
  black: '블랙', blue: '블루', 'Pink Flare': '핑크 플레어', 'Candy Cloud': '캔디 클라우드',
  'Pink Pearl': '핑크 펄', 'Lilac Play': '릴락 플레이', 'Foam Cloud': '폼 클라우드',
  'Flamingo Fun': '플라밍고 펀', 'Sassy Sage / Cypress Forest': '새시 세이지 / 사이프러스 포레스트',
  'Sweet Sorbet / Pink Pearl': '스위트 소르베 / 핑크 펄',
  'Light Ivory / Black': '라이트 아이보리 / 블랙',
  'Light Ivory / White': '라이트 아이보리 / 화이트',
  'Lilac Play / White': '릴락 플레이 / 화이트',
  'French Press / Burnt Caramel': '프렌치 프레스 / 번트 카라멜',
  'Pink Parfait / Pink Peony': '핑크 파르페 / 핑크 피오니',
  'Beach Ball Blue': '비치볼 블루',
  // 색상 (캐나다구스) — 디스크 표기는 `디스크 / 색상` 조각으로 갈려 번역된다
  'Classic Disc': '클래식 디스크', 'Black Disc': '블랙 디스크', 'Tonal Disc': '토널 디스크',
  'Atlantic Navy': '애틀랜틱 네이비', 'Bloom Pink': '블룸 핑크', 'Carmine Red': '카민 레드',
  'Coastal Grey': '코스탈 그레이', 'Early Frost': '얼리 프로스트', 'Future Dusk': '퓨처 더스크',
  'Granite Grey': '그래나이트 그레이', Graphite: '그래파이트', Limestone: '라임스톤',
  'Military Tan': '밀리터리 탄', Nocturne: '녹턴', 'North Star White': '노스 스타 화이트',
  'Oxford Navy': '옥스퍼드 네이비', 'Ozone Blue': '오존 블루', 'Pink Lemonade': '핑크 레모네이드',
  Sagebrush: '세이지브러시', 'Taupe Grey': '토프 그레이', Terra: '테라',
  'Vireo Green': '비레오 그린', Volcano: '볼케이노',
  // 색상 (노비스)
  Clover: '클로버', Concrete: '콘크리트', 'Wheat Desert': '휘트 데저트',
  Navy: '네이비', 'Duck Green': '덕 그린', Poseidon: '포세이돈', Marine: '마린',
};

/**
 * 상품 슬러그. 성별을 뒤에 붙여 같은 모델의 남녀 상품을 가른다.
 *
 * **이름이 이미 성별을 말하면 붙이지 않는다.** `Kids Vanier Vest` 에 `-kids` 를 더하면
 * `canada-goose-kids-vanier-vest-kids` 가 된다 — 캐나다구스 아동 라인은 이름이
 * `Kids ...` / `Youth ...` 로 시작해서 그것만으로 이미 갈린다.
 * 이름이 성별을 말하지 않는 아동 상품(`Crofton Hoodie`)에는 그대로 붙는다 —
 * 성인 라인에 같은 이름이 있을 수 있기 때문이다.
 */
function productSlugOf(p) {
  // 파서가 slug 용 이름·성별을 따로 주면 그것을 쓴다 — 표시 이름을 고쳐도 slug 는 그대로 둔다 (룰루레몬)
  const name = p.slugName ?? p.name;
  const gender = p.slugGender ?? p.gender;
  const nameSaysIt = gender === 'kids' && /^(kids|youth)\b/i.test(name);
  return slug(`${p.brandSlug} ${name} ${gender === 'unisex' || nameSaysIt ? '' : gender}`);
}

/**
 * 색상 단어 사전 — 사전(KO)에 통째로 없는 색상을 단어 단위로 음역한다.
 * 공식 색상명을 옮겨 적는 것이지 색을 짐작하는 게 아니다(`Sassy Sage` → `새시 세이지`).
 * 한 단어라도 모르면 그 단어만 영문으로 남는다 — 남은 영문은 새 단어가 생겼다는 신호다.
 * `Heat` 는 폴로 폴더명이 잘린 `Heather` 다(`Light Coronet Purple Heat`).
 */
const COLOUR_WORD_KO = {
  // 2026-12-23 — 영문이 남던 색상 단어 (운영자 지시: 색상 이름 영문 섞인 것 번역)
  Agate: '아게이트',
  Antique: '앤티크',
  Anthracite: '앤트러사이트',
  Athletic: '애슬레틱',
  Atlantic: '애틀랜틱',
  Azure: '애저',
  Bamboo: '뱀부',
  Berkshire: '버크셔',
  Bone: '본',
  Bordeaux: '보르도',
  Breeze: '브리즈',
  Brownstone: '브라운스톤',
  California: '캘리포니아',
  Carson: '카슨',
  Cocoa: '코코아',
  Cruise: '크루즈',
  Dune: '듄',
  Emerald: '에메랄드',
  Espresso: '에스프레소',
  Fortune: '포춘',
  Frost: '프로스트',
  Frosted: '프로스티드',
  Glade: '글레이드',
  Grass: '그래스',
  Gravel: '그래블',
  Heart: '하트',
  Isle: '아일',
  Kissed: '키스드',
  Lucent: '루센트',
  Lunar: '루나',
  Marshmallow: '마시멜로',
  Midnight: '미드나이트',
  Moonshadow: '문섀도',
  Nevis: '네비스',
  Nori: '노리',
  Nvy: '네이비',
  Oatmeal: '오트밀',
  Old: '올드',
  Organza: '오간자',
  Outback: '아웃백',
  Paradise: '파라다이스',
  Provence: '프로방스',
  Rich: '리치',
  Riverstone: '리버스톤',
  Romance: '로맨스',
  Royal: '로열',
  Ruby: '루비',
  Satsuma: '사쓰마',
  Smokey: '스모키',
  Stucco: '스투코',
  Summer: '서머',
  Sun: '선',
  Sunshine: '선샤인',
  Tree: '트리',
  Varsity: '바시티',
  Verano: '베라노',
  Vermillion: '버밀리언',
  Vintage: '빈티지',
  Winter: '윈터',
  Cake: '케이크',
  Club: '클럽',
  Dove: '도브',
  Fog: '포그',
  Lava: '라바',
  Lotus: '로터스',
  Oak: '오크',
  Sheer: '시어',
  Wacky: '왜키',
  '24K': '24K',
  Aged: '에이지드',
  Anchor: '앵커',
  Andover: '앤도버',
  Aqua: '아쿠아',
  Aquaculture: '아쿠아컬처',
  Army: '아미',
  Ash: '애쉬',
  Atmospheric: '애트머스페릭',
  Aurora: '오로라',
  Autumn: '오텀',
  Ball: '볼',
  Bay: '베이',
  Beach: '비치',
  Berry: '베리',
  Black: '블랙',
  Blaze: '블레이즈',
  Bleu: '블뢰',
  Blk: '블랙',
  Blue: '블루',
  Blueberry: '블루베리',
  Blurple: '블러플',
  Blush: '블러쉬',
  Bracken: '브래컨',
  Brown: '브라운',
  Burgundy: '버건디',
  Butter: '버터',
  Camo: '카모',
  Cedar: '시더',
  Chameleon: '카멜레온',
  Charm: '참',
  Cherry: '체리',
  Chocolate: '초콜릿',
  Cinnamon: '시나몬',
  Citrus: '시트러스',
  Classic: '클래식',
  Clubhouse: '클럽하우스',
  Coal: '콜',
  Cobalt: '코발트',
  Colby: '콜비',
  College: '칼리지',
  Core: '코어',
  Coronet: '코로넷',
  Cranberry: '크랜베리',
  Cream: '크림',
  Crouton: '크루통',
  Crunch: '크런치',
  Cypress: '사이프러스',
  Dark: '다크',
  Deck: '덱',
  Deep: '딥',
  Desert: '데저트',
  Diamond: '다이아몬드',
  Dk: '다크',
  Dollar: '달러',
  Dot: '도트',
  Dotted: '도티드',
  Dreamy: '드리미',
  Dusk: '더스크',
  Dust: '더스트',
  Dusty: '더스티',
  Ember: '엠버',
  Emboss: '엠보스',
  Euphoria: '유포리아',
  Fall: '폴',
  Filigree: '필리그리',
  Fire: '파이어',
  Flamingo: '플라밍고',
  Floral: '플로럴',
  Fluidity: '플루이디티',
  Forage: '포리지',
  Forest: '포레스트',
  Fuchsia: '푸시아',
  Fun: '펀',
  Geo: '지오',
  Gold: '골드',
  Goodnight: '굿나잇',
  Granite: '그래나이트',
  Grape: '그레이프',
  Graphite: '그래파이트',
  Gray: '그레이',
  Green: '그린',
  Grey: '그레이',
  Grove: '그로브',
  Hailstone: '헤일스톤',
  Haze: '헤이즈',
  Heather: '헤더',
  Heathered: '헤더드',
  Herringbone: '헤링본',
  Hyacinth: '히아신스',
  Icy: '아이시',
  II: 'II',
  Indochine: '인도친',
  Ivory: '아이보리',
  Ivy: '아이비',
  Jade: '제이드',
  Java: '자바',
  Jicama: '히카마',
  Kasumi: '카스미',
  Khaki: '카키',
  Lace: '레이스',
  Larch: '라치',
  Lavender: '라벤더',
  Leaf: '리프',
  Leopard: '레오파드',
  Leopardo: '레오파르도',
  Light: '라이트',
  Lined: '라인드',
  Liquid: '리퀴드',
  Litch: '리치',
  Lodgepole: '롯지폴',
  Luminous: '루미너스',
  MAX: '맥스',
  Magic: '매직',
  Magnolia: '매그놀리아',
  Mahogany: '마호가니',
  Mantis: '맨티스',
  Marina: '마리나',
  Marine: '마린',
  Mars: '마스',
  Matcha: '말차',
  Medium: '미디엄',
  Merlot: '메를로',
  Micro: '마이크로',
  Mini: '미니',
  Mirror: '미러',
  Mist: '미스트',
  Moonlight: '문라이트',
  Moonlit: '문릿',
  Mosaic: '모자이크',
  Moss: '모스',
  Mulberry: '멀베리',
  Multi: '멀티',
  Muse: '뮤즈',
  Natural: '내추럴',
  Navy: '네이비',
  Newport: '뉴포트',
  Nightfall: '나이트폴',
  Nomad: '노마드',
  Northstar: '노스스타',
  Nrth: '노스',
  Nuit: '뉘',
  Nutmeg: '너트메그',
  Ocean: '오션',
  Olive: '올리브',
  Onyx: '오닉스',
  Optic: '옵틱',
  Orange: '오렌지',
  Oxford: '옥스퍼드',
  Party: '파티',
  Phantom: '팬텀',
  Pine: '파인',
  Pinecone: '파인콘',
  Pink: '핑크',
  Plum: '플럼',
  Pool: '풀',
  Porcelain: '포슬린',
  Prep: '프렙',
  Punch: '펀치',
  Purple: '퍼플',
  Quarry: '쿼리',
  Quartz: '쿼츠',
  RL: 'RL',
  Rainforest: '레인포레스트',
  Raspberry: '라즈베리',
  Rave: '레이브',
  Red: '레드',
  Refined: '리파인드',
  Remixed: '리믹스드',
  Renegade: '레니게이드',
  Rock: '록',
  Rocket: '로켓',
  Rowan: '로완',
  Rumble: '럼블',
  Rune: '룬',
  Rust: '러스트',
  Sage: '세이지',
  Sand: '샌드',
  Sapphire: '사파이어',
  Sassy: '새시',
  Scattered: '스캐터드',
  Seafoam: '시폼',
  Sequoia: '세쿼이아',
  Shadow: '섀도',
  Shallot: '샬롯',
  Shift: '시프트',
  Silver: '실버',
  Silverbirch: '실버버치',
  Sinatra: '시나트라',
  Sizzle: '시즐',
  Slate: '슬레이트',
  Smoky: '스모키',
  Smoothie: '스무디',
  Solitude: '솔리튜드',
  Sorbet: '소르베',
  Spark: '스파크',
  Spotlight: '스포트라이트',
  Sprint: '스프린트',
  Spruce: '스프루스',
  Stamp: '스탬프',
  Star: '스타',
  Steel: '스틸',
  Stone: '스톤',
  Stratus: '스트라투스',
  Stripe: '스트라이프',
  Sweet: '스위트',
  Taffy: '태피',
  Tan: '탄',
  Tatsu: '타츠',
  Taupe: '토프',
  Thawed: '쏘드',
  Toasted: '토스티드',
  Tone: '톤',
  Tourmaline: '투르말린',
  True: '트루',
  Truleopard: '트루레오파드',
  Ultima: '울티마',
  Ultra: '울트라',
  University: '유니버시티',
  Uptown: '업타운',
  Vapor: '베이퍼',
  Velvet: '벨벳',
  Vitality: '바이탈리티',
  Walnut: '월넛',
  Warm: '웜',
  Wash: '워시',
  Wave: '웨이브',
  Wenge: '웬지',
  Wh: '화이트',
  White: '화이트',
  Willow: '윌로',
  Wine: '와인',
  Yellow: '옐로',
  Zebra: '지브라',
  Mongoose: '몽구스',
  Habitat: '해비탯',
  Alpine: '알파인',
  Rose: '로즈',
  Arctic: '아틱',
  Silk: '실크',
  Sea: '씨',
  Salt: '솔트',
  Disc: '디스크',
  Tonal: '토널',
  Lilac: '릴락',
  Play: '플레이',
  Pearl: '펄',
  Flare: '플레어',
  Candy: '캔디',
  Cloud: '클라우드',
  Foam: '폼',
  Void: '보이드',
  Peony: '피오니',
  Parfait: '파르페',
  French: '프렌치',
  Press: '프레스',
  Burnt: '번트',
  Caramel: '카라멜',
  Heat: '헤더',
};

/**
 * 하드웨어 색 반복을 정리한다. 룰루레몬 색상은 `몸판/지퍼/장식` 이라 폴더명에
 * `Black Gold Gold` · `True Navy Mirror Silver Mirror Silver` · `Bleu Nuit Bleu Nuit` 처럼 같은 말이 겹쳐 온다.
 *   앞뒤 절반이 같으면 하나로, 끝의 같은 말 두 번은 `몸판 / 하드웨어` 로.
 */
function collapseRepeats(label) {
  const t = label.split(/\s+/);
  const eq = (a, b) => a.length === b.length && a.every((w, i) => w === b[i]);
  if (t.length % 2 === 0 && eq(t.slice(0, t.length / 2), t.slice(t.length / 2))) return t.slice(0, t.length / 2).join(' ');
  for (let k = 3; k >= 1; k -= 1) {
    if (t.length < 2 * k + 1) continue;
    const tail = t.slice(-k);
    if (eq(tail, t.slice(-2 * k, -k))) return `${t.slice(0, -2 * k).join(' ')} / ${tail.join(' ')}`;
  }
  return label;
}

/** 단어열을 앞에서부터 가장 긴 사전 항목으로 끊어 옮긴다. KO 의 통짜 표기(`Beach Ball Blue` → `비치볼 블루`)가 먼저다 */
function koWords(label) {
  const t = label.split(/\s+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < t.length; ) {
    let hit = null;
    for (let n = Math.min(4, t.length - i); n >= 1 && !hit; n -= 1) {
      const phrase = t.slice(i, i + n).join(' ');
      const ko = KO[phrase] ?? (n === 1 ? COLOUR_WORD_KO[phrase] : undefined);
      if (ko) hit = { ko, n };
    }
    out.push(hit ? hit.ko : t[i]);
    i += hit ? hit.n : 1;
  }
  return out.join(' ');
}

/** 조각 단위로 번역한다. `suede Warm Brown` → `스웨이드 웜 브라운` */
function koLabel(label) {
  if (KO[label]) return KO[label];

  /*
    `A / B` 는 조각마다 번역한다. 캐나다구스 색상이 전부 `Classic Disc / Atlantic Navy` 모양인데,
    통짜로 번역하면 `클래식 디스크 / Atlantic Navy` 처럼 반만 번역된다.
    통짜 항목(`Sassy Sage / Cypress Forest`)은 위에서 이미 걸러졌으므로 여기 오지 않는다.
  */
  if (label.includes(' / ')) {
    return label.split(' / ').map((part) => koLabel(part.trim())).join(' / ');
  }
  const collapsed = collapseRepeats(label);
  if (collapsed !== label) return koLabel(collapsed);
  return koWords(label);
}

/** 케어 라벨 어휘. 고시 표에 영문을 그대로 두지 않기 위한 최소 사전이다. */
const FABRIC_KO = [
  // 부정형이 먼저다. `dry clean`을 먼저 치환하면 `Do Not Dry Clean`이 반만 번역된다.
  /*
   * 2026-12-23 — 상세 수집기가 세탁 항목을 전부 읽게 되면서 새로 들어온 문장들.
   * 짧은 단어(`fabric` · `back` · `gentle`)보다 먼저 와야 통째로 옮겨진다.
   */
  [/remove backpack straps before cleaning/gi, '세탁 전 백팩 스트랩 분리'],
  [/wash inside out with zipper fully closed/gi, '지퍼를 끝까지 잠그고 뒤집어서 세탁'],
  [/turn (?:the )?garment inside out/gi, '뒤집어서 세탁'],
  [/(?:cool|low) iron if needed/gi, '필요하면 낮은 온도로 다림질'],
  [/do not use fabric softener/gi, '섬유유연제 사용 금지'],
  [/gentle cycle with mild detergent/gi, '약한 코스, 중성세제 사용'], [/gentle cycle/gi, '약한 코스'],
  [/hand wash cold/gi, '찬물 손세탁'],
  [/tumble dry low with clean tennis balls/gi, '깨끗한 테니스공을 넣고 낮은 온도 건조기'],
  [/wash with garment fully closed/gi, '여밈을 모두 잠그고 세탁'],
  [/machine wash separately on cold/gi, '찬물 단독 기계 세탁'], [/tumble dry low, gentle cycle/gi, '낮은 온도 건조기, 약한 코스'],
  [/line dry/gi, '그늘에 걸어 건조'], [/do not wash/gi, '물세탁 금지'],
  [/do not dry ?clean/gi, '드라이클리닝 금지'], [/do not bleach/gi, '표백 금지'],
  [/do not iron/gi, '다림질 금지'], [/do not tumble dry/gi, '건조기 사용 금지'],
  [/dry clean only/gi, '드라이클리닝 전용'], [/dry ?clean/gi, '드라이클리닝'],
  [/machine washable/gi, '기계 세탁 가능'], [/machine wash cold/gi, '찬물 세탁'],
  [/machine wash/gi, '기계 세탁'], [/hand wash/gi, '손세탁'],
  [/tumble dry low/gi, '낮은 온도 건조기'], [/lay flat to dry/gi, '뉘어서 건조'],
  [/wash with like colors/gi, '같은 색끼리 세탁'], [/with like colou?rs/gi, '같은 색끼리'], [/wash separately/gi, '단독 세탁'],
  [/\bgentle\b/gi, '약하게'], [/\bimported\b/gi, ''],
  [/exclusive of decoration/gi, '장식 제외'],
  [/wipe clean with (?:a )?damp cloth/gi, '젖은 천으로 닦기'],
  [/polymethyl methacrylate/gi, '폴리메틸메타크릴레이트(PMMA)'], [/\ball:/gi, '전체:'],

  // 소재
  [/\bcotton\b/gi, '면'], [/\bwool\b/gi, '울'], [/\bcashmere\b/gi, '캐시미어'],
  [/\bpolyester\b/gi, '폴리에스터'], [/\bnylon\b/gi, '나일론'], [/\bpolyamide\b/gi, '폴리아미드'],
  [/\belastane\b/gi, '엘라스테인'], [/\belastomultiester\b/gi, '엘라스토멀티에스터'],
  [/\blycra\b/gi, '라이크라'], [/\bleather\b/gi, '가죽'], [/\bsuede\b/gi, '스웨이드'],
  [/\bcanvas\b/gi, '캔버스'], [/\bstraw\b/gi, '스트로'], [/\blinen\b/gi, '린넨'],
  [/\bsilk\b/gi, '실크'], [/\bviscose\b/gi, '비스코스'], [/\bacrylic\b/gi, '아크릴'],
  [/\brecycled\b/gi, '리사이클'], [/\bfabric\b/gi, '패브릭'],
  [/\brayon\b/gi, '레이온'], [/\bspandex\b/gi, '스판덱스'], [/\bmodal\b/gi, '모달'],
  [/\bexterior:/gi, '겉감:'], [/\binterior:/gi, '안감:'],
  [/refined pebble/gi, '리파인드 페블'], [/polished pebble/gi, '폴리시드 페블'],
  [/natural grain/gi, '내추럴 그레인'], [/\bpebbled?\b/gi, '페블'],
  [/\bshiny smooth\b/gi, '샤이니 스무스'], [/\bsmooth\b/gi, '스무스'],
  [/\bnappa\b/gi, '나파'], [/\bcrinkle\b/gi, '크링클'], [/\bwoven\b/gi, '우븐'],
  [/\bsignature\b/gi, '시그니처'], [/\bpolished\b/gi, '폴리시드'],
  [/\bshiny\b/gi, '샤이니'], [/\bsoft\b/gi, '소프트'],

  // 부위
  // 룰루레몬 부위 (2026-11-16 — `Waistband 안감` · `Bra 안감` · `Under Band` 로 반만 옮겨졌다)
  [/\bwaistband\b/gi, '허리밴드'], [/\bunder ?band\b/gi, '언더밴드'], [/\bmiddle layer\b/gi, '중간층'],
  [/\bribbed trim\b/gi, '립 트림'], [/\bbra\b/gi, '브라'],
  [/\blining\b/gi, '안감'], [/\bbody\b/gi, '겉감'], [/\bshell\b/gi, '겉감'],
  [/\bmesh\b/gi, '메시'], [/\bpanel\b/gi, '패널'], [/\bfront\b/gi, '앞면'],
  [/\bback\b/gi, '뒷면'], [/\bpocket\b/gi, '포켓'], [/\bhem band\b/gi, '밑단 밴드'],
  [/\bxtra life\b/gi, 'Xtra Life'],

  // 2026-12-23 — 충전재 · 소재 · 부위 (캐나다구스 · 폴로 · 룰루레몬 고시를 전부 읽으면서 남은 영문)
  [/\bfill power\b/gi, '필파워'], [/responsibly sourced down/gi, '책임 조달 다운'],
  [/\b(white|grey|gray) goose (down|feathers?)\b/gi, (_, c, d) => `${/white/i.test(c) ? '화이트' : '그레이'} 구스 ${/down/i.test(d) ? '다운' : '깃털'}`],
  [/\bduck down\b/gi, '덕 다운'], [/\bduck feathers?\b/gi, '덕 깃털'],
  [/\bdown\b/gi, '다운'], [/\bfeathers?\b/gi, '깃털'],
  [/\btrim filling\b/gi, '트림 충전재'], [/\bfilling\b/gi, '충전재'], [/\bfill\b/gi, '충전재'],
  [/exclusive of trim/gi, '트림 제외'], [/\bother fibers\b/gi, '기타 섬유'], [/\bother\b/gi, '기타'],
  [/\borganic\b/gi, '오가닉'], [/\bcupro\b/gi, '큐프라'], [/\balpaca\b/gi, '알파카'],
  [/\bcamel hair\b/gi, '낙타털'], [/\bextrafine\b/gi, '엑스트라파인'], [/\bmerino\b/gi, '메리노'],
  [/\bpolyurethane\b/gi, '폴리우레탄'], [/\btencel lyocell\b/gi, '텐셀 라이오셀'],
  [/\bbiobased\b/gi, '바이오 기반'], [/\belastine\b/gi, '엘라스테인'],
  [/\btop collar\b/gi, '윗칼라'], [/\bcollar\b/gi, '칼라'], [/\bcuffs?\b/gi, '커프스'],
  [/\bhood\b/gi, '후드'], [/\bsleeve\b/gi, '소매'], [/\btrim\b/gi, '트림'], [/\brib\b/gi, '립'],
  [/\bdecoration\b/gi, '장식'], [/\bcontrast\b/gi, '배색'], [/\bliner\b/gi, '라이너'],
  [/\bpockets\b/gi, '포켓'], [/\bside panels\b/gi, '사이드 패널'], [/\bpalm side\b/gi, '손바닥 쪽'],
  [/\bknuckle side\b/gi, '손등 쪽'], [/\bside\b/gi, '사이드'], [/\binner\b/gi, '안쪽'],
  [/\bcup foam\b/gi, '컵 폼'], [/\bcup\b/gi, '컵'], [/\bface\b/gi, '겉면'], [/\bmiddle\b/gi, '중간층'],
  [/\bdesign\b/gi, '디자인'], [/\bbaby\b/gi, '베이비'],

  // 접속사는 마지막에 — 앞선 구문 매칭을 깨뜨리지 않도록
  [/\bor\b/gi, '또는'], [/\band\b/gi, '및'],
];

/**
 * 지역만 적힌 원산지(공식몰 `MADE IN EUROPE`)의 고시 표 문구. 나라 코드가 아니므로 관세 판정에는 안 쓴다
 * (CLAUDE.md 규칙 5, 2026-11-16). 실제 제조국은 출고 전 검수에서 라벨로 확인한다.
 */
const REGION_KO = { europe: '유럽' };
function regionNote(region) {
  const ko = REGION_KO[String(region ?? '').trim().toLowerCase()];
  return ko ? `${ko} (공식몰 표기, 국가는 실물 라벨 기준)` : null;
}

function ko(text) {
  if (!text) return null;
  let out = text;
  for (const [re, to] of FABRIC_KO) out = out.replace(re, to);
  // `충전재: Fill: 75% duck down` → 수집기가 붙인 머리말과 원문의 부위 이름이 겹친다 (2026-12-23 폴로·룰루레몬)
  out = out.replace(/충전재:\s*충전재:/g, '충전재:');
  return out.replace(/\s{2,}/g, ' ').replace(/\s+([,.])/g, '$1').trim() || null;
}

// ── 고시 항목 추출 ────────────────────────────────────────────────

/** 코치: `Materials\n<줄들>` 블록 */
function coachMaterial(text) {
  const m = text?.match(/^Materials\s*\n([\s\S]*?)(?:\n\s*\n|\n[A-Z][a-z]+\s*\n)/m);
  return m ? m[1].trim().split('\n').map((l) => l.trim()).filter(Boolean).join(', ') : null;
}

/**
 * 폴로 문장들. 한 줄에 여러 문장이 붙어 온다 — `100% cotton. Machine washable. Imported.`
 * 줄 단위로만 보면 이 줄이 통째로 빠진다(실측: 11개 중 4개가 소재·취급 둘 다 비었다).
 * 소수점(`26.75"`)은 마침표 뒤에 공백이 없으므로 끊지 않는다.
 */
function poloSentences(text) {
  return (text ?? '')
    .split('\n')
    .flatMap((l) => l.split(/(?<=\.)\s+/))
    .map((x) => x.trim())
    .filter(Boolean);
}

/** 폴로: 혼용률 문장. `Body: 80% wool, 20% cashmere.` 처럼 부위가 앞에 올 수 있다 */
function poloMaterial(text) {
  const hit = poloSentences(text).find((x) => /^(?:[A-Z][A-Za-z ]{0,20}:\s*)?\d{1,3}%\s*[A-Za-z]/.test(x));
  return hit ? hit.replace(/\.\s*$/, '').trim() : null;
}

/** 폴로: 세탁 안내 문장 */
function poloCare(text) {
  const hit = poloSentences(text).find((x) => /^(?:Hand wash|Machine wash|Dry clean)/i.test(x));
  return hit ? hit.trim() : null;
}

/** 룰루레몬: `Materials` ~ `Care` ~ 끝 */
function lululemonMaterialCare(text) {
  const mat = text?.match(/^Materials\s*\n([\s\S]*?)\n\s*Care\s*\n/m);
  // `$`에 m 플래그를 함께 쓰면 줄 끝에서 끊긴다 — Care 블록 전체를 가져와야 한다
  const care = text?.match(/\n\s*Care\s*\n([\s\S]*?)(?:\n?\s*[\d.,]+CAD\s*$|$)/);
  const clean = (s) =>
    s?.trim().split('\n').map((l) => l.trim()).filter((l) => l && l !== '•').join(', ') ?? null;
  return { material: clean(mat?.[1]), care: clean(care?.[1]) };
}

/** 브랜드 제조자 표기. 법인명을 지어내지 않고 브랜드 표기를 그대로 쓴다. */
const MANUFACTURER = {
  arcteryx: "Arc'teryx Equipment",
  coach: 'Coach',
  polo: 'Ralph Lauren',
  lululemon: 'lululemon athletica',
  'canada-goose': 'Canada Goose',
  nobis: 'Nobis',
  tumi: 'TUMI',
  alo: 'Alo Yoga',
};

// ── 이미지 변환 ───────────────────────────────────────────────────

/**
 * 카드 컷(4:5)으로 자른다.
 *
 * **`position: 'attention'`을 쓰지 않는다.** 이미지마다 "흥미로운 영역"을 새로 찾기 때문에
 * 같은 촬영 규격의 상품인데도 어떤 카드만 다르게 잘린다 — 실측: 캐나다구스 7개 중
 * Langford만 머리가 잘리고 바닥이 들어왔다. 그리드는 리듬이 생명이라(DESIGN.md §12-1)
 * 한 장이 튀면 줄 전체가 어긋나 보인다.
 *
 * 대신 원본 비율로 가른다. 자르는 방향이 정해지기 때문이다.
 *   4:5보다 세로로 긴 원본(인물 전신 컷)  → 세로가 잘린다. 위를 고정해 얼굴을 남긴다.
 *   그 외(가방·액세서리 정사각 컷)        → 가로가 잘리거나 안 잘린다. 가운데가 맞다.
 */
async function toCard(srcPath, destBase, box = null) {
  let buf = await readFile(srcPath);
  let { width, height } = await sharp(buf).metadata();
  // 비율 상자 [x0,y0,x1,y1] 가 오면 그 부분만 먼저 잘라 낸다 (착용 컷의 상의·하의 클로즈업)
  if (box) {
    const left = Math.round(box[0] * width);
    const top = Math.round(box[1] * height);
    const w = Math.min(width - left, Math.round((box[2] - box[0]) * width));
    const h = Math.min(height - top, Math.round((box[3] - box[1]) * height));
    buf = await sharp(buf).extract({ left, top, width: w, height: h }).toBuffer();
    width = w;
    height = h;
  }
  const position = width / height < 4 / 5 ? 'north' : 'centre';

  await sharp(buf)
    .resize(CARD_W, Math.round(CARD_W * 1.25), { fit: 'cover', position })
    .webp({ quality: 78 })
    .toFile(`${destBase}-card.webp`);
}

async function toDetail(srcPath, destBase) {
  await sharp(await readFile(srcPath))
    .resize(DETAIL_W, null, { withoutEnlargement: true })
    .webp({ quality: 80 })
    .toFile(`${destBase}.webp`);
}

// ── 실행 ─────────────────────────────────────────────────────────

const arcteryx = await parseAll();
const others = await parseNewBrands();

/*
 * 한 번에 하나만 돈다. 두 개가 겹치면 뒤에 시작한 쪽이 아래 rm 으로 앞쪽의 작업 폴더를
 * 지우고, 앞쪽은 반쯤 빈 폴더를 public 에 바꿔 끼운다 — 실측(2026-11-15 10:01): "2558장 변환"
 * 으로 끝났는데 public/images/products 에 541장만 남아 상품 87개의 대표 사진이 사라졌다.
 * 잠금 파일에 pid 를 적고, 그 프로세스가 이미 없으면 남은 잠금으로 보고 넘겨받는다.
 */
const LOCK = join(ROOT, 'node_modules/.cache/import-catalog.lock');
await mkdir(join(ROOT, 'node_modules/.cache'), { recursive: true });
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
/*
 * 앞의 실행이 끝날 때까지 기다린다. 예전엔 곧바로 실패로 끝냈는데, 감시 서비스의 URL 등록이
 * 수동 실행과 겹치자 받아 온 요청 30건이 전부 '실패' 로 찍혔다(실측 2026-11-16 09:35 UTC) —
 * 사진·상세는 다 받아 놓고 카탈로그 단계에서만 밀린 것이다. 이미지 변환이 5분 넘게 걸리므로
 * 넉넉히 30분까지 기다린다.
 */
const WAIT_MS = 30 * 60_000;
const waitStart = Date.now();
let announced = false;
for (;;) {
  const held = Number((await readFile(LOCK, 'utf8').catch(() => '')).trim());
  if (!held || held === process.pid || !alive(held)) break;
  if (Date.now() - waitStart > WAIT_MS) {
    console.error(`다른 catalog:import 가 30분 넘게 실행 중이다 (pid ${held}). 끝난 뒤 다시 돌려라 — 겹치면 사진이 지워진다.`);
    process.exit(1);
  }
  if (!announced) {
    console.log(`다른 catalog:import 가 실행 중이다 (pid ${held}) — 끝날 때까지 기다린다.`);
    announced = true;
  }
  await new Promise((r) => setTimeout(r, 5_000));
}
await writeFile(LOCK, String(process.pid), 'utf8');
process.on('exit', () => {
  try {
    if (readFileSync(LOCK, 'utf8').trim() === String(process.pid)) unlinkSync(LOCK);
  } catch {
    // 이미 없다
  }
});

await rm(STAGE_IMG, { recursive: true, force: true });
await mkdir(STAGE_IMG, { recursive: true });

const catalog = [];
// 파서가 규칙에서 벗어난 원본 폴더를 건너뛴 기록. 조용히 사라지면 아무도 모른다.
const warnings = [...parseWarnings];

/*
  확장·북마클릿이 공식몰 상품 페이지에서 걷어 온 고시 항목(스크래핑 쪽이 쓴다).

  **바닥값으로만 쓴다.** details.txt 가 사람이 고른 값이라 언제나 이긴다.
  원산지도 쓴다 — 규칙 5 는 실물 라벨 **또는 그 상품의 공식몰 페이지 표기**를 인정한다
  (2026-10-08 개정). 수집기는 상품 상세 구획에서 아는 나라 이름만 원산지로 잡고,
  메뉴의 "Made in Canada" 컬렉션 링크 같은 것은 거른다. 브랜드 국적 추정은 여전히 금지.

  예전엔 이 파일을 아무도 읽지 않았다. 수집기는 "반영하려면 catalog:import" 라고
  안내했지만 여기서 열어 보지 않아서, 걷어 온 고시가 카탈로그에 한 번도 닿지 않았다.
*/
const collectedDisclosure = await loadCollectedDisclosure((w) => warnings.push(w));
// 확장이 걷어 온 상세 문구(HIGHLIGHTS · DETAILS). details.txt 에 없는 부분만 채운다 (scripts/brand-details.mjs)
const collectedText = await loadCollectedDisclosure((w) => warnings.push(w), 'scripts/product-text.json');
const koreanDisclosure = await loadKoreanDisclosure((w) => warnings.push(w));
// 한국 공식몰 정발가 (코치·폴로, 상품코드로 맞춘 것만) — 없거나 깨졌으면 비운다. 정발가가 없으면 할인율을 안 보여 줄 뿐이다
const krPrices = await readFile(join(ROOT, 'scripts/kr-prices.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({}));

/*
  스크래핑 프로젝트가 모아 둔 공식몰 상품 상세. 없으면 빈 객체이고 임포트는 그대로 돈다 —
  상세는 있으면 좋은 값이지 카탈로그를 만드는 전제가 아니다.
*/
const arcteryxDetails = await loadArcteryxDetails((w) => warnings.push(w));
const officialUrls = await loadOfficialUrls((w) => warnings.push(w));

/*
  구매 경로. 결제는 스마트스토어가 하므로(20260828000007) 여기 값이 없으면 살 방법이 없다.

  **색상별 값이 있으면 그것이 이긴다.** 스마트스토어에 색상마다 상품을 따로 등록하면
  고객이 우리 화면에서 고른 색을 거기서 다시 고르지 않아도 된다 — 그게 이 파일의 존재 이유다.
*/
const smartstoreUrls = await loadManualUrls('scripts/smartstore-urls.json', (w) => warnings.push(w));

/**
 * 옵션 하나의 공식몰 주소. 색상별 값이 있으면 그것이 정확하다.
 * 없으면 null 이다 — 상품 주소로 떨어뜨리는 판단은 읽는 쪽이 한다.
 */
const colorUrl = (productSlug, color) => officialUrls.byColor[productSlug]?.[color] ?? null;

/**
 * 색상 폴더로 찾는 공식몰 주소. intake 가 적어 둔 값이다.
 * 손으로 넣은 값이 없을 때만 쓴다 — `colorUrl` 뒤에 둔다.
 */
const dirUrl = (dir) => {
  if (!dir) return null;
  const rel = relative(ROOT, dir).split(sep).join('/');
  return officialUrls.byDir[rel] ?? null;
};

/**
 * 상품 폴더 아래 아무 색상의 intake 주소. 아크테릭스는 색상 폴더 없이 상품 폴더 하나에
 * 이미지를 모으는데, intake 는 `<상품 폴더>/<색상>` 으로 적는다 — 색상 폴더 키로는
 * 영영 안 맞는다. 이걸 안 읽어서 공식몰 URL 등록으로 들어온 아크테릭스 상품이
 * `officialUrl = 없음` 으로 DB 에 들어갔다 (실측 2026-11-07: 7건).
 */
const productDirUrl = (dir) => {
  if (!dir) return null;
  const prefix = `${relative(ROOT, dir).split(sep).join('/')}/`;
  const hit = Object.entries(officialUrls.byDir).find(([k]) => k.startsWith(prefix));
  return hit?.[1] ?? null;
};

/** 채워 넣은 색상 중 카탈로그에 없는 것. 색상명을 고치면 조용히 버려지므로 경고한다. */
/*
 * 같은 색인데 공식몰이 줄임 표기로 한 번 더 내놓은 색상 — 카탈로그에서 뺀다
 * (운영자 승인 2026-12-24 "같은 색이면 하나로 합침").
 * 원본 폴더는 지우지 않는다. 남기는 쪽은 줄이지 않은 이름이다. 같은 색임은 공식몰 주소와 사진으로
 * 확인했다(Wyndham 은 사진 md5 까지 같다). 번역하면 이름까지 같아져 같은 스와치가 두 칸 보였다.
 * DB 쪽 옵션은 scripts/retire-gone-colours.mjs 가 끈다.
 */
const DUPLICATE_COLOURS = [
  { slug: 'canada-goose-wyndham-parka-men', drop: 'Classic Disc / Atlantic Nvy', keep: 'Classic Disc / Atlantic Navy' },
  { slug: 'canada-goose-youth-expedition-parka', drop: 'Nrth Star Wh', keep: 'North Star White' },
  { slug: 'canada-goose-youth-logan-parka', drop: 'Nrth Star Wh', keep: 'North Star White' },
  { slug: 'canada-goose-youth-vanier-vest', drop: 'Northstar White', keep: 'North Star White' },
  { slug: 'canada-goose-kids-vanier-vest', drop: 'Northstar White', keep: 'North Star White' },
];

function dropDuplicateColours(productSlug, p) {
  for (const d of DUPLICATE_COLOURS.filter((x) => x.slug === productSlug)) {
    const before = p.colors.length;
    // 남길 색이 없으면 빼지 않는다 — 그때는 줄임 표기 쪽이 유일한 색이다
    if (!p.colors.some((c) => c.label === d.keep)) {
      warnings.push(`중복 색상 정리: ${productSlug} 에 남길 색 "${d.keep}" 가 없어 "${d.drop}" 를 그대로 둔다`);
      continue;
    }
    p.colors = p.colors.filter((c) => c.label !== d.drop);
    if (p.colors.length === before) warnings.push(`중복 색상 정리: ${productSlug} 에 "${d.drop}" 가 없다 — 목록을 지워도 된다`);
  }
}

function warnStrayColors(productSlug, colors) {
  for (const [label, map] of [['공식몰', officialUrls.byColor], ['스마트스토어', smartstoreUrls.byColor]]) {
    const known = map[productSlug];
    if (!known) continue;
    for (const c of Object.keys(known)) {
      if (!colors.includes(c)) warnings.push(`${label} URL: ${productSlug} 의 색상 "${c}" 이 카탈로그에 없다`);
    }
  }
}

/** 옵션 하나의 구매 경로. 없으면 null 이고, 상품 주소로 떨어뜨리는 판단은 읽는 쪽이 한다. */
const smartstoreOf = (productSlug, color) => smartstoreUrls.byColor[productSlug]?.[color] ?? null;
let converted = 0;

function categoryOfArcteryx(name) {
  if (/Backpack/i.test(name)) return 'bag';
  if (/Toque|Beanie|Cap|Hat/i.test(name)) return 'accessory';
  if (/Hoody|Hoodie/i.test(name)) return 'top';
  return 'outerwear';
}

// ── 아크테릭스 (가격표 + 폴더 가격) ───────────────────────────────
for (const p of arcteryx) {
  const folderName = p.name.replace(/\s+(Men|Women)'s$/i, '').trim();
  /*
    `(Outlet)` 은 우리가 폴더명에 붙인 구분표지다. 같은 이름의 상품이 정가·아울렛으로
    따로 팔릴 때 슬러그를 가르기 위한 것이고(`…-jacket-outlet-men`), 고객에게는
    한국어로 보여 준다 — 화면 문구는 전부 한국어다 (CLAUDE.md 코드 컨벤션).
  */
  const baseName = folderName.replace(/\s*\(Outlet\)/i, ' (아울렛)').replace(/\s{2,}/g, ' ').trim();
  const productSlug = slug(`arcteryx ${folderName} ${p.gender === 'unisex' ? '' : p.gender}`);

  /*
    가격표가 1순위, 폴더의 `가격.txt` 가 2순위다.

    엑셀은 원가·한국 정발가·마진까지 사람이 정해 둔 값이라 언제나 이긴다. 아울렛처럼
    수시로 들고 나는 상품까지 엑셀에 손으로 넣게 하면 그게 병목이 되므로, 행이 없으면
    다른 브랜드가 이미 쓰는 공식(priceFromCad)으로 떨어뜨린다.
  */
  const sheet = p.price?.priceKrw ? p.price : null;
  /*
    `가격.txt` 가 색상별로만 적혀 있으면(합치기로 받은 폴더) 상품 대표가는 그중 최저가로
    잡는다. 목록에 뜨는 값이 실제로 살 수 있는 가장 싼 값이어야 한다.
  */
  const colourCads = Object.values(p.priceFile?.byColour ?? {});
  const folderCad = p.priceFile?.cad ?? (colourCads.length ? Math.min(...colourCads) : null);
  if (!sheet && folderCad === null) {
    warnings.push(`Arc'teryx ${p.name}: 가격표에도 가격.txt 에도 값이 없음 — 건너뜀`);
    continue;
  }

  const category = categoryOfArcteryx(baseName);
  /*
    판매가는 엑셀이든 폴더든 **같은 공식**이다(2026-11-16 운영자 결정). 엑셀에 손으로 적힌
    판매가는 쓰지 않는다 — 옛 기준이라 순마진이 −1%~21% 로 들쭉날쭉했고 몇은 적자였다.
    엑셀에서는 CAD 원가와 한국 정발가만 가져온다.
  */
  const productCad = sheet ? sheet.cad : folderCad;
  // 아크테릭스는 시세 기준이다 — 정발가를 넘긴다. 경쟁가는 DB 에만 있어 재고 적재(load-stock)가 마저 맞춘다.
  const anchors = { krRetailKrw: sheet?.krRetailKrw ?? null };
  const auto = priceFromCad(productCad, category, 'arcteryx', anchors);
  const productPriceKrw = auto.priceKrw;
  const productCostKrw = auto.costKrw;
  const variants = [];

  for (const c of p.colors) {
    if (!c.hero) continue;
    const colorSlug = slug(c.color);
    const destBase = join(STAGE_IMG, `${productSlug}-${colorSlug}`);
    await toCard(join(p.dir, c.hero.file), destBase);
    await toDetail(join(p.dir, c.hero.file), destBase);
    converted += 2;

    const extras = [];
    /*
     * 같은 뷰는 한 번만. 사람이 넣은 `…-Back-View.avif` 옆에 URL 등록이 같은 컷을 `.jpg` 로
     * 또 받으면 둘이 같은 출력 이름이 되어 갤러리에 같은 사진이 두 번 들어갔다
     * (실측 2026-11-07: 5개 상품, React key 중복 오류). 먼저 온 것(파서 순서)을 쓴다.
     */
    const seenViews = new Set([slug(c.hero.view ?? 'view')]);
    for (const img of c.images.filter((i) => i !== c.hero)) {
      const view = slug(img.view ?? 'view');
      if (seenViews.has(view)) continue;
      seenViews.add(view);
      const b = `${productSlug}-${colorSlug}-${view}`;
      await toDetail(join(p.dir, img.file), join(STAGE_IMG, b));
      extras.push(`/images/products/${b}.webp`);
      converted++;
    }

    /*
      색상마다 값이 다를 수 있다. 아울렛은 한 상품 안에서도 색마다 값이 갈린다
      (실측: Beta AR — Olive Moss 420, 나머지 588). 상품 하나에 가격 하나로 뭉치면
      절반은 틀린 값으로 판다.
    */
    const colourCad = p.priceFile?.byColour?.[colourKey(c.color)] ?? null;
    const colourPrice = colourCad === null ? null : priceFromCad(colourCad, category, 'arcteryx', anchors);

    variants.push({
      color: c.color,
      colorKo: koLabel(c.color),
      // 색상마다 상품코드가 다를 수 있다 — 한 폴더에 세대가 섞이면 그렇다.
      sku: `${c.sku ?? p.sku ?? 'X'}-${colorSlug.toUpperCase()}`,
      cardImage: `/images/products/${productSlug}-${colorSlug}-card.webp`,
      detailImages: [`/images/products/${productSlug}-${colorSlug}.webp`, ...extras],
      officialUrl: colorUrl(productSlug, c.color) ?? dirUrl(join(p.dir, c.color)),
      smartstoreUrl: smartstoreOf(productSlug, c.color),
      ...(colourPrice
        ? {
            cadCents: Math.round(colourCad * 100),
            costKrw: colourPrice.costKrw,
            priceKrw: colourPrice.priceKrw,
          }
        : {}),
    });
  }

  if (variants.length === 0) {
    warnings.push(`Arc'teryx ${p.name}: 이미지 없음 — 건너뜀`);
    continue;
  }

  const detail = arcteryxDetails[productSlug] ?? null;
  warnStrayColors(productSlug, variants.map((v) => v.color));

  catalog.push({
    slug: productSlug,
    brand: "Arc'teryx",
    brandSlug: 'arcteryx',
    name: baseName,
    gender: p.gender,
    category,
    /*
      공식몰 `Materials & Care` 에서 읽은 값이다(규칙 5 가 인정하는 출처). 못 읽었으면
      null로 둔다 — 원산지는 관세(CKFTA)를 가르므로 추정해서 채우지 않는다.
      실측: 아크테릭스는 베트남·방글라데시·중국·인도네시아 생산이라 **캐나다산이 아니다.**
    */
    originCountry: koreanDisclosure[productSlug]?.origin ?? detail?.originCountry ?? countryCode(collectedDisclosure[productSlug]?.origin) ?? null,
    originNote: koreanDisclosure[productSlug]?.origin ?? detail?.originCountry ?? countryCode(collectedDisclosure[productSlug]?.origin) ? null : regionNote(collectedDisclosure[productSlug]?.region),
    material: koreanDisclosure[productSlug]?.material ?? (detail?.materials.join(' / ') || ko(collectedDisclosure[productSlug]?.material) || null),
    care: koreanDisclosure[productSlug]?.care ?? (detail?.care.join(', ') || ko(collectedDisclosure[productSlug]?.care) || null),
    manufacturer: MANUFACTURER.arcteryx,
    /** 공식몰 표기 무게. 없으면 카테고리 추정값으로 배송비를 잡는다 */
    weightG: detail?.weightG ?? null,
    details: detail
      ? {
          description: detail.description,
          productTip: detail.productTip,
          fit: detail.fit,
          groups: detail.groups,
          sourceUrl: detail.sourceUrl,
        }
      : null,
    cadCents: Math.round(productCad * 100),
    costKrw: productCostKrw,
    priceKrw: productPriceKrw,
    krRetailKrw: sheet?.krRetailKrw ?? null,
    // 경쟁사식 배송비(computeStorePrice). 실제 운임이 정해지면 src/lib/shipping 의 표를 바꾼다.
    shippingKrw: auto.shippingKrw,
    // TODO(data): 스마트스토어에 상품을 올리고 URL을 넣는다. 없으면 구매 버튼이 안 뜬다.
    smartstoreUrl: smartstoreUrls.byProduct[productSlug] ?? null,
    // 상세 수집분과 재고 수집분이 같은 주소를 준다(24/24 대조 확인). 수집기 쪽을 먼저 본다.
    officialUrl: officialUrls.byProduct[productSlug] ?? detail?.sourceUrl ?? productDirUrl(p.dir) ?? null,
    sizes: category === 'accessory' || category === 'bag' ? ['ONE SIZE'] : ['XS', 'S', 'M', 'L', 'XL'],
    variants,
  });
}

// ── 코치 · 폴로 · 룰루레몬 (폴더 텍스트 기반) ─────────────────────
for (const p of others) {
  const productSlug = productSlugOf(p);
  dropDuplicateColours(productSlug, p);
  /*
   * 0바이트 사진(받다 끊긴 파일)은 뺀다. 한 장 때문에 sharp 가 'Input Buffer is empty' 로 죽어
   * 카탈로그 전체가 멈췄다 (실측 2026-11-16: 룰루레몬 Dance Studio / Graphite Grey / 7.jpg).
   */
  for (const c of p.colors) {
    const kept = [];
    for (const f of c.images) {
      if ((await stat(join(c.dir, f)).catch(() => null))?.size) kept.push(f);
      else warnings.push(`${p.brand} ${p.name} / ${c.label}: 빈 사진 ${f} — 건너뜀`);
    }
    c.images = kept;
  }
  const priced = p.colors.filter((c) => c.priceCad && c.images.length > 0);

  if (priced.length === 0) {
    warnings.push(`${p.brand} ${p.name}: 가격 정보 없음 — 건너뜀 (색상 ${p.colors.length}개)`);
    continue;
  }
  if (priced.length < p.colors.length) {
    warnings.push(
      `${p.brand} ${p.name}: 색상 ${p.colors.length - priced.length}개에 가격이 없어 제외 ` +
        `(${p.colors.filter((c) => !c.priceCad).map((c) => c.label).join(', ')})`,
    );
  }

  const variants = [];
  // 대표 배송비는 대표 가격과 같은 색상(첫 색상)의 것이다
  let leadShippingKrw = null;
  for (const c of priced) {
    const colorSlug = slug(c.key);
    const base = `${productSlug}-${colorSlug}`;
    const hero = c.images[0];

    await toCard(join(c.dir, hero), join(STAGE_IMG, base));
    await toDetail(join(c.dir, hero), join(STAGE_IMG, base));
    converted += 2;

    const extras = [];
    for (const [i, file] of c.images.slice(1).entries()) {
      const b = `${base}-${i + 2}`;
      await toDetail(join(c.dir, file), join(STAGE_IMG, b));
      extras.push(`/images/products/${b}.webp`);
      converted++;
    }

    // 정발가가 있으면 그 아래로 맞춘다 — 모든 브랜드 시세 상한 (2026-12-16, src/lib/pricing)
    const { costKrw, priceKrw, shippingKrw } = priceFromCad(c.priceCad, p.category, p.brandSlug, {
      krRetailKrw: krPrices[productSlug]?.krw ?? null,
      productSlug,
    });
    if (variants.length === 0) leadShippingKrw = shippingKrw;
    variants.push({
      color: c.label,
      colorKo: koLabel(c.label),
      sku: c.styleNo ? `${c.styleNo}-${colorSlug.toUpperCase()}` : `${slug(p.brandSlug).toUpperCase()}-${colorSlug.toUpperCase()}`,
      cardImage: `/images/products/${base}-card.webp`,
      detailImages: [`/images/products/${base}.webp`, ...extras],
      // 캐나다구스는 색상(·디스크)마다 PDP 가 따로다. 있으면 그것이 정확하다.
      officialUrl: colorUrl(productSlug, c.label) ?? dirUrl(c.dir),
      smartstoreUrl: smartstoreOf(productSlug, c.label),
      // 코치는 소재가 다르면 값이 다르다. 상품 하나에 가격 하나로 뭉치지 않는다.
      cadCents: Math.round(c.priceCad * 100),
      costKrw,
      priceKrw,
      /*
        치수·소재·손잡이·스트랩·특징. **색상마다 다르다** — 코치는 한 상품 폴더에
        스타일이 다른 제품을 묶어 두어서 Brooklyn 28만 해도 색상별로 치수가 다르다.
        그래서 상품이 아니라 variant에 붙인다 (scripts/coach-specs.mjs 참고).
      */
      specs: p.brandSlug === 'coach'
        ? coachSpecs(c.detailsText, (w) => warnings.push(`Coach ${p.name} / ${c.label}: ${w}`))
        : undefined,
    });
  }

  // 대표 가격은 첫 색상의 값이다 — 카드에 쓰는 이미지와 같은 색상이어야 한다
  const lead = variants[0];
  warnStrayColors(productSlug, variants.map((v) => v.color));
  // 알로는 details.txt 의 `Fabrication` 목록에서 혼용률·세탁 줄을 가른다 (scripts/brand-details.mjs)
  const alo = p.brandSlug === 'alo' ? aloMaterialCare(p.detailsText, (w) => warnings.push(`${p.brand} ${p.name}: ${w}`)) : null;
  const material =
    p.brandSlug === 'coach' ? ko(coachMaterial(priced[0].detailsText))
    : p.brandSlug === 'polo' ? ko(poloMaterial(p.detailsText))
    : alo ? ko(alo.material)
    : ko(lululemonMaterialCare(p.detailsText).material);
  const care =
    p.brandSlug === 'polo' ? ko(poloCare(p.detailsText))
    : p.brandSlug === 'lululemon' ? ko(lululemonMaterialCare(p.detailsText).care)
    : alo ? alo.care
    : null;
  // 원본 폴더에 없으면 공식몰에서 걷어 온 값으로 채운다
  const collected = collectedDisclosure[productSlug] ?? {};
  /*
    상품 대표 페이지. 색상마다 PDP 가 다른 브랜드는 색상 것 중 하나면 충분하다 —
    없으면 재고 수집이 열 페이지를 모르고, 상품만 올라간 채 재고가 안 붙는다.
  */
  const officialUrl =
    officialUrls.byProduct[productSlug] ?? variants.find((v) => v.officialUrl)?.officialUrl ?? null;
  // 공식몰 상세(설명·디테일·실측). 코치는 색상별 specs 가 맡는다 (scripts/brand-details.mjs)
  const details = brandDetails(
    p.brandSlug,
    p.detailsText,
    officialUrl,
    (w) => warnings.push(`${p.brand} ${p.name}: ${w}`),
    collectedText[productSlug] ?? null,
  );

  catalog.push({
    slug: productSlug,
    brand: p.brand,
    brandSlug: p.brandSlug,
    name: p.name,
    gender: p.gender,
    category: p.category,
    /*
      실물 라벨 또는 그 상품의 공식몰 표기 (규칙 5). 브랜드 국적으로 추정하지 않는다 (PROJECT.md §3.3).
      details.txt 의 `ORIGIN / Made in …` 문장이 먼저이고, 없으면 확장이 그 상품 페이지에서
      걷어 온 원산지다. 둘 다 없으면 null — 게시가 막힌다.
      CA면 CKFTA로 관세가 0%가 되지만 **부가세 10%는 그대로 부과된다.**
    */
    // 한국 공식몰 고시가 있으면 그것이 먼저다 (scripts/korean-disclosure.json)
    originCountry: koreanDisclosure[productSlug]?.origin ?? p.originCountry ?? countryCode(collected.origin) ?? null,
    originNote: koreanDisclosure[productSlug]?.origin ?? p.originCountry ?? countryCode(collected.origin) ? null : regionNote(collected.region),
    material: koreanDisclosure[productSlug]?.material ?? material ?? ko(collected.material) ?? null,
    care: koreanDisclosure[productSlug]?.care ?? care ?? ko(collected.care) ?? null,
    manufacturer: MANUFACTURER[p.brandSlug] ?? null,
    cadCents: lead.cadCents,
    costKrw: lead.costKrw,
    priceKrw: lead.priceKrw,
    /*
      한국 정발가는 확인된 것만 넣는다. 추정치를 넣지 않는다.
      코치·폴로는 한국 공식몰에서 **같은 상품코드**의 정상가를 읽어 온 값이다
      (스크래핑 npm run kr-prices → scripts/kr-prices.json, 2026-11-16).
    */
    krRetailKrw: krPrices[productSlug]?.krw ?? null,
    // 경쟁사식 배송비(computeStorePrice). 실제 운임이 정해지면 src/lib/shipping 의 표를 바꾼다.
    shippingKrw: leadShippingKrw,
    // TODO(data): 스마트스토어에 상품을 올리고 URL을 넣는다. 없으면 구매 버튼이 안 뜬다.
    smartstoreUrl: smartstoreUrls.byProduct[productSlug] ?? null,
    details,
    officialUrl,
    sizes: p.sizes,
    variants,
  });
}

/*
 * 한 스타일 코드가 두 상품에 걸려 있으면 같은 상품이 두 번 등록된 것이다 — 폴더 이름만 달라
 * 따로 잡혔을 때 생긴다. 막지는 않는다(어느 쪽이 맞는지는 사람이 본다). 경고로 드러낸다.
 * 코드가 없는 브랜드는 SKU 머리에 브랜드명이 들어가 있어(`LULULEMON-…`) 뺀다.
 * 등록 단계의 중복 판정은 스크래핑 src/details/dedupe.ts 다 — 이건 그걸 지나친 것의 마지막 그물이다.
 */
/*
 * 모델 착용 컷 (운영자 2026-12-14). 원본은 `모델착용/{남자,여자}/<상품>-<색상>-{m|w}-<번호>.{jpg,png}`.
 * 상세 스튜디오(스마트스토어·웹 상품 상세 아래)와 목록 카드 대표 사진에 쓴다. 웹 상품 상세 갤러리는
 * 공식 사진 그대로라 detailImages 에 섞지 않고 modelImages 로 따로 둔다.
 * 이름이 카탈로그와 다른 파일은 scripts/model-shots.json 에서 잇는다. 못 이으면 경고만 낸다.
 */
{
  const MODEL_DIR = join(ROOT, '모델착용');
  let aliases = {};
  try {
    aliases = JSON.parse(await readFile(join(ROOT, 'scripts/model-shots.json'), 'utf8'));
  } catch {
    // 연결표가 없으면 이름이 정확히 맞는 것만 붙는다
  }
  const noCard = new Set(Array.isArray(aliases._noCard) ? aliases._noCard : []);
  // 카드 자르기 상자 (scripts/model-crops.py 가 몸 관절 위치로 만든다). 없으면 원본 그대로 자른다
  let crops = {};
  try {
    crops = JSON.parse(await readFile(join(ROOT, 'scripts/model-crops.json'), 'utf8'));
  } catch {
    // 상자 파일이 없으면 예전처럼 전신으로 자른다
  }
  // 상의면 상의, 하의면 하의가 크게 보이게 (운영자 2026-12-15). 가방·액세서리는 전신 그대로
  const CROP_KIND = { top: 'top', outerwear: 'outer', bottom: 'bottom' };
  const byBase = new Map();
  const categoryOf = new Map();
  for (const p of catalog) {
    for (const v of p.variants) {
      const b = v.cardImage.replace('/images/products/', '').replace(/-card\.webp$/, '');
      byBase.set(b, v);
      categoryOf.set(b, p.category);
    }
  }
  const shots = new Map(); // base → [{ n, file }]
  const unmatched = [];
  for (const sub of ['남자', '여자']) {
    let files = [];
    try {
      files = readdirSync(join(MODEL_DIR, sub));
    } catch {
      continue;
    }
    for (const f of files) {
      const m = f.match(/^(.*?)(?:-[mw])?-(\d+)\.(jpe?g|png|webp|avif)$/i);
      if (!m) continue;
      const base = byBase.has(m[1]) ? m[1] : aliases[m[1]];
      if (!base || !byBase.has(base)) {
        unmatched.push(`${sub}/${f}`);
        continue;
      }
      if (!shots.has(base)) shots.set(base, []);
      shots.get(base).push({ n: Number(m[2]), file: join(MODEL_DIR, sub, f) });
    }
  }
  let n = 0;
  for (const [base, list] of shots) {
    list.sort((a, b) => a.n - b.n);
    const v = byBase.get(base);
    v.modelImages = [];
    // 목록 카드 대표 후보 (운영자 2026-12-15): 뒷모습·얼굴 없는 클로즈업(_noCard)을 뺀 착용 컷 전부를
    // 카드 비율(4:5)로 따로 자른다. 어느 장을 쓸지는 화면이 무작위로 고른다(catalog.ts toCardProps)
    v.modelCardImages = [];
    for (const [i, s] of list.entries()) {
      if (noCard.has(basename(s.file))) continue;
      const box = crops[basename(s.file)]?.[CROP_KIND[categoryOf.get(base)]] ?? null;
      await toCard(s.file, join(STAGE_IMG, `${base}-model-${i + 1}`), box);
      v.modelCardImages.push(`/images/products/${base}-model-${i + 1}-card.webp`);
      converted++;
    }
    if (!v.modelCardImages.length) delete v.modelCardImages;
    for (const [i, s] of list.entries()) {
      const out = `${base}-model-${i + 1}`;
      await toDetail(s.file, join(STAGE_IMG, out));
      v.modelImages.push(`/images/products/${out}.webp`);
      converted++;
      n++;
    }
  }
  if (n) console.log(`모델 착용 컷: 옵션 ${shots.size}개에 ${n}장`);
  if (unmatched.length) {
    warnings.push(`모델 착용 컷 ${unmatched.length}장이 카탈로그 색상과 안 맞아 빠졌다 (scripts/model-shots.json 에 이으면 붙는다): ${unmatched.join(', ')}`);
  }
}

/*
 * 사이즈는 공식몰 표기를 따른다 (운영자 결정 2026-12-14, scripts/official-sizes.mjs).
 * 위에서 브랜드마다 넣은 사이즈는 공식몰 수집 기록이 아직 없는 상품의 자리표시다.
 */
{
  const official = await officialSizes(ROOT);
  let changed = 0;
  for (const p of catalog) {
    // 캐나다구스 아동·청소년은 나이를 붙인 표기를 유지한다 (운영자 결정 2026-12-14, preferences #16).
    // 폴로 아동은 공식몰 표기 자체가 나이 척도(2T·4·S (8))라 그대로 따른다.
    if (p.gender === 'kids' && p.brandSlug !== 'polo') continue;
    const got = official.get(p.slug);
    if (!got) continue;
    if (got.join('/') !== p.sizes.join('/')) changed++;
    p.sizes = got;
  }
  if (changed) console.log(`사이즈를 공식몰 표기로 맞춤: ${changed}개 상품`);
}

/*
 * 상품 설명은 RICKY 목소리로 다시 쓴 문구가 이긴다 (운영자 지시 2026-12-23, scripts/description-voice.json).
 * 공식몰 번역은 직역이라 어색했다. 다시 쓴 문구가 없는 상품은 번역이 그대로 나가고 경고한다.
 */
{
  const voice = JSON.parse(await readFile(join(ROOT, 'scripts/description-voice.json'), 'utf8'));
  const resolve = (slug, seen = new Set()) => {
    const v = voice[slug];
    if (typeof v !== 'string' || seen.has(slug)) return null;
    seen.add(slug);
    return v.startsWith('=') ? resolve(v.slice(1), seen) : v;
  };
  const slugs = new Set(catalog.map((p) => p.slug));
  let applied = 0;
  const missing = [];
  for (const p of catalog) {
    if (!p.details?.description) continue;
    const text = resolve(p.slug);
    if (text) {
      p.details.description = text;
      applied++;
    } else missing.push(p.slug);
  }
  for (const k of Object.keys(voice)) {
    if (!k.startsWith('_') && !slugs.has(k)) warnings.push(`description-voice.json: 카탈로그에 없는 상품 ${k}`);
  }
  if (missing.length) warnings.push(`상품 설명을 다시 쓰지 않은 상품 ${missing.length}개 — 공식몰 번역이 나간다: ${missing.join(', ')}`);
  console.log(`상품 설명 RICKY 문구 적용: ${applied}개 상품`);
}

{
  const owners = new Map();
  for (const p of catalog) {
    for (const v of p.variants) {
      const head = String(v.sku ?? '').split('-')[0];
      if (!head || /^[A-Z]{7,}$/.test(head) || head.toLowerCase() === p.brandSlug.replace(/-/g, '')) continue;
      const key = `${p.brandSlug}:${head}`;
      if (!owners.has(key)) owners.set(key, new Set());
      owners.get(key).add(p.slug);
    }
  }
  for (const [key, slugs] of owners) {
    if (slugs.size > 1) warnings.push(`같은 스타일 코드가 여러 상품에 있다 — ${key} : ${[...slugs].join(', ')} (중복 등록 의심)`);
  }
}

const header = `/**
 * ⚠️ 생성 파일 — 직접 수정하지 말 것. \`npm run catalog:import\`로 재생성한다.
 *
 * 원본: 아크테릭스/(+가격표 비교.xlsx) · 코치/ · 폴로/ · 룰루레몬/
 * 생성: ${new Date().toISOString().slice(0, 10)}
 *
 * 아직 채워야 하는 값:
 *   - originCountry: 실물 라벨 또는 그 상품의 공식몰 표기(규칙 5). 없으면 null. 브랜드 국적으로 추정 금지.
 *     캐나다산이 아니면 CKFTA 관세 면제를 받을 수 없다 (PROJECT.md §3.3).
 *   - weightG: 배송비 산정에 필요하다. 실측하거나 공식몰 스펙에서 가져온다.
 *   - krRetailKrw: 아크테릭스(가격표 엑셀)·코치·폴로(kr-prices.json)만 있다. 판매가가 이 값 −3% 를 넘지 않는다.
 *   - shippingKrw: 경쟁사식 배송비(computeStorePrice)다. 실제 운임이 정해지면 바꾼다.
 *   - smartstoreUrl: scripts/smartstore-urls.json 에 채운다. 없으면 구매 버튼 대신 안내가 뜬다.
 *     색상마다 스토어 상품을 따로 등록했으면 byColor 로 적는다 — 그러면 고객이 색을 다시 안 고른다.
 */
`;

const types = `export type CatalogVariant = {
  color: string;
  colorKo: string;
  sku: string;
  cardImage: string;
  detailImages: string[];
  /** 우리 모델 착용 컷. 상세 스튜디오가 대표·착용 컷으로 쓴다. 웹 상품 상세 갤러리는 공식 사진 유지 */
  modelImages?: string[];
  /** 카드 비율로 자른 착용 컷 (뒷모습·클로즈업 제외). 목록 카드가 이 중 하나를 무작위로 대표로 쓴다 */
  modelCardImages?: string[];
  /**
   * 이 색상의 공식몰 페이지. 색상마다 PDP 가 다른 브랜드(캐나다구스)에서만 채워진다.
   * null 이면 상품 단위 officialUrl 로 떨어진다 — 그 판단은 읽는 쪽이 한다.
   */
  officialUrl: string | null;
  /**
   * 이 색상만의 스마트스토어 상품 페이지. 색상마다 상품을 따로 등록했을 때 채워진다.
   * 있으면 고객이 우리 화면에서 고른 색을 스마트스토어에서 다시 고르지 않아도 된다.
   * null 이면 상품 단위 smartstoreUrl 로 떨어진다 — 그 판단은 읽는 쪽이 한다.
   */
  smartstoreUrl: string | null;
  /** 색상마다 값이 다른 경우에만 있다 (코치 — 소재가 다르면 가격이 다르다) */
  cadCents?: number;
  costKrw?: number;
  priceKrw?: number;
  /**
   * 상품 상세에 그대로 띄우는 스펙. 공식몰 표기를 옮긴 것이고 지어낸 값이 아니다.
   * 코치만 있다 — 다른 브랜드는 원본에 이만한 구조가 없다.
   */
  specs?: { label: string; values: string[] }[];
};

export type CatalogProduct = {
  slug: string;
  brand: string;
  brandSlug: string;
  name: string;
  gender: 'men' | 'women' | 'unisex' | 'kids';
  category: string;
  /** 실물 라벨 기준. 미확인이면 null */
  originCountry: string | null;
  /**
   * 나라 코드로 못 적는 공식몰 원산지 표기(\`유럽\` 등). 고시 표에만 쓰고 관세 판정에는 안 쓴다.
   * originCountry 가 있으면 null 이다.
   */
  originNote?: string | null;
  /** 공식몰 표기 무게(g). 없으면 카테고리 추정값을 쓴다 (weightGOf) */
  weightG?: number | null;
  /**
   * 공식몰 상품 상세. 아크테릭스는 scripts/arcteryx-ko.mjs, 나머지 브랜드는
   * scripts/brand-details.mjs 가 문장 사전으로 옮긴다. 사전에 없는 문장은 영문 그대로다.
   * 코치는 없다 — 색상별 specs 가 같은 역할을 한다.
   */
  details?: {
    description: string | null;
    productTip: string | null;
    fit: { label: string; text: string | null } | null;
    groups: { label: string; values: string[] }[];
    sourceUrl: string | null;
  } | null;
  /** 상품 정보 제공 고시 — 케어 라벨에서 옮긴 값. 없으면 null */
  material: string | null;
  care: string | null;
  manufacturer: string | null;
  cadCents: number;
  costKrw: number;
  /** 대표 판매가. 색상별로 다르면 variant.priceKrw가 우선한다 */
  priceKrw: number;
  /** 한국 정발가. 비교 표시용 */
  krRetailKrw: number | null;
  /**
   * 이 상품 한 점의 국제 배송비(원). 관리자 상품 등록 화면에서 직접 넣는다.
   * null이면 무게·부피 기반 계산값을 쓴다 — 0은 무료배송이므로 null과 다르다.
   */
  shippingKrw: number | null;
  /**
   * 네이버 스마트스토어 상품 URL. 결제는 전부 여기서 일어난다.
   * 없으면 살 수 있는 경로가 없으므로 PDP가 구매 버튼 대신 안내를 띄운다.
   */
  smartstoreUrl: string | null;
  /**
   * 이 상품의 브랜드 공식몰 페이지. 브랜드 홈이 아니라 상품 페이지다.
   * 없으면 null — 브랜드 홈 주소로 대신 채우지 않는다.
   */
  officialUrl: string | null;
  sizes: string[];
  variants: CatalogVariant[];
};
`;

// 다 만들었다 — 이제야 바꿔 끼운다. 이 사이 몇 밀리초만 비어 있다
const OLD_IMG = `${STAGE_IMG}.old`;
await rm(OLD_IMG, { recursive: true, force: true });
await rename(OUT_IMG, OLD_IMG).catch(() => {}); // 처음 돌리면 없을 수 있다
await rename(STAGE_IMG, OUT_IMG);
await rm(OLD_IMG, { recursive: true, force: true });

await writeFile(
  join(ROOT, 'src/lib/catalog.generated.ts'),
  `${header}\n${types}\nexport const CATALOG: CatalogProduct[] = ${JSON.stringify(catalog, null, 2)};

export function findBySlug(slug: string): CatalogProduct | undefined {
  return CATALOG.find((p) => p.slug === slug);
}
`,
);

const byBrand = {};
for (const p of catalog) byBrand[p.brandSlug] = (byBrand[p.brandSlug] ?? 0) + 1;

console.log(
  `상품 ${catalog.length}개 · 옵션 ${catalog.reduce((s, p) => s + p.variants.length, 0)}개 · 이미지 ${converted}장 변환`,
);
console.log('브랜드별: ' + Object.entries(byBrand).map(([b, n]) => `${b} ${n}`).join(' · '));
if (warnings.length) {
  console.log('\n확인이 필요한 것:');
  for (const w of warnings) console.log('  ' + w);
}
