/**
 * 반자동 수집용 북마클릿.
 *
 * 봇 차단이 걸린 사이트(룰루레몬·캐나다구스·폴로)를 자동화로 뚫는 대신,
 * **운영자가 평소 쓰는 브라우저로 보고 있는 페이지**에서 데이터를 걷어 온다.
 * 진짜 사람이 진짜 브라우저로 보는 것이므로 탐지가 성립하지 않고 약관 문제도 없다.
 *
 * 두 가지를 만든다.
 *   단건  상품 상세 페이지에서 그 상품 하나. 화면 상태까지 읽어 가장 정확하다.
 *   목록  카테고리·검색결과·위시리스트에서 **여러 상품을 한 번에**.
 *         상품마다 북마크를 누르게 하면 결국 아무도 안 쓰기 때문이다.
 *
 * 북마클릿은 해석하지 않는다 — 원문을 그대로 담아 내려받고,
 * 해석은 `--import` 가 기존 추출기로 한다. 로직을 두 벌 두지 않기 위해서다.
 */

import { AUTH_WALL_SOURCE } from '../extract/authwall.ts';

export const CAPTURE_VERSION = 2;

/**
 * 북마클릿에 심긴 카탈로그의 지문.
 *
 * 북마클릿은 등록 상품 목록을 **안에 박아** 배포한다. 그래서 상품을 추가해도
 * 브라우저의 북마크는 옛 목록 그대로다 — 새 상품이 수집에서 빠지는데
 * **오류 없이 조용히** 그렇게 된다(캐나다구스 8건이 그럴 뻔했다).
 *
 * 캡처마다 이 값을 실어 두면, import 할 때 지금 카탈로그와 대조해
 * "북마클릿이 낡았다"고 말해 줄 수 있다. 사람이 기억할 일이 아니다.
 */
export function catalogFingerprint(
  codesByHost: CodesByHost,
  slugsByHost: SlugsByHost = {},
): string {
  const parts: string[] = [];
  for (const host of Object.keys(codesByHost).sort()) {
    parts.push(`${host}:${[...codesByHost[host]!].sort().join(',')}`);
  }
  for (const host of Object.keys(slugsByHost).sort()) {
    parts.push(`${host}~${[...slugsByHost[host]!].sort().join(',')}`);
  }
  return fingerprint(parts.join('|'));
}

/** 짧고 안정적이면 된다 — 보안 용도가 아니라 "달라졌나"만 본다 (FNV-1a) */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** 화면에서 읽은 옵션 하나 (사이즈 버튼 등) */
export type DomOption = {
  /** 버튼에 적힌 값. "XS", "9.5" 등 */
  label: string;
  /** 고를 수 있는 상태인가. false 면 품절/미편성이다. */
  available: boolean;
  /** 지금 선택돼 있는가 */
  selected: boolean;
};

export type DomState = {
  /** 지금 선택된 색상 */
  selectedColour: string | null;
  /** 선택된 색상의 사이즈별 구매 가능 여부 */
  sizes: DomOption[];
  /**
   * 색상을 눌러 가며 읽은 결과.
   *
   * 랄프로렌은 색상이 6개 이상이면 JSON-LD 에서 사이즈를 빼 버린다.
   * 그때는 화면에서 색상을 하나씩 골라 보는 수밖에 없다.
   */
  byColour?: Array<{ colour: string | null; sizes: DomOption[] }>;
  /**
   * 화면이 보여 준 **정가**(취소선 가격, CAD cent). 사이트가 직접 세일이라고 말한 근거다.
   * 상품명 근처 가격 블록에서만 읽는다. 없으면 null — 세일을 지어내지 않는다 (2026-11-16).
   */
  listPriceCents?: number | null;
};

/**
 * 사이즈 후보 요소의 원본 속성.
 *
 * 품절 판정이 틀렸을 때 왜 틀렸는지 알려면 마크업이 필요하다.
 * 차단된 사이트는 개발자가 페이지를 직접 볼 수 없으므로 이걸로 대신한다.
 */
export type SizeProbe = {
  label: string;
  tag: string;
  cls: string;
  aria: string | null;
  dis: boolean;
  pTag: string | null;
  pCls: string | null;
  html: string;
};

/** 목록 수집에서 상품 1건 */
/** 제목과 본문 한 짝. 해석하지 않은 원문이다. */
export type DocSection = { h: string; t: string };

export type BatchItem = {
  url: string;
  title: string;
  jsonld: string[];
  dom?: DomState;
  /** 화면에서 걷어 온 제목·본문 짝. 고시 항목을 여기서 캔다. */
  sections?: DocSection[];
  /** 색상별 상품 이미지 주소. 아직 등록되지 않은 상품에만 실린다. */
  gallery?: GalleryShot[];
  /** 이 상품의 다른 색상 페이지 주소. 색상이 곧 주소인 브랜드에서만 찬다. */
  colourUrls?: ColourLink[];
  /** 색상 전용 페이지에서 받아 온 JSON-LD. 대표 페이지에 사이즈가 없을 때만 찬다. */
  colourJsonld?: ColourJsonld[];
  /** 화면에서 사이즈를 하나도 못 읽었을 때, 사이즈 영역 마크업 일부. 셀렉터를 고칠 재료다. */
  sizeProbe?: string[];
  /** 상위 프로젝트 카탈로그의 상품 slug. 아직 등록 전이면 없다. */
  slug?: string;
  /** 렌더에 실패한 경우 사유 */
  error?: string;
};

/** 북마클릿이 내려받는 파일의 모양 */
export type StockCapture = {
  v: number;
  /** 무엇이 만든 캡처인가. 확장만 'extension' 을 싣는다. */
  source?: string;
  /** 확장 캡처: 이 컴퓨터가 맡지 않는 브랜드 키. */
  brandsOff?: string[];
  /** 확장이 열기로 되어 있던 페이지 목록의 지문. 북마클릿 캡처에는 없다. */
  targetsFp?: string;
  /**
   * 이 캡처를 만든 북마클릿에 심겨 있던 카탈로그의 지문.
   * 지금 카탈로그와 다르면 북마클릿이 낡은 것이다 — 새로 등록한 상품이
   * 수집에서 조용히 빠진다. 목록수집에만 있다(단건 수집은 카탈로그를 안 쓴다).
   */
  catalogFp?: string;
  /**
   * 이 캡처를 만든 **코드**의 지문 — 확장·목록수집·단건 각각. 상품 목록이 그대로여도
   * 추출 규칙은 바뀐다. 실측(2026-10): 고친 코드가 확장에 안 들어간 채 사흘을 돌았는데
   * 아무 표시가 없었다. 지금 코드와 다르면 가져오기가 "다시 설치하라"고 말한다.
   */
  codeFp?: string;
  url: string;
  title: string;
  capturedAt: string;
  /** <script type="application/ld+json"> 원문들 */
  jsonld: string[];
  /**
   * 화면에서 직접 읽은 상태.
   *
   * JSON-LD 를 못 믿는 사이트가 있다 — 랄프로렌은 사이즈를 일부만 싣고
   * 재고를 전부 InStock 으로 표기한다. 그때는 사람이 보고 있는 화면이 정답이다.
   */
  dom?: DomState;
  /** 사이즈 버튼 마크업 원본. 품절 판정을 고칠 때 쓴다. */
  probe?: SizeProbe[];
  /** 목록 수집분. 있으면 이 파일 하나에 상품 여러 건이 들어 있다. */
  batch?: BatchItem[];
  /** 색상 전용 페이지에서 받아 온 JSON-LD. 대표 페이지에 사이즈가 없을 때만 찬다. */
  colourJsonld?: ColourJsonld[];
  /** 화면에서 걷어 온 제목·본문 짝. 고시 항목(소재·취급주의·원산지)을 여기서 캔다. */
  sections?: DocSection[];
  /**
   * 색상별 상품 이미지 **주소**. 아직 등록되지 않은 상품을 받아 올 때만 실린다.
   *
   * 이미지는 한 번만 받으면 되는 값이다 — 재고처럼 6시간마다 바뀌지 않는다.
   * 그래서 `신규상품.txt` 에 적힌 주소에서만 걷고, 상품이 카탈로그에 들어오면
   * 다음 `npm run extension` 에서 저절로 빠진다.
   *
   * **주소만 싣는다.** 이미지 자체를 담으면 캡처 파일이 상품 하나에 수 MB 가 되고,
   * 어차피 이미지 CDN 은 봇 방어 뒤에 있지 않아 서버가 직접 받을 수 있다
   * (실측 2026-09-01: images.canadagoose.com 은 일반 요청에 200 을 준다).
   */
  gallery?: GalleryShot[];
  colourUrls?: ColourLink[];
};

/** 색상 하나에서 본 상품 이미지들. 대표 컷이 맨 앞이다. */
export type GalleryShot = { colour: string | null; images: string[] };

/** 이 상품의 다른 색상 페이지. 색상이 주소인 브랜드(캐나다구스·TUMI)에서만 찬다. */
export type ColourLink = { label: string | null; url: string };

/**
 * 색상 전용 페이지에서 받아 온 JSON-LD 원문.
 *
 * 랄프로렌은 색상이 많아지면 대표 페이지 JSON-LD 에서 **사이즈를 통째로 뺀다**
 * (실측 2026-09-04: 625239·638616·648895 세 상품 33색이 전부 사이즈 없이
 * `InStock` 으로만 왔다). 대신 색상마다 전용 주소를 알려 준다 —
 * 그 페이지는 한 색상만 담으므로 사이즈가 들어 있다.
 *
 * **해석하지 않고 원문 그대로 싣는다.** 규칙이 틀린 걸 나중에 알게 돼도
 * 북마클릿을 다시 설치하지 않고 서버 쪽에서 고칠 수 있어야 한다.
 */
export type ColourJsonld = { colour: string; url: string; jsonld: string[] };

export const CAPTURE_FILE_PREFIX = 'ricky-stock-';

/**
 * 수집 파일을 모으는 폴더 — 다운로드 폴더 아래 (`C:\Users\<사용자>\Downloads\재고수집`).
 * 확장은 처음부터 여기에 저장한다. 크롬이 이름·위치를 무시하고 다운로드 폴더 바로 아래에
 * `다운로드 (5).json` 처럼 떨어뜨려도 감시가 내용으로 알아보고 이리로 옮긴다 (stock/adopt.ts).
 */
export const CAPTURE_SUBDIR = '재고수집';

// ---------------------------------------------------------------------------
// 브라우저에서 도는 조각들
// ---------------------------------------------------------------------------

/**
 * 문서 하나에서 JSON-LD 와 화면 상태를 읽는 함수.
 *
 * 사이트마다 마크업이 달라 하나의 셀렉터로는 안 된다. 그래서 "사이즈처럼 생긴 것"을
 * 넓게 훑는다 — 라벨이 사이즈 토큰(XS~XXXL, 숫자, 9.5)인 클릭 가능 요소.
 * 구매 불가 판정은 disabled / aria-disabled / 클래스명 / 취소선 중 하나라도 걸리면 불가로 본다.
 * 애매하면 "가능"이 아니라 "불가"로 기울여야 안전하다 — 없는 재고를 팔면 안 되기 때문이다.
 */
/**
 * 화면 읽기 코드를 다른 실행 경로에 내준다.
 *
 * 크롬 확장이 **같은 코드**를 쓰기 위해서다. 북마클릿과 확장이 추출 규칙을 각자
 * 들고 있으면 두 경로의 결과가 조용히 갈리고, 사고가 났을 때 한쪽만 고치게 된다.
 * 이 프로젝트에서 잡은 사고(없는 세일 43%, 미편성을 품절로 그리기, 색상 클릭이
 * 다른 상품으로 이동)는 전부 추출 규칙에 있었다 — 한 벌로 둔다.
 */
