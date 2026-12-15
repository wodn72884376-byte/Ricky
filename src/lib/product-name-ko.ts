/**
 * 상품명의 한국어 발음 표기 — 스토어 화면에 내는 이름 (운영자 요청 2026-12-06).
 *
 *   Atom Hoody          → 아톰 후디
 *   Beta AR Jacket      → 베타 AR 재킷
 *   Align™ High-Rise Pant 25 → 얼라인 하이라이즈 팬츠 25
 *
 * 번역이 아니라 **발음**이다. 모델 등급(AR·SL·SV·MX), 컵 사이즈(A–C), 숫자(25·2.0)는 영문 그대로 둔다 —
 * 공식몰과 대조하는 식별자라 바꾸면 같은 상품인지 알아볼 수 없다.
 *
 * 영문 원명은 버리지 않는다. 카탈로그·DB·수집기·관리자는 영문을 쓰고(`catalog.ts` 의 `nameEn`),
 * 검색은 두 이름을 모두 본다.
 *
 * 표기 기준: 폴로 한국 공식몰 상품명(`케이블 니트 코튼 카디건`, `릴렉스핏`, `크루넥`)을 따랐다.
 * Jacket 은 공식몰과 같은 `재킷`이다 (운영자 결정 2026-12-07).
 * 고칠 단어는 아래 사전에서 고친다. 사전에 없는 단어가 생기면 테스트가 잡는다.
 */

/** 여러 단어를 한 덩어리로 읽는 것. 단어별 사전보다 먼저 본다 (소문자 키) */
const PHRASE_KO: Record<string, string> = {
  'polo ralph lauren': '폴로 랄프 로렌',
  'relaxed fit': '릴렉스핏',
  'slim fit': '슬림핏',
  'zip up': '집업',
  'half zip': '하프집',
  'full zip': '풀집',
  'no line': '노 라인',
  'like a cloud': '라이크 어 클라우드',
  'fast and free': '패스트 앤 프리',
  'license to train': '라이선스 투 트레인',
  'with pockets': '위드 포켓',
};

/** 단어 하나 (소문자 키). 하이픈 복합어는 통째로 먼저 찾고, 없으면 조각마다 찾는다 */
const WORD_KO: Record<string, string> = {
  // 하이픈 복합어 — 붙여 읽는 관용 표기
  'high-rise': '하이라이즈',
  'mid-rise': '미드라이즈',
  'low-rise': '로우라이즈',
  'full-zip': '풀집',
  'half-zip': '하프집',
  'quarter-zip': '쿼터집',
  'v-neck': '브이넥',
  'scoop-neck': '스쿱넥',
  'funnel-neck': '퍼넬넥',
  'polo-collar': '폴로 칼라',
  'short-sleeve': '숏 슬리브',
  'wide-leg': '와이드 레그',
  'extra-wide': '엑스트라 와이드',
  'barrel-leg': '배럴 레그',
  'no-line': '노 라인',
  'bi-swing': '바이 스윙',
  'cold-weather': '콜드 웨더',
  'ultra-soft': '울트라 소프트',
  'garment-dyed': '가먼트 다이',
  '6-pocket': '6 포켓',
  '600-down-fill': '600 다운 필',

  // 아크테릭스
  alpha: '알파', atom: '아톰', beta: '베타', gamma: '감마', proton: '프로톤', sabre: '세이버',
  serratus: '세라투스', squamish: '스쿼미시', therme: '썸', ralle: '랄레', fissile: '피사일',
  altira: '알티라', clarkia: '클라키아', coelle: '코엘', elec: '일렉', naya: '나야', sentinel: '센티넬',
  stowhood: '스토후드', kyanite: '카이어나이트', thorium: '토륨',

  // 코치
  brooklyn: '브루클린', chelsea: '첼시', ella: '엘라', emily: '에밀리', faye: '페이', jade: '제이드',
  lana: '라나', nolita: '놀리타', station: '스테이션', teri: '테리', carryall: '캐리올',

  // 폴로
  polo: '폴로', ralph: '랄프', lauren: '로렌', yankees: '양키스', beaton: '비튼', aran: '아란',
  rugby: '럭비', oxford: '옥스퍼드', henley: '헨리', bear: '베어',

  // 룰루레몬
  align: '얼라인', define: '디파인', scuba: '스쿠바', wunder: '원더', wundermost: '원더모스트',
  swiftly: '스위프틀리', groove: '그루브', flexyflex: '플렉시플렉스', focuser: '포커서', energy: '에너지',
  softstreme: '소프트스트림', daydrift: '데이드리프트', nulu: '눌루', luon: '루온', polartec: '폴라텍',
  evolve: '이볼브', adapted: '어댑티드', state: '스테이트', dance: '댄스', studio: '스튜디오',
  mist: '미스트', over: '오버', silky: '실키', swift: '스위프트', groovy: '그루비', chill: '칠',
  cross: '크로스', hold: '홀드', cozy: '코지', big: '빅', flow: '플로우', claw: '클로', hair: '헤어',
  clip: '클립', jumbo: '점보', puff: '퍼프', train: '트레인', running: '러닝', trail: '트레일',
  free: '프리', track: '트랙', fast: '패스트', license: '라이선스', like: '라이크', cloud: '클라우드',

  // 캐나다구스 · 노비스 · 투미
  crofton: '크로프톤', snowy: '스노위', owl: '아울', vanier: '바니에', expedition: '익스페디션',
  juniper: '주니퍼', logan: '로건', chilliwack: '칠리왁', enduraluxe: '엔듀라럭스', freestyle: '프리스타일',
  garson: '가슨', langford: '랭포드', lodge: '로지', macmillan: '맥밀란', matawin: '마타윈',
  murray: '머레이', junction: '정션', montgomery: '몽고메리', puffer: '퍼퍼', wyndham: '윈덤', grandview: '그랜드뷰', louise: '루이즈', mystique: '미스티크',
  shelburne: '셸번', simcoe: '심코', soren: '소렌', alta: '알타', heritage: '헤리티지', milo: '마일로',
  ronin: '로닌', furless: '퍼리스', tumi: '투미', dynamic: '다이내믹', search: '서치', brief: '브리프',
  kids: '키즈', youth: '유스',

  // 알로
  alo: '알로', airlift: '에어리프트', alosoft: '알로소프트', airbrush: '에어브러시', softsculpt: '소프트스컬프트',
  accolade: '아콜레이드', goddess: '가디스', sherpa: '셰르파', rush: '러시', gold: '골드',
  intrigue: '인트리그', altitude: '알티튜드', serenity: '세레니티', coverup: '커버업', foxy: '폭시',
  polar: '폴라', retreat: '리트리트', scholar: '스콜라', suit: '수트', sway: '스웨이',
  legging: '레깅스', wide: '와이드', 'high-waist': '하이웨이스트',

  // 아크테릭스 (추가)
  andessa: '안데사',

  // 품목
  jacket: '재킷', hoody: '후디', hoodie: '후디', parka: '파카', vest: '베스트', bomber: '봄버',
  windbreaker: '윈드브레이커', sweater: '스웨터', cardigan: '카디건', shirt: '셔츠', crew: '크루',
  crewneck: '크루넥', tank: '탱크', top: '탑', bra: '브라', bralette: '브라렛', tight: '타이트',
  pant: '팬츠', sweatpant: '스웨트팬츠', jogger: '조거', trouser: '트라우저', short: '숏',
  bag: '백', backpack: '백팩', pack: '팩', crossbody: '크로스바디', shoulder: '숄더',
  drawstring: '드로스트링', fleece: '플리스', zip: '집', down: '다운', shell: '셸',

  // 소재 · 수식
  cable: '케이블', knit: '니트', cotton: '코튼', wool: '울', cashmere: '캐시미어', alpaca: '알파카',
  blend: '블렌드', velour: '벨루어', corduroy: '코듀로이', twill: '트윌', flannel: '플란넬',
  herringbone: '헤링본', shearling: '시어링', leather: '레더', loved: '러브드', mesh: '메시',
  rib: '립', ribbed: '립드', waffle: '와플', textured: '텍스처드', striped: '스트라이프',
  stripe: '스트라이프', quilted: '퀼티드', quilting: '퀼팅', snapped: '스냅', piped: '파이핑',
  panelled: '패널드', strappy: '스트래피', racerback: '레이서백', longline: '롱라인',
  cropped: '크롭', hooded: '후디드', packable: '패커블', shawl: '숄', barn: '반', colden: '콜든', gorham: '고럼', collared: '칼라드', sweatshirt: '스웨트셔츠', iconic: '아이코닉', flag: '플래그', '&': '&', skirt: '스커트', toggle: '토글', layer: '레이어', water: '워터', resistant: '레지스턴트', insulated: '인슐레이티드', lightweight: '라이트웨이트',
  oversized: '오버사이즈', relaxed: '릴렉스드', slim: '슬림', fit: '핏', stretch: '스트레치',
  regular: '레귤러', classic: '클래식', updated: '업데이티드', design: '디자인', extra: '엑스트라',
  large: '라지', mini: '미니', medium: '미디엄', light: '라이트', support: '서포트', cup: '컵',
  cups: '컵', thermal: '서멀', performance: '퍼포먼스', utility: '유틸리티', sports: '스포츠',
  yoga: '요가', tech: '테크', long: '롱', half: '하프', quarter: '쿼터', full: '풀', waist: '웨이스트',
  length: '렝스', leg: '레그', flared: '플레어', series: '시리즈', no: '노', line: '라인',
  pockets: '포켓', with: '위드', in: '인', the: '더', and: '앤', to: '투', a: '어', up: '업',

  // 2026-12-14 신규 입고 — 캐나다구스
  alberni: '알베르니', seymour: '시모어', sterling: '스털링', abbott: '애보트', aethera: '에테라',
  clair: '클레어', fallon: '팰런', trillium: '트릴리움', reversible: '리버서블', coat: '코트',
  // 2026-12-14 신규 입고 — 알로
  precision: '프리시전', rapid: '래피드', dreamlight: '드림라이트', muse: '뮤즈', splendor: '스플렌더',
  weekend: '위켄드', escape: '이스케이프', corset: '코르셋', bootcut: '부츠컷', straight: '스트레이트',
  pullover: '풀오버', sleeve: '슬리브', neck: '넥', mock: '모크',
};