/**
 * 고시 항목(소재·취급주의·원산지)이 들어 있는 화면 구획을 걷어 온다.
 *
 * 확장은 6시간마다 이 페이지들을 이미 연다. 같은 방문에서 함께 읽으면
 * **추가 요청이 0** 이다 — 고시 항목 때문에 남의 사이트를 또 두드릴 이유가 없다.
 *
 * 여기서 해석하지 않는다. 제목과 본문을 짝지어 원문 그대로 담고, 무엇이 소재이고
 * 무엇이 취급주의인지는 서버가 정한다 — 브랜드마다 표기가 다른데 규칙을 브라우저와
 * 서버 두 곳에 두면 조용히 갈린다(북마클릿이 해석하지 않는 것과 같은 이유).
 */
const READ_SECTIONS = `
function readSections(doc){
  function txt(e){return (e.textContent||'').replace(/\\s+/g,' ').trim()}
  var out=[],seen={};
  function push(h,t,max){
    h=(h||'').slice(0,80); t=(t||'').slice(0,max||900);
    if(!h||!t||t.length<3)return;
    var k=h+'|'+t.slice(0,40);
    if(seen[k])return; seen[k]=1;
    if(out.length<60)out.push({h:h,t:t});
  }
  /*
   * 메뉴·머리말·바닥글·후기·추천 목록은 상품 정보가 아니다.
   * 실측(랄프로렌 2026-10): 지역 선택 메뉴(Africa·Asia·Europe…)와 카테고리 메뉴가
   * 상한 40칸을 **먼저 다 채워서**, 정작 상품 상세는 한 줄도 못 담았다.
   */
  var CHROME='header,nav,footer,[role=navigation],[role=banner],[role=contentinfo],[class*=review],[id*=review],[class*=Review],[data-testid*=review],[class*=recommend],[class*=Recommend],[class*=cookie],[id*=cookie],[id*=onetrust]';
  function siteChrome(e){
    for(var p=e,d=0;p&&p!==doc.body&&d<25;p=p.parentElement,d++){
      try{ if(p.matches&&p.matches(CHROME))return true; }catch(err){}
    }
    return false;
  }

  /*
   * 혼용률·관리 문장을 **직접** 찾는다. 제목 구조를 몰라도 된다.
   * 사이트마다 상세를 담는 틀이 달라서(탭·서랍·아코디언) 제목으로 찾으면 빠진다 —
   * 실측: 랄프로렌은 "100% cotton. Machine washable. Imported." 가 제목 없는 문단이다.
   * 맨 앞에서 담는다. 상한에 밀리지 않게.
   */
  var PCT=/\\d{1,3}\\s?%\\s*[A-Za-z]|[가-힣]+\\s?\\d{1,3}\\s?%/;
  var CARE=/(machine wash|hand wash|dry clean|do not (bleach|iron|tumble|wash)|tumble dry|lay flat|line dry|wipe clean|spot clean|세탁|드라이클리닝)/i;
  function hit(t){ return PCT.test(t)||CARE.test(t); }
  /*
   * **가장 안쪽** 문장을 집는다. 바깥 상자를 집으면 상품명·핏 설명이 소재 앞에 붙는다 —
   * 실측(크롬에서 돌려 봄): "Cable-Knit Cotton Cardigan Regular Fit. … 100% cotton." 이 소재가 됐다.
   * 다만 한 부모 아래 여러 줄로 나뉘어 있으면(룰루레몬: 부위마다 span) 부모를 집는다 —
   * 줄 하나만 집으면 나머지 부위의 혼용률이 빠진다.
   */
  var cands=doc.querySelectorAll('li,p,dd,span,div,td');
  var leaves=[];
  for(var a=0;a<cands.length&&leaves.length<40;a++){
    var e=cands[a];
    var tt=txt(e);
    if(tt.length<6||tt.length>500||!hit(tt))continue;
    var inner=false;
    for(var c=0;e.children&&c<e.children.length;c++){ if(hit(txt(e.children[c]))){ inner=true; break; } }
    if(inner)continue;
    if(siteChrome(e))continue;
    leaves.push(e);
  }
  var byParent=[],sniffed=0;
  for(var b=0;b<leaves.length;b++){
    var par=leaves[b].parentElement,g=null;
    for(var q=0;q<byParent.length;q++)if(byParent[q].p===par){ g=byParent[q]; break; }
    if(g)g.n++; else byParent.push({p:par,n:1,first:leaves[b]});
  }
  for(var r=0;r<byParent.length&&sniffed<8;r++){
    var grp=byParent[r];
    var pick=grp.n>=2&&grp.p&&txt(grp.p).length<=900?grp.p:grp.first;
    var before=out.length;
    push('(혼용률·관리)',txt(pick));
    if(out.length>before)sniffed++;
  }

  /*
   * 상품 상세 문구 — HIGHLIGHTS · DETAILS · Features 구획. 화면의 "제품 상세" 에 쓴다.
   *
   * 아래 제목+본문 수집과 다른 점이 둘이다.
   *  1. **줄을 살린다.** 목록 항목이 한 줄로 붙으면 다시 나눌 수 없다 — 실측(랄프로렌):
   *     "…modern silhouette.Size medium has…" 처럼 마침표 뒤 공백까지 사라졌다.
   *  2. **제목 태그를 가리지 않는다.** 캐나다구스 새 사이트는 HIGHLIGHTS · DETAILS 를
   *     h 태그가 아닌 일반 요소로 쓴다 — 그래서 지금까지 한 번도 안 잡혔다.
   * 제목 낱말이 정확히 일치하는 요소만 본다. 탭 줄([role=tab])은 형제가 다른 탭이라 건너뛴다.
   */
  function lines(e){
    var acc=[],cur='';
    var BLOCK=/^(P|DIV|LI|UL|OL|H[1-6]|BR|DD|DT|TR|SECTION|ARTICLE)$/;
    function flush(){ var s=cur.replace(/\\s+/g,' ').trim(); if(s)acc.push(s); cur=''; }
    (function walk(n){
      for(var c=n.firstChild;c;c=c.nextSibling){
        if(c.nodeType===3){ cur+=c.nodeValue; continue; }
        if(c.nodeType!==1)continue;
        var tg=String(c.tagName).toUpperCase();
        if(tg==='SCRIPT'||tg==='STYLE'||tg==='SVG'||tg==='BUTTON')continue;
        var blk=BLOCK.test(tg);
        if(blk)flush();
        if(tg!=='BR')walk(c);
        if(blk)flush();
      }
    })(e);
    flush();
    return acc;
  }
  var DLABEL=/^(highlights|details|product details|features|product features|overview)$/i;
  var dcands=doc.querySelectorAll('h1,h2,h3,h4,h5,h6,p,span,div,strong,dt,summary,button[aria-expanded]');
  for(var di=0,dn=0;di<dcands.length&&dn<6;di++){
    var de=dcands[di],dl=txt(de);
    if(!DLABEL.test(dl))continue;
    if(de.getAttribute('role')==='tab'||(de.closest&&de.closest('[role=tablist]')))continue;
    if(siteChrome(de))continue;
    // 제목이 껍데기에 싸여 있으면(껍데기 글자 = 제목) 껍데기의 형제를 본문으로 본다
    var anchor=de;
    while(!anchor.nextElementSibling&&anchor.parentElement&&txt(anchor.parentElement)===dl)anchor=anchor.parentElement;
    var dbody=[],dsib=anchor.nextElementSibling;
    for(var ds2=0;ds2<4&&dsib;ds2++){
      if(DLABEL.test(txt(dsib)))break;
      dbody=dbody.concat(lines(dsib));
      dsib=dsib.nextElementSibling;
    }
    dbody=dbody.filter(function(l){ return !DLABEL.test(l); });
    if(!dbody.length)continue;
    var before3=out.length;
    push('(상세) '+dl,dbody.join('\\n'),2400);
    if(out.length>before3)dn++;
  }

  /*
   * 원산지 한 줄. 캐나다구스 새 사이트(2026-11-10)는 DETAILS 탭 끝에 단풍잎과 함께
   * "MADE IN CANADA" 만 따로 적는다 — 제목도 혼용률도 없어서 위 두 길로는 안 잡혔다.
   * **짧은 단독 줄만** 담는다. 메뉴의 "Made in Canada" 컬렉션 링크는 siteChrome 이 거르고,
   * 나라 이름인지는 서버(disclose.ts COUNTRY)가 다시 본다.
   */
  var MADE=/^(made|manufactured|crafted) in [A-Za-z][A-Za-z .'-]{1,28}$/i;
  var mades=doc.querySelectorAll('li,p,span,div,dd,strong');
  for(var mi=0,mn=0;mi<mades.length&&mn<2;mi++){
    var me=mades[mi],mt=txt(me);
    if(!MADE.test(mt))continue;
    if(me.tagName==='A'||(me.closest&&me.closest('a')))continue;
    if(siteChrome(me))continue;
    var before2=out.length;
    push('(원산지)',mt);
    if(out.length>before2)mn++;
  }

  // 정의 목록: <dt>소재</dt><dd>…</dd>
  var dts=doc.querySelectorAll('dt');
  for(var i=0;i<dts.length;i++){
    if(siteChrome(dts[i]))continue;
    var dd=dts[i].nextElementSibling;
    if(dd&&dd.tagName==='DD')push(txt(dts[i]),txt(dd));
  }

  // 접이식: <details><summary>취급 방법</summary>…</details>
  var ds=doc.querySelectorAll('details');
  for(var j=0;j<ds.length;j++){
    if(siteChrome(ds[j]))continue;
    var sm=ds[j].querySelector('summary');
    if(!sm)continue;
    var body=txt(ds[j]).slice(txt(sm).length);
    push(txt(sm),body);
  }

  /*
   * 제목 + 바로 뒤 본문. 아코디언을 details 로 안 만든 사이트가 많다.
   * 제목 자신의 텍스트는 빼야 한다 — 안 그러면 제목이 본문 앞에 붙어 들어온다.
   */
  var HEAD_SEL='h2,h3,h4,h5,summary,button[aria-expanded]';
  var hs=doc.querySelectorAll(HEAD_SEL);
  for(var k=0;k<hs.length;k++){
    var head=txt(hs[k]);
    if(!head||head.length>80)continue;
    if(siteChrome(hs[k]))continue;
    var sib=hs[k].nextElementSibling,body='';
    for(var n=0;n<3&&sib;n++){
      /*
       * 다음 제목을 만나면 멈춘다. 아코디언은 제목들이 서로 형제라, 안 멈추면
       * **옆 항목 제목들이 본문으로 들어온다** — 실측(캐나다구스): "Materials & Care" 의
       * 본문이 "Size & Fit Shipping & Returns Product Warranty" 로 저장됐다.
       * 그게 그대로 상품 소재가 될 뻔했다.
       */
      if(sib.matches&&sib.matches(HEAD_SEL))break;
      if(sib.querySelector&&sib.querySelector(HEAD_SEL))break;
      body+=' '+txt(sib); sib=sib.nextElementSibling;
    }
    body=body.trim();
    if(!body){
      var par=hs[k].parentElement;
      // 제목이 여럿 든 상자는 본문이 아니다 — 위와 같은 이유다.
      if(par&&par.querySelectorAll(HEAD_SEL).length<=1){
        var whole=txt(par); body=whole.slice(head.length).trim();
      }
    }
    push(head,body);
  }
  return out;
}
`;