/** 영문으로 둘 토큰 — 등급·사이즈 약어(대문자 1~3자, 대시 범위 포함)와 숫자·분수(7/8 · 1/4) */
const KEEP = /^(?:[A-Z]{1,3}(?:[-–][A-Z])?|[\d.]+|\d+\/\d+)$/;

/** 사전에서 한 단어를 찾는다. 하이픈 복합어는 통째로, 없으면 조각마다 */
function wordKo(word: string): string | null {
  // 대소문자를 보고 먼저 거른다 — 컵 사이즈 `A` 를 관사 `a`(어)로 읽으면 안 된다
  if (KEEP.test(word)) return word;
  const key = word.toLowerCase();
  if (WORD_KO[key]) return WORD_KO[key]!;
  // `Sweater2` 처럼 단어에 붙은 숫자
  const tail = /^(.*[a-z])(\d+)$/i.exec(word);
  if (tail) {
    const head = wordKo(tail[1]!);
    return head && `${head}${tail[2]}`;
  }
  if (word.includes('-')) {
    const parts = word.split('-').map(wordKo);
    return parts.every(Boolean) ? parts.join(' ') : null;
  }
  return null;
}

/**
 * 영문 상품명 → 한국어 발음 표기. 사전에 없는 단어는 영문 그대로 남긴다 —
 * 틀린 한글보다 원문이 낫다. `missingWords` 로 빠진 단어를 찾을 수 있다.
 */
export function koProductName(name: string): string {
  return convert(name).text;
}

/** 사전에 없어 영문으로 남은 단어들 (테스트·점검용) */
export function missingWords(name: string): string[] {
  return convert(name).missing;
}

function convert(name: string): { text: string; missing: string[] } {
  const missing: string[] = [];
  // ™ · ® 는 발음이 없다
  const tokens = name.replace(/[™®]/g, '').split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < tokens.length; ) {
    // 긴 구절부터 (최대 3단어)
    let matched = false;
    for (let n = Math.min(3, tokens.length - i); n >= 2; n -= 1) {
      const phrase = tokens.slice(i, i + n).join(' ').toLowerCase();
      if (PHRASE_KO[phrase]) {
        out.push(PHRASE_KO[phrase]!);
        i += n;
        matched = true;
        break;
      }
    }
    if (matched) continue;

    const token = tokens[i]!;
    i += 1;
    // 괄호 표기(`(아울렛)`)와 이미 한글인 것은 그대로
    if (/[가-힣]/.test(token) || /^\(.*\)$/.test(token)) {
      out.push(token);
      continue;
    }
    // 끝 문장부호(`Support,`)는 떼었다가 다시 붙인다
    const [, core = token, punct = ''] = /^(.*?)([,.;:]?)$/.exec(token) ?? [];
    const ko = wordKo(core);
    if (!ko) missing.push(core);
    out.push(`${ko ?? core}${punct}`);
  }
  return { text: out.join(' '), missing };
}