/**
 * 화면에 보이는 **상품 이미지 주소**를 걷어 온다.
 *
 * 갤러리 컨테이너를 셀렉터로 찍지 않는다 — 사이트마다 다르고 배포마다 바뀐다.
 * 대신 세 겹으로 고른다. 앞 겹이 빈손이면 다음 겹으로 내려간다.
 *
 *   1. 크기   상품 컷은 페이지에서 가장 큰 이미지다. 가장 큰 컷을 품은 가장 가까운
 *             조상 중 큰 이미지를 둘 이상 가진 것을 갤러리로 본다. 추천 상품 캐러셀은
 *             훨씬 위쪽에 있어 걸리지 않는다(실측: 아크테릭스 PDP 20장 중 12장이 추천).
 *   2. 주소   **배경 탭에는 크기가 없다.** 확장은 탭을 active:false 로 열고, 그러면
 *             배치가 그려지지 않아 rect 가 0 이고 지연 로딩 이미지는 naturalWidth 도
 *             0 이다 — 실측: 캐나다구스 5건이 전부 0장으로 왔다. 그때는 주소만 본다.
 *             상품 컷은 같은 CDN 경로에 몰려 있으므로 가장 큰 무리를 갤러리로 본다.
 *   3. 대표   그것도 없으면 og:image 한 장. 없는 것보다 낫다.
 *
 * srcset 이 있으면 가장 큰 후보를 고른다. 카드용으로 다시 줄일 것이라 원본이 클수록 좋다.
 */
const READ_GALLERY = `
function readGallery(doc,win){
  function abs(u){ try{ return new URL(u, win.location.href).href }catch(e){ return null } }
  function best(e){
    var ss=e.getAttribute('srcset')||e.getAttribute('data-srcset')||'';
    var top=null,topW=-1;
    /*
     * 쉼표로 자르면 안 된다 — 주소 안에도 쉼표가 있다. 실측(2026-11-15 룰루레몬):
     * \`…?wid=1600&op_usm=0.8,1,10,0&fmt=webp …\` 가 쉼표에서 끊겨 \`0&op_sharpen=0&…\` 이
     * 주소로 저장됐고, 등록 요청 30여 건이 "이미지를 하나도 받지 못했다" 로 실패했다.
     * 브라우저처럼 읽는다: 주소는 공백 없는 덩어리, 그 뒤 설명자(\`320w\`)는 쉼표까지.
     */
    var re=/\\s*([^\\s]+)(?:\\s+([^,]*))?(?:,|$)/g, mm;
    while((mm=re.exec(ss))&&mm[0]){
      var u=mm[1].replace(/,+$/,''); if(!u)continue;
      var m=/(\\d+)w/.exec(mm[2]||'');
      var w=m?parseInt(m[1],10):0;
      if(w>topW){ topW=w; top=u; }
    }
    return abs(top||e.currentSrc||e.src||e.getAttribute('data-src')||'');
  }
  /*
   * 상품 컷이 아닌 것들. 크기로 거르지 못하는 2단계에서 특히 필요하다 —
   * 로고·결제배지가 섞이면 상품 폴더에 엉뚱한 파일이 들어간다.
   */
  /*
   * 마지막 항목 \`w_0\` 는 폭 0 짜리 자리표시다 — 실측(캐나다구스): 아코디언을 펼친 뒤
   * 갤러리가 다시 그려지면서 7장이 \`.../image/upload/w_0\` 한 장으로 바뀌었다.
   * 폭 0 이미지는 어떤 경우에도 상품 컷이 아니다.
   */
  var JUNK=/(sprite|logo|icon|favicon|placeholder|image-not-found|no-?image|coming-?soon|swatch|flag|badge|payment|visa|mastercard|paypal|klarna|afterpay|social|pixel|spacer|blank|flyout|[/_]w_0(?:[/,]|$))/i;
  function ok(u){ return !!u && u.indexOf('data:')!==0 && !JUNK.test(u) }
  /*
   * 상단 메뉴 안의 사진은 상품 컷이 아니다. 실측(2026-11-15 폴로): 메가 메뉴 광고 컷 12~21장이
   * 숨겨진 채로 원본 크기(naturalWidth)를 갖고 있어서 200px 거름을 통과했고,
   * 늦게 불러오는 갤러리보다 먼저 잡혀 상품 폴더를 채웠다.
   */
  function inChrome(e){ return !!(e.closest&&e.closest('header,nav,[role=navigation],[class*=flyout],[class*=Flyout]')) }

  var all=doc.images||[], pick=[];

  var big=[];
  for(var i=0;i<all.length;i++){
    var e=all[i];
    if(inChrome(e))continue;
    var r=e.getBoundingClientRect?e.getBoundingClientRect():{width:0,height:0};
    var w=Math.max(r.width||0,e.naturalWidth||0), h=Math.max(r.height||0,e.naturalHeight||0);
    if(w<200||h<200)continue;
    var src=best(e);
    if(!ok(src))continue;
    big.push({el:e,src:src,area:w*h});
  }

  if(big.length){
    /*
     * doc.images 가 이미 문서 순서다. 갤러리 순서는 화면에 놓인 순서이므로
     * big 은 그대로 두고, 조상 찾기에만 넓이순 사본을 쓴다 —
     * 크기순으로 담으면 대표 컷이 뒤로 밀린다.
     */
    var byArea=big.slice(0).sort(function(a,b){return b.area-a.area});
    var node=byArea[0].el.parentElement, root=null;
    for(var d=0;d<6&&node;d++){
      var inside=0;
      for(var j=0;j<big.length;j++)if(node.contains(big[j].el))inside++;
      if(inside>=2){ root=node; break; }
      node=node.parentElement;
    }
    for(var k=0;k<big.length;k++)if(!root||root.contains(big[k].el))pick.push(big[k].src);
    if(!pick.length)pick=[byArea[0].src];
  }

  if(!pick.length){
    var cands=[];
    for(var a=0;a<all.length;a++){ if(inChrome(all[a]))continue; var s1=best(all[a]); if(ok(s1))cands.push(s1) }
    var srcs=doc.querySelectorAll?doc.querySelectorAll('source[srcset]'):[];
    for(var b=0;b<srcs.length;b++){ var s2=best(srcs[b]); if(ok(s2))cands.push(s2) }
    function keyOf(u){ try{ var p=new URL(u); return p.host+p.pathname.split('/').slice(0,2).join('/') }catch(e){ return '' } }
    var count={};
    for(var c=0;c<cands.length;c++){ var kk=keyOf(cands[c]); count[kk]=(count[kk]||0)+1 }
    var topKey=null,topN=0;
    for(var kx in count)if(count[kx]>topN){ topN=count[kx]; topKey=kx }
    for(var c2=0;c2<cands.length;c2++)if(topN<2||keyOf(cands[c2])===topKey)pick.push(cands[c2]);
  }

  if(!pick.length&&doc.querySelectorAll){
    var metas=doc.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"]');
    for(var m2=0;m2<metas.length;m2++){
      var mu=abs(metas[m2].getAttribute('content')||'');
      if(ok(mu))pick.push(mu);
    }
  }

  var out=[],seen={};
  for(var n=0;n<pick.length&&out.length<24;n++){
    var u=pick[n], key=u.split('?')[0];
    if(seen[key])continue; seen[key]=1;
    out.push(u);
  }
  return out;
}
`;

/**
 * 이 상품의 **다른 색상 주소**를 걷어 온다.
 *
 * 브랜드에 따라 색상은 화면 안의 선택지가 아니라 **각자 다른 주소**다.
 *   캐나다구스  같은 페이지에 `?Color=9061` 만 다르다 (official-urls.json 의 byColor 가 그 모양이다)
 *   TUMI        색상마다 상품코드가 달라 주소가 통째로 다르다
 * 그래서 주소 하나를 주면 색상 하나만 온다 — 실측: 캐나다구스 3상품·TUMI 3상품이
 * 전부 색상 1개로 들어왔다. 스와치를 눌러 도는 것은 답이 아니다. 누르면 페이지가
 * 옮겨 가고, `readColours` 는 경로가 바뀌면 멈추도록 되어 있다(다른 상품을 읽지 않으려고).
 *
 * 그러니 **주소를 적어 온다.** 사람이 색상 주소를 손으로 찾아 적는 일이 없어진다.
 */
const READ_COLOUR_LINKS = `
function readColourLinks(doc,win){
  var out=[],seen={},here=win.location.href.split('#')[0];
  var as=doc.querySelectorAll('a[href]');
  for(var i=0;i<as.length&&out.length<24;i++){
    var a=as[i],href=(a.href||'').split('#')[0];
    if(!href||href.indexOf(win.location.origin)!==0)continue;
    if(href===here)continue;
    // 로그인·결제 영역은 색상이 아니다. 담아 두면 다음 회차에 거기를 연다.
    if(typeof isAuthUrl==='function'&&isAuthUrl(href))continue;

    /*
     * 색상 링크의 표지는 두 가지다. 하나만 보면 브랜드 하나만 걸린다.
     *   ?Color=       주소 자체가 색상을 말한다 (캐나다구스)
     *   swatch 표지    data-id/data-testid/class 가 색상 스와치라고 말한다 (TUMI·그 밖)
     */
    var lbl=String(a.getAttribute('aria-label')||a.getAttribute('title')||(a.textContent||'')).trim();
    lbl=lbl.replace(/^(colou?r:?\\s*)/i,'').replace(/\\s+/g,' ').trim();

    var marker=String(a.getAttribute('data-id')||'')+' '+String(a.getAttribute('data-testid')||'')+' '+String(a.className||'');
    var isSwatch=/colou?r/i.test(marker)&&/swatch|option|variant/i.test(marker);
    if(!/[?&]colou?r=/i.test(href)&&!isSwatch)continue;

    /*
     * 사이즈 링크를 색상으로 세지 않는다. 캐나다구스 사이즈 스와치도 색상을 달고 다닌다 —
     * \`?Color=9394&Size=XS\` 라서 Color= 만 보면 전부 걸린다(실측: 48건 중 절반이 사이즈였다).
     * 같은 색상에 사이즈만 다른 주소는 새 색상이 아니다.
     */
    if(/[?&]size=/i.test(href))continue;
    if(/^(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-4]XL|[2-4]XS|([5-9]|1[0-5])(\\.5)?)$/i.test(lbl))continue;

    if(seen[href])continue; seen[href]=1;
    out.push({label:lbl?lbl.slice(0,40):null,url:href});
  }
  return out;
}
`;

/**
 * 접힌 아코디언을 펼친다. **펼치기 전에는 본문이 DOM 에 없다.**
 *
 * 실측(캐나다구스): 소재·취급주의가 "Product Details / Materials & Care / Size & Fit"
 * 아코디언 안에 있는데, 접힌 상태에서는 제목만 있고 내용이 없다. 그래서 고시 항목이
 * 8상품에서 통째로 비었다 — 페이지에는 분명히 적혀 있는데도.
 *
 * 아무거나 누르지 않는다. `aria-expanded="false"` 인 열기 버튼만 누르고,
 * 장바구니·검색·메뉴처럼 화면을 옮기는 것은 이름으로 걸러 낸다.
 */
const READ_EXPAND = `
function expandSections(doc){
  var SKIP=/cart|bag|search|menu|login|sign|account|filter|sort|language|country|region|chat|cookie|consent|newsletter/i;
  var btns=doc.querySelectorAll('[aria-expanded="false"]');
  var n=0;
  for(var i=0;i<btns.length&&n<12;i++){
    var b=btns[i];
    var lbl=(b.getAttribute('aria-label')||'')+' '+(b.getAttribute('title')||'')+' '+(b.textContent||'');
    if(SKIP.test(lbl))continue;
    try{ b.click(); n++; }catch(e){}
  }
  // 펼친 게 없으면 기다릴 이유도 없다.
  return new Promise(function(res){ setTimeout(res, n?900:0) });
}
`;

export const collectorSource = () =>
  `${READ_DOC}\n${READ_COLOURS}\n${READ_SECTIONS}\n${READ_GALLERY}\n${READ_COLOUR_LINKS}\n${READ_EXPAND}\n${READ_LD_COLOURS}\n${READ_LD_FRAME}`;

const READ_DOC = `
function readDoc(doc,win){
  /*
   * 사이즈처럼 생긴 라벨.
   * 숫자는 신발 치수 범위(5~15)로 좁힌다 — 넓게 잡으면 수량 선택의 "1" 을
   * 사이즈로 오인한다(실측: 랄프로렌에서 "1" 이 매번 첫 사이즈로 잡혔다).
   * 룰루레몬처럼 "M/L", "XXS/XS" 로 묶어 파는 경우도 사이즈다.
   */
  var SZ=/^(XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-4]XL|(XXS|XS|S|M|L|XL|XXL)\\/(XS|S|M|L|XL|XXL)|([5-9]|1[0-5])(\\.5)?)$/i;
  /*
   * 같은 사이즈를 사이트마다 다르게 쓴다 — 캐나다구스는 2XL·3XL, JSON-LD 는 XXL·XXXL.
   * 표기를 안 맞추면 화면에서 읽은 값이 JSON-LD 와 다른 줄로 들어가고,
   * **화면이 재고 있다고 한 사이즈가 품절로 남는다**(실측: Garson Vest S).
   */
  function normSize(x){
    var m=/^([2-4])XL$/i.exec(x);
    return m?new Array(Number(m[1])+1).join('X')+'L':x;
  }
  function txt(e){return (e.textContent||'').replace(/\\s+/g,' ').trim()}
  function flagged(e){
    if(!e||!e.getAttribute)return false;
    if(e.disabled===true)return true;
    if(e.getAttribute('aria-disabled')==='true')return true;
    if(e.getAttribute('data-available')==='false')return true;
    if(e.getAttribute('data-instock')==='false')return true;
    /*
     * 캐나다구스는 이것 하나로만 품절을 말한다 — 실측 2026-09-04:
     *   <a data-id="Size-swatch" aria-label="S" data-orderable="false" role="radio">
     * disabled 도 aria-disabled 도 없고 클래스도 emotion 해시(css-19sd6l6)라 뜻이 없다.
     * 이걸 안 보면 **품절이 전부 재고 있음으로 들어온다** — 캐나다구스 435행·폴로 439행이
     * 품절 0건이었다. 없는 재고를 파는 쪽이라 가장 나쁘다.
     */
    if(e.getAttribute('data-orderable')==='false')return true;
    var c=(e.className||'')+' '+(e.getAttribute('data-state')||'')+' '+(e.getAttribute('data-status')||'');
    if(typeof c!=='string')c=String(c);
    /*
     * 랄프로렌(Salesforce 상점)은 품절 사이즈의 <li> 에 클래스 \`out\` 을 단다 — 운영자가 크롬에서
     * 복사한 실제 마크업(634135 Fawn Grey M, 2026-11-14):
     *   품절  <li class="variations-attribute selectable out tooltip has-tooltip">
     *   재고  <li class="variations-attribute selected selectable">
     * 품절이어도 selectable 이 남아 있고, "Unavailable" 툴팁은 재고 사이즈에도 숨어 있다.
     * 이걸 못 봐서 폴로 전 사이즈가 '재고 있음'으로 들어왔다. \`out\` 은 낱말 하나로만 본다
     * (layout · checkout 같은 클래스에 걸리지 않게).
     */
    if(/(^|\\s)out(\\s|$)/.test(c))return true;
    return /disabled|unavailable|unselectable|sold-?out|\\boos\\b|out-of-stock|notify-me/i.test(c);
  }
  function unavail(e){
    /*
     * 품절 표시가 버튼 자신에 붙어 있지 않은 경우가 많다.
     * <li class="unavailable"><input disabled><label>M</label></li> 처럼
     * 라벨을 후보로 잡으면 정작 표시는 부모나 형제 input 에 있다.
     * 그래서 자신 · 부모 1단계 · 내부 input · label[for] 이 가리키는 input 을 함께 본다.
     */
    if(flagged(e))return true;
    if(flagged(e.parentElement))return true;
    try{
      var inner=e.querySelector&&e.querySelector('input,button');
      if(flagged(inner))return true;
      var f=e.getAttribute('for');
      if(f&&flagged(doc.getElementById(f)))return true;
    }catch(err){}
    try{
      /*
       * 취소선이 버튼 자신이 아니라 안쪽 span 에 걸린 사이트가 있다.
       * 자신만 보면 품절이 재고 있음으로 읽힌다 — 없는 재고를 만드는 쪽이라 더 나쁘다.
       */
      var nodes=[e].concat([].slice.call(e.querySelectorAll?e.querySelectorAll('*'):[],0,4));
      for(var q=0;q<nodes.length;q++){
        var st=win.getComputedStyle(nodes[q]);
        if(!st)continue;
        if(st.textDecorationLine&&st.textDecorationLine.indexOf('line-through')>=0)return true;
        if(nodes[q]===e&&parseFloat(st.opacity)<0.5)return true;
      }
    }catch(err){}
    return false;
  }
  function selected(e){
    if(e.getAttribute('aria-pressed')==='true')return true;
    if(e.getAttribute('aria-checked')==='true')return true;
    if(e.getAttribute('aria-selected')==='true')return true;
    if(e.checked)return true;
    return /selected|active|is-current/i.test(e.className||'');
  }
  /*
   * 페이지 번호는 사이즈가 아니다.
   *
   * 실측(TUMI 백팩): 목록 페이저의 5·6 이 신발 치수로 읽혀 **가방에 사이즈 5, 6 이
   * 생겼다.** 가장 나쁜 종류다 — 없는 재고를 만든다.
   *   <li class="tt-o-page-list__number"><a aria-label="Go to Page 5" rel="nofollow">5</a>
   * 자신·부모의 표지를 함께 본다. 숫자는 껍데기에, 표지는 감싼 li 에 붙는다.
   */
  function paging(e){
    /*
     * 스스로 사이즈라고 밝힌 버튼은 페이지 번호가 아니다. 실측(랄프로렌 2026-11-10):
     *   <a rel="nofollow" aria-label="Select Size: XS" class="swatchanchor size">XS</a>
     * 아래 nofollow 규칙에 걸려 **랄프로렌 11개 상품의 화면 사이즈가 전부 버려졌다** —
     * 색상이 많은 4개는 사이즈 출처가 이것뿐이라 9월부터 사이즈별 재고가 멈춰 있었다.
     */
    var own=(e.getAttribute&&((e.getAttribute('aria-label')||'')+' '+(e.getAttribute('title')||'')))||'';
    if(/\\bsize\\b|사이즈/i.test(own))return false;
    for(var n=e,d=0;n&&d<3;n=n.parentElement,d++){
      if(!n.getAttribute)continue;
      if(/go to page|page \d+/i.test(n.getAttribute('aria-label')||''))return true;
      if(/pagination|page-list|pager|paging/i.test(String(n.className||'')))return true;
      if((n.getAttribute('rel')||'')==='nofollow')return true;
    }
    return false;
  }
  var seen={},sizes=[],probe=[];
  var cand=doc.querySelectorAll('button,[role=radio],[role=button],label,li,a,option');
  for(var i=0;i<cand.length&&sizes.length<60;i++){
    var e=cand[i],t=txt(e);
    if(!t||t.length>5||!SZ.test(t))continue;
    if(paging(e))continue;
    if(seen[t.toUpperCase()])continue;
    seen[t.toUpperCase()]=1;
    sizes.push({label:normSize(t.toUpperCase()),available:!unavail(e),selected:selected(e)});
    /*
     * 품절 판정이 틀렸을 때 원인을 알 수 있도록 후보 요소의 속성을 그대로 담는다.
     * 사이트 마크업을 직접 볼 수 없는 상태에서 규칙을 고치려면 이 원본이 필요하다.
     */
    if(probe.length<12){
      var pe=e.parentElement;
      probe.push({label:t.toUpperCase(),tag:e.tagName,
        cls:String(e.className||'').slice(0,90),
        aria:e.getAttribute('aria-disabled'),dis:!!e.disabled,
        pTag:pe?pe.tagName:null,pCls:pe?String(pe.className||'').slice(0,90):null,
        html:(e.outerHTML||'').slice(0,220)});
    }
  }
  var col=null;
  var cs=doc.querySelectorAll('[data-testid*=colour],[data-testid*=color],[class*=swatch],[class*=colour],[class*=color]');
  for(var j=0;j<cs.length;j++){
    if(!selected(cs[j]))continue;
    var lbl=cs[j].getAttribute('aria-label')||cs[j].getAttribute('title')||txt(cs[j]);
    if(lbl){col=lbl.replace(/^(colou?r:?\\s*)/i,'').trim();break;}
  }
  /*
   * 스와치가 선택 표시를 안 주는 사이트가 있다. 그러면 색상을 모르고, 색상을 모르면
   * 화면에서 읽은 사이즈를 **어느 줄에 합칠지 몰라 통째로 버린다** — 실측:
   * 캐나다구스에서 화면이 재고 있다고 한 사이즈가 품절로 남았다.
   * 화면은 "Colour: Volcano" 라고 적어 두므로 그 문구를 읽는다.
   */
  if(!col){
    var body=txt(doc.body).slice(0,4000);
    var m=/(?:colou?r|색상)\\s*[::]\\s*([A-Za-z가-힣][A-Za-z가-힣 '\\/-]{1,28})/i.exec(body);
    if(m)col=m[1].trim().replace(/\\s+(size|사이즈).*$/i,'');
  }
  /*
   * 사이즈를 **하나도** 못 읽었으면 사이즈 영역의 마크업 일부를 담는다.
   * 실측(랄프로렌 2026-10): 11개 페이지 전부 0개였는데, 봇 방어 때문에 서버에서
   * 페이지를 볼 수 없어 셀렉터를 고칠 재료가 없었다. 다음 수집 한 번이면 생긴다.
   * 0개일 때만, 세 조각·조각당 600자까지 — 캡처가 커지지 않게.
   */
  var sizeProbe=[];
  if(!sizes.length){
    /*
     * 메뉴·머리말·꼬리말 안은 보지 않는다. 실측(2026-11-10): 랄프로렌에서 세 조각이 전부
     * 내비게이션의 "Petite (Sizes 0P–14P)" 메뉴였다 — 상품 사이즈 영역에 닿지 못했다.
     */
    var pageChrome=function(el){
      for(var a=el;a&&a!==doc.body;a=a.parentElement){
        var tg=a.tagName;
        if(tg==='HEADER'||tg==='NAV'||tg==='FOOTER')return true;
        if(a.getAttribute&&a.getAttribute('role')==='navigation')return true;
        if(/(^|[\\s_-])(nav|menu|flyout|header|footer|breadcrumb)/i.test(String(a.className||'')))return true;
      }
      return false;
    };
    var clean=function(h,max){
      return String(h||'').replace(/<svg[\\s\\S]*?<\\/svg>/gi,'<svg/>').replace(/<script[\\s\\S]*?<\\/script>/gi,'')
        .replace(/\\s+/g,' ').slice(0,max);
    };
    var marks=doc.querySelectorAll('[class*=size],[class*=Size],[id*=size],[data-testid*=size],[aria-label*=ize],[data-attr*=size],[data-attr*=Size]');
    for(var z=0;z<marks.length&&sizeProbe.length<3;z++){
      var mk=marks[z],tx=txt(mk);
      if(!tx||tx.length>400||pageChrome(mk))continue;
      sizeProbe.push(clean(mk.outerHTML,800));
    }
    /*
     * 장바구니 버튼을 감싼 영역 한 조각 — 사이즈 선택은 거의 항상 그 버튼 바로 위에 있다.
     * 사이즈 칸 이름을 모르는 사이트에서도 이 조각에는 사이즈 마크업이 들어온다.
     */
    var bags=doc.querySelectorAll('button,[role=button],input[type=submit]');
    for(var y=0;y<bags.length;y++){
      var bt=bags[y];
      if(!/add to (bag|cart)|장바구니/i.test(txt(bt)||bt.value||'')||pageChrome(bt))continue;
      var box=bt;
      for(var up=0;up<6&&box.parentElement&&box.parentElement!==doc.body;up++){
        box=box.parentElement;
        if((box.textContent||'').length>1500)break;
      }
      sizeProbe.push(clean(box.outerHTML,4000));
      break;
    }
  }
  /*
   * 정가(취소선 가격) — 사이트가 **직접 세일이라고 말한** 근거다 (운영자 요청 2026-11-16).
   * 상품명(h1)에서 위로 올라가 가격이 처음 보이는 블록 안에서만 찾는다 — 메뉴·추천 상품의 가격을
   * 잡지 않게. 취소선(del·s·line-through)이거나 'Regular Price'·'Was' 라벨이 붙은 가격만 정가다.
   * 색상별 최고가로 추론하지 않는다 — 그렇게 했다가 없는 43% 세일을 지어낸 적이 있다(supabase.ts).
   */
  var listPriceCents=null;
  try{
    var h1=doc.querySelector('h1'),pscope=null;
    for(var a1=h1;a1&&a1!==doc.body;a1=a1.parentElement){
      var t1=a1.textContent||'';
      if(t1.length>8000)break;
      if(/\\$\\s?\\d/.test(t1)){pscope=a1;break;}
    }
    if(pscope){
      var PRICE=/^(?:([A-Za-z][A-Za-z ]{0,24}):?\\s*)?(?:CA|C)?\\$\\s?(\\d{1,3}(?:,\\d{3})*(?:\\.\\d{1,2})?)(?:\\s*CAD)?$/i;
      var pwin=doc.defaultView||window;
      var pels=pscope.querySelectorAll('*');
      for(var e1=0;e1<pels.length;e1++){
        var pel=pels[e1];
        var ptx=(pel.textContent||'').replace(/\\s+/g,' ').trim();
        if(!ptx||ptx.length>40)continue;
        var pm=PRICE.exec(ptx);
        if(!pm)continue;
        var struck=false;
        for(var s1=pel,d1=0;s1&&d1<3;s1=s1.parentElement,d1++){
          if(/^(DEL|S|STRIKE)$/.test(s1.tagName)){struck=true;break;}
          try{
            var cs=pwin.getComputedStyle(s1);
            if(/line-through/.test(String(cs.textDecorationLine||cs.textDecoration||''))){struck=true;break;}
          }catch(_){}
        }
        var labelled=/regular|was|original|compare|list price|정가/i.test(pm[1]||'');
        if(!struck&&!labelled)continue;
        var pc=Math.round(parseFloat(pm[2].replace(/,/g,''))*100);
        if(pc>0&&(listPriceCents===null||pc>listPriceCents))listPriceCents=pc;
      }
    }
  }catch(_){}
  var n=doc.querySelectorAll('script[type="application/ld+json"]');
  return {jsonld:[].map.call(n,function(s){return s.textContent}),
          dom:{selectedColour:col,sizes:sizes,listPriceCents:listPriceCents},
          probe:probe,sizeProbe:sizeProbe.length?sizeProbe:undefined};
}`;

/**
 * 색상을 하나씩 눌러 가며 사이즈를 읽는다.
 *
 * 랄프로렌은 색상이 6개 이상이면 JSON-LD 에서 사이즈를 통째로 뺀다(실측).
 * 그러면 화면에 떠 있는 색상 하나만 알 수 있어서, 나머지는 눌러서 확인해야 한다.
 * 색상이 5개 이하인 상품은 JSON-LD 로 충분하므로 순회하지 않는다 — 시간 낭비다.
 *
 * **경로가 바뀌면 즉시 멈춘다.** 코치는 색상 클릭이 다른 상품 URL 로 이동한다(실측:
 * reagan-penny-loafer/CAP31 → reagan-loafer/CCN27-CBD). 그대로 읽으면 다른 상품의
 * 사이즈를 이 색상 것으로 기록하게 된다 — 없는 재고를 만들어 내는 셈이다.
 *
 * 그래서 이 함수는 iframe 안에서만 쓴다. 사용자가 보고 있는 탭에서 클릭하면
 * 페이지가 넘어가 수집이 통째로 날아간다.
 */
const READ_COLOURS = `
function swatchesOf(doc){
  var out=[],seen={};
  var sel='[data-testid*=colour],[data-testid*=color],[class*=swatch],[class*=colour],[class*=color]';
  var all=doc.querySelectorAll(sel);
  for(var i=0;i<all.length;i++){
    var e=all[i];
    if(e.tagName!=='BUTTON'&&e.tagName!=='A'&&e.tagName!=='LABEL'&&e.getAttribute('role')!=='radio')continue;
    var lbl=e.getAttribute('aria-label')||e.getAttribute('title')||(e.textContent||'').trim();
    if(!lbl)continue;
    lbl=lbl.replace(/^(colou?r:?\\s*)/i,'').trim();
    if(!lbl||lbl.length>40||seen[lbl])continue;
    seen[lbl]=1; out.push({el:e,label:lbl});
  }
  return out;
}
function readColours(getDoc,getWin,budget,done,wantImages){
  var d0=getDoc(), w0=getWin();
  if(!d0||!w0){ done([]); return; }
  var basePath=w0.location?w0.location.pathname:'';
  var sw=swatchesOf(d0), labels=[];
  for(var i=0;i<sw.length&&labels.length<budget;i++)labels.push(sw[i].label);
  if(labels.length<2){ done([]); return; }

  var got=[], n=0;
  function step(){
    if(n>=labels.length){ done(got); return; }
    var label=labels[n++];
    var d=getDoc(), w=getWin();
    if(!d||!w){ done(got); return; }
    var list=swatchesOf(d), el=null;
    for(var k=0;k<list.length;k++)if(list[k].label===label){ el=list[k].el; break; }
    if(!el){ step(); return; }
    try{ el.click(); }catch(e){}
    setTimeout(function(){
      var dd=getDoc(), ww=getWin();
      if(!dd||!ww){ done(got); return; }
      if(ww.location&&ww.location.pathname!==basePath){ done(got); return; }
      var r=readDoc(dd,ww);
      if(r.dom.sizes.length){
        var one={colour:r.dom.selectedColour||label,sizes:r.dom.sizes};
        // 이미지는 색상마다 다르다. 순회하는 김에 같은 방문에서 담는다 — 추가 요청이 없다.
        if(wantImages&&typeof readGallery==='function')one.images=readGallery(dd,ww);
        got.push(one);
      }
      step();
    },1400);
  }
  step();
}`;

/**
 * JSON-LD 가 색상만 알려 주고 사이즈를 안 줄 때, 색상별 전용 주소를 뽑는다.
 *
 * 랄프로렌 대표 페이지(실측 625239)의 `hasVariant` 는 이렇게 온다 —
 *   { color: 'Fawn Grey Heather', size: null, url: '.../0045953270.html',
 *     offers: { availability: 'InStock' } }
 * 색상 13개 전부 사이즈가 없고 전부 InStock 이다. 그대로 담으면 **사이즈를
 * 하나도 모르는 상품이 "재고 13/13" 으로 보인다** — 없는 재고를 파는 쪽이라 가장 나쁘다.
 *
 * 사이즈가 하나라도 실려 있으면 빈손으로 돌아온다. 그쪽이 이미 완전한 소스라
 * 색상 페이지를 더 열 이유가 없다 — 같은 배치의 나머지 8상품이 그 경우다.
 */
const READ_LD_COLOURS = `
function ldNodes(list){
  var out=[];
  for(var i=0;i<list.length;i++){
    try{
      var o=JSON.parse(list[i]);
      var ns=(o&&o['@graph'])?o['@graph']:((o&&o.length)?o:[o]);
      for(var j=0;j<ns.length;j++)if(ns[j]&&typeof ns[j]==='object')out.push(ns[j]);
    }catch(e){}
  }
  return out;
}
/*
 * JSON-LD 가 이미 색상×사이즈를 알려 주는가. 알려 주면 색상을 눌러 볼 필요가 없다.
 *
 * color·size 칸뿐 아니라 Shopify 식 이름('… - Nrth Star Wh 9433 / XS')도 사이즈로 센다.
 * 안 세면 캐나다구스(2026-10 Shopify 이전)에서 매번 색상을 눌러 돌았다 — 얻는 것은 없고,
 * 누를 때마다 페이지가 넘어갈 수 있는 동작이다.
 */
function ldHasSizes(list){
  var ns=ldNodes(list);
  var SHOPIFY=/ - .+ \\/ (XXXS|XXS|XS|S|M|L|XL|XXL|XXXL|[2-6]XL|\\d{1,2}-\\d{1,2}|\\d{1,2}(\\.5)?)$/i;
  for(var i=0;i<ns.length;i++){
    var hv=ns[i].hasVariant;
    if(!hv||!hv.length)continue;
    for(var j=0;j<hv.length;j++){
      var v=hv[j];
      if(!v||typeof v!=='object')continue;
      if(v.size&&v.color)return true;
      if(typeof v.name==='string'&&SHOPIFY.test(v.name))return true;
    }
  }
  return false;
}
function ldColourUrls(list,self){
  var ns=ldNodes(list),out=[],seen={},sized=false;
  var me=String(self||(typeof location!=='undefined'?location.href:'')).split('#')[0];
  for(var i=0;i<ns.length;i++){
    var hv=ns[i].hasVariant;
    if(!hv||!hv.length)continue;
    for(var j=0;j<hv.length;j++){
      var v=hv[j];
      if(!v||typeof v!=='object')continue;
      if(v.size){sized=true;continue}
      if(!v.color||!v.url)continue;
      var k=String(v.url).split('#')[0];
      if(k===me||seen[k])continue;
      if(typeof isAuthUrl==='function'&&isAuthUrl(k))continue;
      seen[k]=1;out.push({colour:String(v.color),url:k});
    }
  }
  return sized?[]:out;
}`;

/**
 * 다른 주소를 숨은 iframe 에 띄워 JSON-LD 만 읽는다.
 *
 * **fetch 로는 안 된다.** 처음엔 원문만 받아 `<script type="application/ld+json">`
 * 을 긁었는데, 랄프로렌은 상품 JSON-LD 를 서버가 심어 보내지 않는다 —
 * 실측 2026-09-04: 받아 온 원문에는 `Organization` 과 `WebSite` 두 블록뿐이었고,
 * 같은 주소를 iframe 으로 그리면 7블록이 나온다. 그려야만 있는 값이다.
 *
 * 그래서 그리되 **끝나는 대로 뗀다.** 고정 시간을 기다리지 않고 상품 블록이
 * 나타나는지 0.4초마다 본다 — 색상 14개짜리 상품에서 고정 6초는 84초가 된다.
 */
const READ_LD_FRAME = `
function ldReady(list){
  var ns=ldNodes(list);
  for(var i=0;i<ns.length;i++){
    var t=ns[i]['@type'];
    t=(t&&t.join)?t.join(' '):String(t||'');
    if(t.indexOf('Product')>=0)return true;
  }
  return false;
}
function ldFromFrame(url,cb){
  var f=document.createElement('iframe');
  f.style.cssText='position:fixed;left:-9999px;top:0;width:1280px;height:900px;border:0';
  var done=false,tries=0;
  function fin(v){
    if(done)return; done=true;
    try{f.remove()}catch(e){}
    cb(v);
  }
  function look(){
    if(done)return;
    var got=null;
    // 색상 페이지가 로그인으로 넘어갔으면 거기서 아무것도 읽지 않는다 (CLAUDE.md 8번).
    try{
      var at=f.contentWindow.location.href;
      if(typeof wentElsewhere==='function'&&at&&at!=='about:blank'&&wentElsewhere(url,at)){ fin(null); return; }
    }catch(e){ fin(null); return; }
    try{
      var d=f.contentDocument;
      if(d){
        var n=d.querySelectorAll('script[type="application/ld+json"]');
        got=[].map.call(n,function(x){return x.textContent});
      }
    }catch(e){ fin(null); return; }
    // 상품 블록이 뜨면 그 자리에서 끝낸다. 더 기다릴 이유가 없다.
    if(got&&got.length&&ldReady(got)){ fin(got); return; }
    if(++tries>20){ fin(got&&got.length?got:null); return; }
    setTimeout(look,400);
  }
  f.onload=function(){ setTimeout(look,400) };
  f.onerror=function(){ fin(null) };
  f.src=url;
  document.body.appendChild(f);
  // 8초 넘게 안 나오면 이 색상은 포기한다. 한 색상 때문에 상품 전체가 잘리면 안 된다.
  setTimeout(function(){ fin(null) },8600);
}
/*
 * 색상 전용 페이지를 차례로 읽는다. 목록수집 북마클릿과 확장이 **같은 순회**를 쓴다 —
 * 처음엔 북마클릿에만 넣어서, 실제로 3시간마다 도는 확장은 이 길을 몰랐다
 * (실측 2026-10-06: 고친 뒤에도 세 스웨터가 그대로 사이즈 없이 들어왔다).
 *
 * 시간 상한을 넘으면 **읽은 데까지 담고 끝낸다.** 바깥 시간 초과에 걸리면 상품이
 * 통째로 수집 실패가 된다 — 색상 절반이라도 아는 편이 아무것도 모르는 것보다 낫다.
 */
function readColourPages(jsonld,self,budget,gap,onStep,done){
  var cu=ldColourUrls(jsonld,self).slice(0,24);
  if(!cu.length){ done(undefined); return; }
  var acc=[],ci=0,until=Date.now()+budget;
  (function next(){
    if(ci>=cu.length||Date.now()>until){ done(acc.length?acc:undefined); return; }
    var c=cu[ci++];
    if(onStep)onStep(ci,cu.length);
    ldFromFrame(c.url,function(ld){
      if(ld&&ld.length)acc.push({colour:c.colour,url:c.url,jsonld:ld});
      // 잇달아 때리지 않는다. 사이트 부담도 부담이고, 봇 방어도 이걸 본다.
      setTimeout(next,gap);
    });
  })();
}`;

/**
 * 화면 구석에 한 줄 띄운다.
 *
 * 북마클릿은 눌러도 **아무 표시가 없다.** 파일이 조용히 다운로드 폴더에 떨어질 뿐이라
 * 사장님이 "눌러도 반응이 없다"고 하셨다 — 됐는지 안 됐는지 알 방법이 없었던 것이다.
 * 무엇을 몇 개 걷었는지 그 자리에서 보여 준다.
 */
const TOAST = `
function toast(msg){
  var id='__ricky_toast', el=document.getElementById(id);
  if(!el){
    el=document.createElement('div'); el.id=id;
    el.style.cssText='position:fixed;z-index:2147483647;right:20px;bottom:20px;max-width:360px;'+
      'background:#111;color:#fff;padding:14px 18px;border-radius:10px;'+
      'font:13px/1.5 -apple-system,Segoe UI,Malgun Gothic,sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.3)';
    document.body.appendChild(el);
  }
  el.textContent=msg;
  clearTimeout(el.__t);
  el.__t=setTimeout(function(){ if(el.parentNode)el.parentNode.removeChild(el) },6000);
}
`;

/** 수집 결과를 파일로 내려받는다. */
const DOWNLOAD = `
function download(d){
  var u=URL.createObjectURL(new Blob([JSON.stringify(d)],{type:'application/json'}));
  var a=document.createElement('a');
  a.href=u;a.download='${CAPTURE_FILE_PREFIX}'+Date.now()+'.json';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(function(){URL.revokeObjectURL(u)},1000);
}`;

/**
 * 상품 URL 판별.
 *
 * 사이트마다 규칙이 달라 origin 별로 둔다. 모르는 사이트는 넓은 기본 규칙을 쓰되,
 * 카테고리·정책 페이지가 섞이지 않도록 최소한의 형태는 요구한다.
 */
const IS_PRODUCT = `
function isProduct(u){
  var h=location.hostname;
  if(h.indexOf('coach.com')>=0) return /\\/products\\/.+\\.html$/.test(u);
  if(h.indexOf('ralphlauren')>=0) return /[-\\/]\\d{3,12}\\.html/.test(u);
  if(h.indexOf('lululemon')>=0) return u.indexOf('/p/')>=0;
  if(h.indexOf('arcteryx')>=0) return u.indexOf('/shop/')>=0 && /-\\d{4}(\\?|#|$)/.test(u);
  // 디스크 코드는 두 글자일 수 있다(2052MT·2080MB). 새 Shopify 주소는 /products/…-2052mt
  if(h.indexOf('canadagoose')>=0) return /-\\d{4}[A-Z]{0,2}\\.html/.test(u)||/\\/products\\/[a-z0-9-]+-\\d{4}[a-z]{0,2}$/i.test(u);
  if(h.indexOf('tumi')>=0) return u.indexOf('/p/')>=0 || /-\\d{9,}\\.html/.test(u);
  return /\\/(products?|p)\\//.test(u) || /-\\d{3,12}\\.html/.test(u);
}`;

/**
 * URL 이 이 상품코드의 것인가.
 *
 * 코드가 URL 에 박히는 방식이 브랜드마다 다르다.
 *   코치·랄프로렌  URL 끝에 그대로      /CDZ42.html · /100066198.html
 *   아크테릭스     뒤 4자리만 남는다     X000010932 → …-0932
 */
const CODE_IN_URL = `
function codeInUrl(u,code){
  var U=(u.split('?')[0]||u).toUpperCase(), C=String(code).toUpperCase();
  if(U.indexOf('/'+C+'.HTML')>=0)return true;
  if(/^X[0-9]{6,}$/.test(C)&&U.indexOf('-'+C.slice(-4))>=0)return true;
  /*
   * 캐나다구스는 코드가 경로 조각의 꼬리다 — /macmillan-parka-2080MB.html
   * 2080M 이 2080MB 의 접두사이므로 .HTML 까지 붙여 경계를 맞춘다.
   * 안 그러면 Classic 코드가 Black 페이지에도 걸린다.
   */
  if(/^[0-9]{4}[A-Z]{0,2}$/.test(C)&&U.indexOf('-'+C+'.HTML')>=0)return true;
  // 새 Shopify 주소는 경로 끝이 코드다 — /products/langford-parka-2052m (끝까지 맞춰 2052M 이 2052MB 에 안 걸리게)
  if(/^[0-9]{4}[A-Z]{0,2}$/.test(C)&&U.slice(-C.length-1)==='-'+C)return true;
  return false;
}
function slugInUrl(u,slug){
  /*
   * 앞뒤에 구분자를 붙여 **경계**를 맞춘다.
   * 안 붙이면 'mens-fast-and-free-trail-running-vest' 가
   * 'wo|mens-fast-and-free-trail-running-vest' 안에서 걸려
   * 남성 상품이 여성 URL 에 붙는다 (실측: 룰루레몬은 남녀 이름이 똑같다).
   */
  var N='-'+String(u).toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-';
  return N.indexOf('-'+slug+'-')>=0;
}`;

/**
 * 여러 줄 JS 를 북마클릿용 한 줄로 만든다.
 *
 * `//` 주석 줄을 반드시 먼저 걷어내야 한다. 줄바꿈이 사라지면 주석이
 * 뒤따르는 코드를 통째로 삼켜 버린다(실제로 목록수집이 이걸로 깨졌다).
 * 문자열·정규식 안의 `//` 는 건드리면 안 되므로, 줄 전체가 주석인 것만 지운다.
 */
const minify = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('//'))
    .join('');

// ---------------------------------------------------------------------------

/**
 * 단건 수집 — 상품 상세 페이지에서 그 상품 하나.
 *
 * **확장이 못 여는 페이지의 유일한 길이다.** 확장은 탭을 스스로 열기 때문에
 * 봇 방어에 걸린다(실측: ca.tumi.com 3건이 전부 '읽기 실패'). 사람이 직접 연 탭은
 * 통과하므로, 그 탭에서 이걸 누르면 같은 캡처 파일이 나온다.
 * 그래서 고시 항목(sections)과 이미지(gallery)까지 여기서도 담는다 —
 * `intake --from-captures` 는 어느 쪽이 만든 파일인지 구분하지 않는다.
 */
function singleBody(codeFp: string): string {
  return `
    ${AUTH_WALL_SOURCE}
    ${READ_DOC}
    ${READ_SECTIONS}
    ${READ_GALLERY}
    ${READ_COLOUR_LINKS}
    ${READ_EXPAND}
    ${DOWNLOAD}
    ${TOAST}
    var r=readDoc(document,window);
    if(!r.jsonld.length&&!r.dom.sizes.length){
      alert('이 페이지에서 상품 데이터를 찾지 못했습니다.\\n상품 상세 페이지에서 눌렀는지 확인해 주세요.');
      return;
    }
    toast('읽는 중…');
    /*
     * **이미지와 색상 주소를 먼저 읽는다.** 아코디언을 펼치면 화면이 다시 그려지는데,
     * 그 뒤에 읽으면 갤러리가 자리표시로 바뀌어 있다 — 실측(캐나다구스): 7장이
     * \`.../image/upload/w_0\` 한 장이 됐다. 펼치기가 필요한 것은 고시 항목뿐이다.
     */
    var g=readGallery(document,window);
    var cl=readColourLinks(document,window);
    expandSections(document).then(function(){
      var sec=readSections(document);
      download({v:${CAPTURE_VERSION},codeFp:${JSON.stringify(codeFp)},url:location.href,title:document.title,
        capturedAt:new Date().toISOString(),jsonld:r.jsonld,dom:r.dom,probe:r.probe,
        sections:sec,
        gallery:g.length?[{colour:r.dom.selectedColour||null,images:g}]:undefined,
        colourUrls:cl.length?cl:undefined});
      toast('저장했습니다 — 이미지 '+g.length+'장 · 다른 색상 '+cl.length+'개 · 설명 '+sec.length+'항목');
    });
  `;
}

/**
 * 단건 북마클릿 코드의 지문. 지문 칸을 비운 코드로 계산한다 — 지문이 자기 자신을
 * 담으면 값이 정해지지 않는다. 가져오기가 이 값으로 "낡은 북마클릿"을 알아본다.
 */
export function bookmarkletCodeFp(): string {
  return fingerprint(singleBody(''));
}

export function bookmarkletSource(): string {
  return `javascript:(function(){${minify(singleBody(bookmarkletCodeFp()))}})()`;
}

/**
 * 목록 수집 — 지금 보고 있는 페이지의 상품을 전부.
 *
 * 카테고리·검색결과·위시리스트 어디서든 동작한다. 상품마다 북마크를 누르게 하면
 * 하루 30번을 눌러야 하고, 그러면 결국 아무도 안 쓴다.
 *
 * 상품 URL 은 `<a href>` 뿐 아니라 **페이지 HTML 본문에서도** 훑는다.
 * 요즘 목록 페이지는 앵커 없이 JS 로 그리는 경우가 많다 — 실측에서 코치 카테고리는
 * 앵커 상품 링크가 0건인데 HTML 안에는 상품 URL 32건이 들어 있었다.
 * 다국어 사이트는 같은 상품의 /fr/ 판이 섞이므로 현재 페이지 언어와 다르면 버린다.
 * 언어 접두어가 아예 없는 URL 도 버린다 — 코치는 /en/products/… 와 /products/… 를
 * 둘 다 내보내서, 안 거르면 같은 상품이 두 건으로 잡힌다.
 *
 * 각 상품을 **같은 출처 iframe** 으로 띄워 실제로 렌더링한 뒤 읽는다.
 * fetch 로 HTML 만 받으면 화면 상태(품절 버튼)를 알 수 없기 때문이다.
 * iframe 이 막히면(X-Frame-Options: DENY) fetch 로 물러난다 — JSON-LD 만이라도 건진다.
 */
/**
 * 사이트별 카탈로그 상품코드.
 *
 * 브랜드마다 사정이 다르다 — 코치·아크테릭스는 코드가 다 있고, 룰루레몬은 하나도 없다.
 * 코드가 없는 브랜드에 코드 필터를 걸면 전부 걸러져 0건이 된다.
 * 그래서 "코드 목록이 비어 있다"는 "거르지 말라"는 뜻으로 다룬다.
 */
/**
 * 확장이 **실제로 열 페이지 목록**의 지문.
 *
 * `catalogFingerprint` 로는 부족하다 — 그건 등록 상품이 바뀌었는지만 본다.
 * 실측 사고: 캐나다구스 URL 을 카탈로그에 새로 채워 확장 대상이 15 → 29페이지로
 * 늘었는데, 상품 목록 자체는 그대로라 지문이 변하지 않았다. 크롬에 옛 확장이
 * 얹힌 채로 캐나다구스 8건이 통째로 빠졌고 **아무 경고도 뜨지 않았다.**
 * 조용히 빠지는 게 가장 나쁘므로 대상 목록도 따로 본다.
 */
export function targetsFingerprint(urls: string[]): string {
  let h = 0x811c9dc5;
  const text = [...urls].sort().join('|');
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export type CodesByHost = Record<string, string[]>;

/**
 * 호스트별 등록 상품명. 알림에만 쓴다.
 *
 * "겹치는 게 없다"는 알림만으로는 목록을 잘못 열었는지, 애초에 등록이 안 된 상품인지
 * 구분할 수 없다. 등록된 이름을 그대로 보여 주면 사용자가 바로 판단할 수 있다.
 */
export type NamesByHost = Record<string, string[]>;

/**
 * 호스트별 상품명 슬러그. **코드가 하나도 없는 브랜드의 필터**다.
 *
 * 룰루레몬은 상품코드 체계가 없어 코드 필터를 걸 수 없고, 그렇다고 안 거르면
 * 목록 전체(실측: 81건)를 8분에 걸쳐 받아 놓고 4건만 쓰게 된다.
 * 룰루레몬 URL 은 상품명이 그대로 슬러그다 —
 * `/en-ca/p/equipment/Womens-Fast-and-Free-Trail-Running-Vest/_/prod11890062`
 * 그래서 이름으로 거를 수 있다.
 */
export type SlugsByHost = Record<string, string[]>;

/** 상품명 → URL 에서 찾을 슬러그. 아포스트로피는 URL 에서 사라진다(Men's → Mens). */
export function nameSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/['\u2019]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function batchBody(
  codesByHost: CodesByHost,
  namesByHost: NamesByHost,
  slugsByHost: SlugsByHost,
  codeFp: string,
): string {
  return `
    ${AUTH_WALL_SOURCE}
    ${READ_DOC}
    ${READ_COLOURS}
    ${READ_LD_COLOURS}
    ${READ_LD_FRAME}
    ${DOWNLOAD}
    ${IS_PRODUCT}
    ${CODE_IN_URL}
    var CATALOG_FP=${JSON.stringify(catalogFingerprint(codesByHost, slugsByHost))};
    var BY_HOST=${JSON.stringify(codesByHost)};
    var NAME_HOST=${JSON.stringify(namesByHost)};
    var SLUG_HOST=${JSON.stringify(slugsByHost)};
    var WANT=[],WANT_NAMES=[],WANT_SLUGS=[];
    for(var hk in BY_HOST){ if(location.hostname.indexOf(hk)>=0){ WANT=BY_HOST[hk]; WANT_NAMES=NAME_HOST[hk]||[]; WANT_SLUGS=SLUG_HOST[hk]||[]; break; } }
    var MAX=60, GAP=1200, RENDER=6000, COLOUR_GAP=800, COLOUR_BUDGET=100000;
    var langM=location.pathname.match(/^\\/([a-z]{2})\\//);
    var lang=langM?langM[1]:null;
    function sameLang(u){
      if(!lang)return true;
      var m=u.replace(location.origin,'').match(/^\\/([a-z]{2})\\//);
      return !!m&&m[1]===lang;
    }
    var cands=[].map.call(document.querySelectorAll('a[href]'),function(a){return a.href});
    var ABS=/https?:\\/\\/[^"'\\s<>\\\\)]+/g;
    cands=cands.concat(document.documentElement.outerHTML.match(ABS)||[]);
    var urls=[];
    for(var i=0;i<cands.length;i++){
      var u=(cands[i]||'').split('#')[0].split('?')[0];
      if(u.indexOf(location.origin)!==0)continue;
      if(!sameLang(u))continue;
      // 장바구니·계정 링크가 상품 모양을 할 때가 있다. 애초에 줄에 세우지 않는다.
      if(isAuthUrl(u))continue;
      if(!isProduct(u))continue;
      if(urls.indexOf(u)<0)urls.push(u);
    }
    if(!urls.length){
      alert('이 페이지에서 상품 링크를 찾지 못했습니다.\\n카테고리·검색결과·전체보기 페이지에서 눌러 주세요.');
      return;
    }
    var candUrls=urls.slice(0);
    /*
     * 카탈로그에 등록된 상품만 남긴다.
     * 전체 목록에는 수백 건이 있지만 우리가 파는 건 그중 일부다.
     * 다 받으면 시간만 걸리고 어차피 대조 단계에서 버려진다.
     */
    var found=urls.length, hitCodes={}, filtered=false;
    if(WANT.length){
      var keep=[];
      for(var k=0;k<urls.length;k++){
        for(var c=0;c<WANT.length;c++){
          if(codeInUrl(urls[k],WANT[c])){ keep.push(urls[k]); hitCodes[WANT[c]]=1; break; }
        }
      }
      urls=keep; filtered=true;
    } else if(WANT_SLUGS.length){
      /*
       * 코드 체계가 없는 브랜드(룰루레몬)는 상품명 슬러그로 거른다.
       * 안 거르면 목록 전체를 받는다 — 실측 81건 · 8분 · 그중 쓸 건 4건이었다.
       */
      var kept=[];
      for(var k2=0;k2<urls.length;k2++){
        var got=false;
        for(var g=0;g<WANT_SLUGS.length;g++){
          if(!slugInUrl(urls[k2],WANT_SLUGS[g]))continue;
          /*
           * 여기서 break 하면 안 된다. 카탈로그는 룰루레몬 남녀 조끼를 둘 다
           * 'Fast and Free Trail Running Vest' 로 들고 있어 슬러그가 똑같다.
           * 첫 건만 표시하면 나머지 하나가 늘 "못 찾음" 으로 보고된다.
           */
          hitCodes[WANT_NAMES[g]]=1;
          got=true;
        }
        if(got)kept.push(urls[k2]);
      }
      urls=kept; filtered=true;
    }
    if(filtered&&!urls.length){
      /*
       * 이름이 사이트와 조금만 달라도 0건이 된다. 그럴 때 막다른 길로 두지 않고
       * 목록 전체를 받을 선택지를 준다 — 대조는 나중에 사람이 해도 된다.
       */
      var ask='이 페이지에서 카탈로그 상품을 찾지 못했습니다.\\n'+
        '상품 링크는 '+found+'건 보이는데 등록된 상품과 겹치는 게 없습니다.\\n\\n'+
        '이 브랜드에 등록된 상품 '+WANT_NAMES.length+'건:\\n'+
        (WANT_NAMES.length?'  '+WANT_NAMES.join('\\n  '):'  (없음)')+'\\n\\n'+
        '찾는 상품이 이 목록에 없으면 카탈로그에 등록되지 않은 것입니다.\\n'+
        '있는데도 안 걸렸다면 전체보기 목록에서 끝까지 스크롤했는지 확인해 주세요.\\n\\n'+
        '그래도 이 목록 전체를 받아 둘까요? (나중에 이름으로 대조합니다)';
      if(!confirm(ask))return;
      urls=candUrls; filtered=false;
    }
    var n=Math.min(urls.length,MAX);
    var msg=filtered
      ? '상품 '+found+'건 중 카탈로그 상품 '+urls.length+'건을 찾았습니다.\\n'
      : '상품 '+urls.length+'건을 찾았습니다.\\n';
    if(!confirm(msg+n+'건을 수집합니다. 약 '+Math.ceil(n*(RENDER+GAP)/60000)+'분 걸립니다.\\n\\n창을 닫지 말고 기다려 주세요.'))return;
    urls=urls.slice(0,n);

    var box=document.createElement('div');
    box.style.cssText='position:fixed;z-index:2147483647;right:20px;bottom:20px;background:#111;color:#fff;padding:14px 18px;border-radius:10px;font:13px sans-serif;box-shadow:0 4px 20px rgba(0,0,0,.3)';
    document.body.appendChild(box);
    var out=[],idx=0;

    function one(url,cb){
      var f=document.createElement('iframe');
      f.style.cssText='position:fixed;left:-9999px;top:0;width:1280px;height:900px;border:0';
      var done=false;
      function finish(item){
        if(done)return; done=true;
        try{f.remove()}catch(e){}
        cb(item);
      }
      f.onload=function(){
        setTimeout(function(){
          try{
            /*
             * **읽기 전에 어디에 와 있는지 본다.**
             *
             * 실측 2026-10-05: 캐나다구스 상품이 Shopify 로그인 화면으로 넘어갔다.
             * 거기서 읽은 값은 이 상품 것이 아니고, 애초에 들어가면 안 되는 곳이다
             * (CLAUDE.md 8번). 어디인지 못 읽으면 이미 다른 출처로 넘어간 것이다.
             */
            /*
             * 어디인지 **못 읽는** 것과 다른 곳에 **와 있는** 것은 다르다.
             * 못 읽는 건 다른 출처라는 뜻인데, 그건 로그인으로 넘어갔을 수도 있고
             * 사이트가 iframe 을 거부했을 수도 있다(X-Frame-Options). 후자는 아래 fetch 로
             * JSON-LD 를 건지는 길이 원래 있었다 — 둘을 한데 묶어 그 길까지 막지 않는다.
             * 대신 fetch 쪽에서 도착한 주소를 다시 본다.
             */
            var at=null;
            try{ at=f.contentWindow.location.href }catch(e2){ at=null }
            if(at&&at!=='about:blank'&&wentElsewhere(url,at)){
              finish({url:url,title:'',jsonld:[],
                error:isAuthUrl(at)?AUTH_WALL_REASON:'다른 주소로 넘어갔다 — 읽지 않는다'});
              return;
            }
            var d=f.contentDocument;
            if(!d)throw new Error('문서 접근 불가');
            var r=readDoc(d,f.contentWindow);

            /*
             * JSON-LD 에 색상별 사이즈가 들어 있으면 그걸 쓴다.
             * 없을 때만 색상을 눌러 가며 읽는다 — 색상 수만큼 시간이 늘어나므로
             * 필요할 때만 한다. (랄프로렌은 색상 6개 이상이면 사이즈를 빼 버린다)
             */
            var needsCycle=!ldHasSizes(r.jsonld);

            if(!needsCycle){
              finish({url:url,title:d.title||'',jsonld:r.jsonld,dom:r.dom});
              return;
            }
            box.textContent='수집 중 '+(idx+1)+' / '+urls.length+' — 색상별 확인';
            readColours(
              function(){ try{ return f.contentDocument; }catch(e){ return null; } },
              function(){ try{ return f.contentWindow; }catch(e){ return null; } },
              14,
              function(byColour){
                r.dom.byColour=byColour;
                var got=0;
                for(var b=0;b<byColour.length;b++)
                  if(byColour[b].sizes&&byColour[b].sizes.length)got++;
                if(got){ finish({url:url,title:d.title||'',jsonld:r.jsonld,dom:r.dom}); return; }
                /*
                 * 화면에서도 못 읽었다.
                 *
                 * 랄프로렌이 이 자리다 — 11개 페이지 전부 화면 사이즈 0개였다(실측).
                 * 마크업을 볼 수 없는 사이트라 셀렉터를 고칠 수도 없다. 대신 사이트가
                 * JSON-LD 로 알려 준 **색상별 전용 주소**를 직접 읽는다. 사이트 자신이
                 * 적어 준 값이라 화면을 읽어 맞히는 것보다 확실하다.
                 */
                readColourPages(r.jsonld,url,COLOUR_BUDGET,COLOUR_GAP,
                  function(i,n){ box.textContent='수집 중 '+(idx+1)+' / '+urls.length+' — 색상 '+i+'/'+n; },
                  function(acc){
                    finish({url:url,title:d.title||'',jsonld:r.jsonld,dom:r.dom,colourJsonld:acc});
                  });
              });
            return;
          }catch(e){
            // iframe 이 막혔다 — JSON-LD 만이라도 건진다
            fetch(url,{credentials:'include'}).then(function(res){
              // 따라간 끝이 로그인이면 본문을 읽지 않는다.
              if(res.url&&wentElsewhere(url,res.url))
                throw new Error(isAuthUrl(res.url)?AUTH_WALL_REASON:'다른 주소로 넘어갔다 — 읽지 않는다');
              return res.text();
            }).then(function(h){
              var m=h.match(/<script[^>]*application\\/ld\\+json[^>]*>[\\s\\S]*?<\\/script>/gi)||[];
              finish({url:url,title:'',jsonld:m.map(function(b){
                return b.replace(/^<script[^>]*>/i,'').replace(/<\\/script>$/i,'')})});
            }).catch(function(err){ finish({url:url,title:'',jsonld:[],error:String(err).slice(0,80)}); });
          }
        },RENDER);
      };
      f.onerror=function(){ finish({url:url,title:'',jsonld:[],error:'iframe 로드 실패'}); };
      f.src=url;
      document.body.appendChild(f);
      /*
       * 색상 순회가 색상당 약 1.1초(최대 14색), 색상 페이지 읽기가 COLOUR_BUDGET 이다.
       * 여유를 두고 잡는다 — 여기 걸리면 상품이 통째로 '수집 실패'가 되는데,
       * 그것도 하필 **사이즈를 유일하게 알 수 있는 상품에서만** 그렇게 된다.
       */
      setTimeout(function(){ finish({url:url,title:'',jsonld:[],error:'시간 초과'}) },
        RENDER+COLOUR_BUDGET+40000);
    }

    function step(){
      if(idx>=urls.length){
        box.textContent='완료 — 파일을 저장합니다';
        var LOOKED=WANT.length?WANT:(WANT_SLUGS.length?WANT_NAMES:[]);
        if(LOOKED.length){
          var missed=[];
          for(var c=0;c<LOOKED.length;c++)if(!hitCodes[LOOKED[c]])missed.push(LOOKED[c]);
          if(missed.length)setTimeout(function(){
            alert('수집 완료 '+urls.length+'건.\\n\\n이 페이지에서 못 찾은 카탈로그 상품 '+missed.length+'건:\\n'+
              missed.slice(0,15).join(', ')+(missed.length>15?' …':'')+
              '\\n\\n다른 카테고리에 있거나 판매 종료된 상품입니다.');
          },1500);
        }
        download({v:${CAPTURE_VERSION},catalogFp:CATALOG_FP,codeFp:${JSON.stringify(codeFp)},
          url:location.href,title:document.title,
          capturedAt:new Date().toISOString(),jsonld:[],batch:out});
        setTimeout(function(){box.remove()},3000);
        return;
      }
      box.textContent='수집 중 '+(idx+1)+' / '+urls.length;
      one(urls[idx],function(item){
        out.push(item); idx++;
        setTimeout(step,GAP);
      });
    }
    step();
  `;
}

/** 목록수집 북마클릿 코드의 지문. 카탈로그를 비우고 계산한다 — 상품 목록은 따로 본다(catalogFp). */
export function batchCodeFp(): string {
  return fingerprint(batchBody({}, {}, {}, ''));
}

export function batchBookmarkletSource(
  codesByHost: CodesByHost = {},
  namesByHost: NamesByHost = {},
  slugsByHost: SlugsByHost = {},
): string {
  const body = batchBody(codesByHost, namesByHost, slugsByHost, batchCodeFp());
  return `javascript:(function(){${minify(body)}})()`;
}

// ---------------------------------------------------------------------------

/**
 * 설치용 HTML 페이지.
 *
 * 긴 `javascript:` 한 줄을 손으로 복사·붙여넣기 하는 건 실수하기 쉽다.
 * 브라우저에서 이 페이지를 열고 링크를 북마크바로 **끌어다 놓기만** 하면 설치가 끝난다.
 */
export function bookmarkletPage(
  codesByHost: CodesByHost = {},
  namesByHost: NamesByHost = {},
  slugsByHost: SlugsByHost = {},
): string {
  const attr = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<title>RICKY 재고수집 북마클릿 설치</title>
<style>
  body{font:16px/1.7 -apple-system,"Segoe UI","Malgun Gothic",sans-serif;
       max-width:760px;margin:48px auto;padding:0 24px;color:#1a1a1a}
  h1{font-size:22px;margin:0 0 8px}
  h2{font-size:17px;margin:36px 0 10px}
  .lead{color:#666;margin:0 0 32px}
  .drag{display:inline-block;padding:14px 28px;background:#111;color:#fff;
        border-radius:8px;text-decoration:none;font-weight:600;cursor:grab}
  .drag.alt{background:#1d4ed8}
  .drag:active{cursor:grabbing}
  .box{background:#f6f6f6;border-radius:10px;padding:20px 24px;margin:16px 0}
  .box p{margin:0 0 12px}
  ol{padding-left:20px} li{margin:8px 0}
  code{background:#eee;padding:2px 6px;border-radius:4px;font-size:14px}
  table{border-collapse:collapse;width:100%;font-size:14px;margin:12px 0}
  th,td{border-bottom:1px solid #ddd;padding:9px 8px;text-align:left;vertical-align:top}
  th{font-size:13px;color:#666}
  .warn{border-left:3px solid #d97706;background:#fffbeb;color:#7c4a03;
        padding:14px;border-radius:0 8px 8px 0;margin:24px 0}
</style></head><body>

<h1>RICKY 재고수집 북마클릿</h1>
<p class="lead">브랜드 공식몰에서 색상·사이즈별 재고를 파일로 저장합니다.
북마클릿은 주소 대신 코드가 든 즐겨찾기라, 클릭하면 <b>지금 보고 있는 페이지에서</b> 실행됩니다.</p>

<div class="box">
  <p><strong>아래 두 버튼을 북마크바로 끌어다 놓으세요.</strong>
     북마크바가 안 보이면 <code>Ctrl+Shift+B</code>.</p>
  <p style="margin:20px 0">
    <a class="drag alt" href="${attr(batchBookmarkletSource(codesByHost, namesByHost, slugsByHost))}">RICKY 목록수집</a>
    &nbsp;&nbsp;
    <a class="drag" href="${attr(bookmarkletSource())}">RICKY 재고수집</a>
  </p>
</div>

<h2>둘의 차이</h2>
<table>
  <tr><th>　</th><th>목록수집 (파랑)</th><th>재고수집 (검정)</th></tr>
  <tr><td><b>어디서</b></td>
      <td>카테고리 · 검색결과 · 위시리스트</td>
      <td>상품 상세 페이지</td></tr>
  <tr><td><b>한 번에</b></td>
      <td>그 목록에서 <b>카탈로그에 등록된 상품만</b> (최대 60건)</td>
      <td>상품 1건</td></tr>
  <tr><td><b>걸리는 시간</b></td>
      <td>상품당 약 7초 (20건이면 2~3분)</td>
      <td>즉시</td></tr>
  <tr><td><b>쓰는 때</b></td>
      <td><b>평소 점검.</b> 한 번 눌러 두고 기다리면 된다</td>
      <td>매입 직전 한 상품을 정확히 확인할 때</td></tr>
</table>

<h2>쓰는 법</h2>
<ol>
  <li><b>목록수집</b> — 브랜드 공식몰의 <b>전체보기 목록</b>을 연다 →
      <b>끝까지 스크롤</b>해서 상품을 다 띄운다 → 북마크 클릭 → 확인 →
      <b>창을 닫지 말고</b> 기다린다 → 파일 하나가 저장된다.
      카탈로그에 등록된 상품만 골라 담으므로 브랜드당 한 번이면 된다.
      (상품코드가 없는 브랜드는 상품명으로 거른다)</li>
  <li><b>재고수집</b> — 상품 상세 페이지에서 북마크 클릭 → 파일 저장.
      색상마다 사이즈가 다르면 색상을 바꿔 가며 여러 번 눌러도 된다(합쳐진다)</li>
  <li>마지막에 터미널에서 한 번만: <code>npm run stock:all</code></li>
</ol>

<div class="warn">
  <b>목록수집 전에 목록을 끝까지 스크롤하세요.</b> 화면에 뜬 상품만 읽습니다 —
  더보기·무한스크롤로 아직 안 뜬 상품은 페이지 HTML 에 없습니다.<br>
  <b>상품을 화면에 띄워 읽으므로 시간이 걸립니다.</b> 도는 동안 탭을 닫으면 중단되지만,
  다른 탭에서 작업하셔도 됩니다.<br>
  "카탈로그 상품을 찾지 못했습니다" 가 뜨면 그 목록에 등록 상품이 없다는 뜻이니
  다른 카테고리에서 시도해 주세요.
</div>

</body></html>`;
}

/** 터미널에 출력할 설치 안내 */
export function bookmarkletHelp(pagePath: string, downloadsHint: string): string {
  return [
    '반자동 재고 수집 — 북마클릿',
    '',
    '북마클릿은 "주소 대신 코드가 든 즐겨찾기"다. 클릭하면 페이지 이동 없이',
    '지금 보고 있는 페이지에서 코드가 실행된다.',
    '',
    '두 개를 설치한다.',
    '  목록수집  카테고리·검색결과에서 상품 전부를 한 번에 (평소 점검용)',
    '  재고수집  상품 상세 1건을 정확히 (매입 직전 확인용)',
    '',
    '── 설치 (한 번만) ──────────────────────────────────────────',
    '아래 파일을 크롬에서 열고, 두 버튼을 북마크바로 끌어다 놓으면 끝이다.',
    '',
    `   ${pagePath}`,
    '',
    '── 사용 ────────────────────────────────────────────────────',
    '1. 브랜드 공식몰의 전체보기 목록을 열고 끝까지 스크롤한다',
    '2. "RICKY 목록수집" 클릭 → 확인 → 기다리면 파일 하나가 저장된다',
    '   (카탈로그에 등록된 상품만 골라 담는다 — 브랜드당 한 번이면 된다)',
    '3. 마지막에 한 번만 아래를 실행한다',
    '',
    `   npm run stock:all`,
    '',
    `   (수집 파일은 ${downloadsHint} 에서 읽는다)`,
    '',
  ].join('\n');
}
