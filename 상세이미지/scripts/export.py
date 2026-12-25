#!/usr/bin/env python3
"""상세페이지 → 플랫폼별 JPG (실제 크롬으로 렌더).

스튜디오의 브라우저 내보내기(html2canvas)는 화면을 다시 그려서 찍기 때문에 글꼴·줄바꿈이
조금씩 어긋나고, 외부 CDN 이 없으면 멈춘다. 이 스크립트는 같은 캔버스를 헤드리스 크롬으로
그대로 찍는다. 자르는 규칙은 스튜디오 planCuts() 와 같다 (섹션 윗선 우선, 장당 ≤ max-h).

사용 (~/scrapling-env 의 Playwright·Pillow 를 쓴다):
  PY=~/scrapling-env/bin/python
  $PY 상세이미지/scripts/export.py --slug arcteryx-beta-jacket-men
  $PY 상세이미지/scripts/export.py --brand 아크테릭스 --platforms smartstore,coupang
  $PY 상세이미지/scripts/export.py --all
  $PY 상세이미지/scripts/export.py --html ~/Downloads/RICKY_arcteryx-beta-jacket-men_편집본.html

  --slug/--brand/--all : 스튜디오 기본값(기본 훅, 데이터 있는 섹션 전부)으로 만든다. 검수 사진 칸은 빠진다.
  --html               : 스튜디오 [편집본 저장] 으로 받은 파일. 직접 고친 문구·훅·끈 섹션·검수 사진이 그대로 나간다.

출력: 상세이미지/export/<slug>/<플랫폼>_<폭>/01.jpg … + manifest.json (내보낸 시각·판매가·데이터 날짜)

웹사이트 상품 상세용 (운영자 2026-12-14):
  $PY 상세이미지/scripts/export.py --web --with-model
  가격이 이미지에 박히지 않게 가격·배송·관세·FAQ·교환·마지막 요약 섹션을 빼고, 가격·세액이 없는 첫 화면 문구를 고른다.
  가격은 상품 상세의 구매 패널이 실시간으로 보여 주므로, 가격이 바뀌어도 다시 내보낼 필요가 없다.
  출력: public/images/detail-pages/<slug>/01.webp … + src/lib/detail-pages.generated.ts (상품 상세가 읽는 목록)
"""
import argparse, functools, html, http.server, json, os, re, shutil, socketserver, sys, threading
from datetime import datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # 상세이미지/
WIDTH = {"smartstore": 860, "coupang": 780}
APP = os.path.dirname(ROOT)  # 스마일리키/
WEB_DIR = os.path.join(APP, "public/images/detail-pages")
WEB_INDEX = os.path.join(APP, "src/lib/detail-pages.generated.ts")
WEB_W = 860
# 웹에서 뺄 섹션 — 가격·세액이 박히거나, 구매 패널·고시 영역과 겹치는 것
WEB_OFF = ["price", "shipping", "customs", "faq", "returns", "final"]
# 가격·예상 세액이 문구에 들어가는 첫 화면 후보
WEB_BAD_HOOKS = ["price", "ddu"]
MIN_RATIO = 0.4  # 너무 짧은 조각 방지 — 스튜디오와 같은 값

# 스튜디오 renderToCanvas() 와 같은 자를 수 있는 선
CUT_JS = r"""() => {
  const page = document.querySelector('.page');
  const top0 = page.getBoundingClientRect().top + scrollY;
  const y = (el) => Math.round(el.getBoundingClientRect().top + scrollY - top0);
  const sec = new Set(), inner = new Set();
  const re = /qlist|facts|rows|grid2|colors|steps|faq|rule-list|spec|checks|sum|desc|stats|kakao-list/;
  page.querySelectorAll(':scope > section').forEach((s) => {
    sec.add(y(s));
    Array.from(s.children).forEach((ch) => {
      inner.add(y(ch));
      if (ch.children.length > 1 && re.test(ch.className)) Array.from(ch.children).forEach((g) => inner.add(y(g)));
    });
  });
  const r = page.getBoundingClientRect();
  return { top: Math.round(r.top + scrollY), left: Math.round(r.left), total: Math.ceil(page.scrollHeight),
           sec: [...sec].sort((a, b) => a - b), inner: [...inner].sort((a, b) => a - b) };
}"""

# 스튜디오에서 캔버스를 꺼낸다 — 끈 섹션·빈 칸·편집 표시는 뺀다
EXTRACT_JS = r"""() => {
  const c = document.querySelector('#page').cloneNode(true);
  c.removeAttribute('id');
  c.classList.add('exporting');
  c.querySelectorAll("[data-off], .slot-empty, .studio-hint, [data-export='skip']").forEach((n) => n.remove());
  c.querySelectorAll('[contenteditable]').forEach((n) => { n.removeAttribute('contenteditable'); n.removeAttribute('spellcheck'); });
  const s = window.__studio.st, p = window.__studio.products.find((x) => x.slug === s.slug);
  // 이미지에 박힌 금액의 범위 — 스마트스토어 엑셀이 지금 판매가와 맞는지 대조한다
  const span = (xs) => xs.length ? [Math.min(...xs), Math.max(...xs)] : null;
  const vs = p && p.variants || [];
  const tax = (c) => c.dutyFree ? 0 : c.totalTaxKrw;
  return { html: c.outerHTML, slug: s.slug, priceKrw: p && p.priceKrw || null,
           priceSpan: span(vs.map((v) => v.priceKrw).concat(p && p.priceKrw || []).filter(Boolean)),
           taxSpan: span([p && p.customs].concat(vs.map((v) => v.customs)).filter(Boolean).map(tax)),
           dataDate: window.RICKY_CATALOG_GENERATED_AT || '', audit: document.querySelector('#audit-sum').textContent };
}"""

# 웹용 — 스튜디오 화면이 아니라 page-builder 를 직접 불러 섹션을 끈 채로 만든다
WEB_JS = r"""([s, off, badHooks]) => {
  const p = window.__studio.products.find((x) => x.slug === s);
  const PB = window.PageBuilder;
  const hooks = PB.render(p, { off: new Set(), proof: [], override: {} }).hooks;
  const hook = hooks.find((h) => !badHooks.includes(h.id));
  const v = PB.render(p, { off: new Set(off), hookId: hook && hook.id, proof: [], override: {}, dataDate: window.RICKY_CATALOG_GENERATED_AT || '' });
  const c = document.createElement('div');
  c.className = 'page exporting';
  c.innerHTML = v.html;
  c.querySelectorAll("[data-off], .slot-empty, .studio-hint, [data-export='skip']").forEach((n) => n.remove());
  // 가격이 남아 있으면 내보내지 않는다 — 웹 이미지는 가격이 바뀌어도 다시 만들지 않기 때문이다
  const priceLeft = /₩\s?[0-9]|[0-9],[0-9]{3}원/.test(c.textContent);
  return { html: c.outerHTML, slug: s, name: `${p.brand} ${p.name}`, priceLeft };
}"""


def plan_cuts(total, scale, max_h, sec, inner):
    max_css = max_h / scale
    min_css = max_css * MIN_RATIO
    pieces, start = [], 0
    while total - start > max_css:
        limit = start + max_css
        s = [v for v in sec if start + min_css <= v <= limit]
        c = [v for v in inner if start + min_css <= v <= limit]
        cut = max(s) if s else max(c) if c else int(limit)
        pieces.append((start, cut))
        start = cut
    pieces.append((start, total))
    return pieces


def serve():
    handler = functools.partial(QuietHandler, directory=ROOT)
    srv = QuietServer(("127.0.0.1", 0), handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, f"http://127.0.0.1:{srv.server_address[1]}"


class QuietServer(socketserver.ThreadingTCPServer):
    def handle_error(self, request, client_address):  # 브라우저가 연결을 먼저 끊는 것은 정상
        pass


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def end_headers(self):
        # set_content 로 띄운 페이지는 출처가 달라 웹폰트 요청이 CORS 로 막힌다 → 글꼴이 대체 서체로 나간다
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()


def standalone(base, page_html):
    return f"""<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><base href="{base}/">
<link rel="stylesheet" href="css/detail-canvas.css">
<style>html,body{{margin:0;padding:0;background:#fff}}</style></head><body>{page_html}</body></html>"""


def render(ctx_factory, base, job, platforms, max_h, out_root):
    """job: {slug, html, priceKrw, dataDate, audit, source}"""
    results = []
    out_dir = os.path.join(out_root, job["slug"])
    for pf in platforms:
        W = WIDTH[pf]
        scale = W / 480
        ctx = ctx_factory(scale)
        pg = ctx.new_page()
        pg.set_content(standalone(base, job["html"]), wait_until="load")
        pg.evaluate("async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode ? i.decode().catch(()=>{}) : 0)); }")
        if not pg.evaluate("() => [...document.fonts].some(f => f.family.includes('Pretendard') && f.status === 'loaded')"):
            raise RuntimeError("Pretendard 글꼴을 불러오지 못했습니다 — 대체 서체로 나가므로 내보내지 않았습니다")
        broken = pg.evaluate("() => [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src').slice(0, 80))")
        info = pg.evaluate(CUT_JS)
        cuts = plan_cuts(info["total"], scale, max_h, info["sec"], info["inner"])
        d = os.path.join(out_dir, f"{pf}_{W}")
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(d)
        files = []
        for i, (a, b) in enumerate(cuts, 1):
            f = os.path.join(d, f"{i:02d}.jpg")
            pg.screenshot(path=f, type="jpeg", quality=92, full_page=True,
                          clip={"x": info["left"], "y": info["top"] + a, "width": 480, "height": b - a})
            files.append(os.path.basename(f))
        ctx.close()
        manifest = {
            "slug": job["slug"], "platform": pf, "width": W, "pieces": files,
            "heightPx": round(info["total"] * scale), "exportedAt": datetime.now().isoformat(timespec="seconds"),
            "priceKrw": job.get("priceKrw"), "priceSpan": job.get("priceSpan"), "taxSpan": job.get("taxSpan"),
            "catalogDataDate": job.get("dataDate"),
            "source": job["source"], "studioAudit": job.get("audit"), "brokenImages": broken,
        }
        with open(os.path.join(d, "manifest.json"), "w", encoding="utf-8") as fh:
            json.dump(manifest, fh, ensure_ascii=False, indent=2)
        results.append((pf, W, len(files), manifest["heightPx"], broken, d))
    return results


def render_web(ctx_factory, base, job, max_h):
    """웹 상품 상세용 — webp 로 public 에 둔다. 돌려주는 값은 [{src, w, h}]"""
    from PIL import Image
    scale = WEB_W / 480
    ctx = ctx_factory(scale)
    pg = ctx.new_page()
    pg.set_content(standalone(base, job["html"]), wait_until="load")
    pg.evaluate("async () => { await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode ? i.decode().catch(()=>{}) : 0)); }")
    if not pg.evaluate("() => [...document.fonts].some(f => f.family.includes('Pretendard') && f.status === 'loaded')"):
        raise RuntimeError("Pretendard 글꼴을 불러오지 못했습니다 — 대체 서체로 나가므로 내보내지 않았습니다")
    broken = pg.evaluate("() => [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src').slice(0, 80))")
    if broken:
        raise RuntimeError(f"깨진 이미지 {len(broken)}: {broken[0]}")
    info = pg.evaluate(CUT_JS)
    cuts = plan_cuts(info["total"], scale, max_h, info["sec"], info["inner"])
    d = os.path.join(WEB_DIR, job["slug"])
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(d)
    pieces = []
    for i, (a, b) in enumerate(cuts, 1):
        png = pg.screenshot(type="png", full_page=True,
                            clip={"x": info["left"], "y": info["top"] + a, "width": 480, "height": b - a})
        import io
        im = Image.open(io.BytesIO(png)).convert("RGB")
        name = f"{i:02d}.webp"
        im.save(os.path.join(d, name), "WEBP", quality=82, method=6)
        pieces.append({"src": f"/images/detail-pages/{job['slug']}/{name}", "w": im.width, "h": im.height})
    ctx.close()
    return pieces


def write_web_index(entries):
    """기존 목록에 이번 결과를 덮어 합친다 — 일부 상품만 다시 내보내도 나머지가 남게"""
    old = {}
    if os.path.exists(WEB_INDEX):
        m = re.search(r"DETAIL_PAGES[^=]*= (\{.*\});", open(WEB_INDEX, encoding="utf-8").read(), re.S)
        if m:
            old = json.loads(m.group(1))
    old.update(entries)
    # 폴더가 없어진 상품은 목록에서도 뺀다
    old = {k: v for k, v in old.items() if os.path.isdir(os.path.join(WEB_DIR, k))}
    body = json.dumps(dict(sorted(old.items())), ensure_ascii=False, indent=2)
    with open(WEB_INDEX, "w", encoding="utf-8") as fh:
        fh.write(
            "/**\n"
            " * ⚠️ 생성 파일 — 직접 수정하지 말 것. `상세이미지/scripts/export.py --web` 이 만든다.\n"
            " *\n"
            " * 상품 상세 아래에 넣는 상세페이지 이미지 (스튜디오에서 모델 착용 컷으로 만든 것).\n"
            " * 가격·배송·관세·FAQ·교환 섹션은 빼고 만들었다 — 가격은 구매 패널이 실시간으로 보여 준다.\n"
            " */\n"
            "export type DetailPageImage = { src: string; w: number; h: number };\n\n"
            f"export const DETAIL_PAGES: Record<string, DetailPageImage[]> = {body};\n"
        )
    return len(old)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--slug", help="상품 slug, 쉼표로 여러 개")
    g.add_argument("--brand", help="브랜드 (한글 표기 또는 영문, 예: 아크테릭스 / Arc'teryx)")
    g.add_argument("--all", action="store_true", help="카탈로그 전체")
    g.add_argument("--html", help="스튜디오 [편집본 저장] 파일")
    g.add_argument("--with-model", action="store_true", help="모델 착용 컷이 있는 상품 전부")
    ap.add_argument("--web", action="store_true", help="웹사이트 상품 상세용 (가격 섹션 없이 public 에 webp)")
    ap.add_argument("--platforms", default="smartstore", help="smartstore,coupang (기본 smartstore)")
    ap.add_argument("--max-h", type=int, default=1500, help="장당 최대 높이 px (기본 1500)")
    ap.add_argument("--out", default=os.path.join(ROOT, "export"))
    a = ap.parse_args()

    platforms = [p.strip() for p in a.platforms.split(",") if p.strip()]
    bad = [p for p in platforms if p not in WIDTH]
    if bad:
        sys.exit(f"모르는 플랫폼: {', '.join(bad)} (가능: {', '.join(WIDTH)})")

    from playwright.sync_api import sync_playwright

    srv, base = serve()
    jobs, failed = [], []
    with sync_playwright() as pw:
        br = pw.chromium.launch()

        def ctx_factory(scale):
            return br.new_context(viewport={"width": 480, "height": 900}, device_scale_factor=scale)

        if a.html and a.web:
            sys.exit("--web 은 --html 과 함께 쓸 수 없습니다 (편집본에는 가격 섹션이 들어 있을 수 있다).")
        if a.html:
            src = open(os.path.expanduser(a.html), encoding="utf-8").read()
            m = re.search(r'<meta name="ricky-export" content="([^"]*)"', src)
            meta = json.loads(html.unescape(m.group(1))) if m else {}
            body = re.search(r"<body[^>]*>(.*)</body>", src, re.S)
            page_html = body.group(1) if body else src
            slug = meta.get("slug") or os.path.splitext(os.path.basename(a.html))[0]
            jobs.append({"slug": slug, "html": page_html, "priceKrw": meta.get("priceKrw"),
                         "dataDate": meta.get("dataDate"), "audit": meta.get("audit"), "source": "편집본 " + os.path.basename(a.html)})
        else:
            # 스튜디오를 열어 page-builder 결과를 그대로 꺼낸다 (기본 훅·섹션)
            ctx = br.new_context(viewport={"width": 1440, "height": 900})
            st = ctx.new_page()
            st.route(re.compile(r"^https?://(?!127\.0\.0\.1)"), lambda r: r.abort())  # html2canvas CDN 은 필요 없다
            st.goto(f"{base}/index.html", wait_until="domcontentloaded")
            st.wait_for_function("() => window.__studio && document.querySelector('#page > section')")
            catalog = st.evaluate("() => window.__studio.products.map(p => ({slug: p.slug, brand: p.brand, brandKo: p.brandKo, model: p.variants.some(v => (v.modelImages || []).length)}))")
            if a.slug:
                want = [s.strip() for s in a.slug.split(",") if s.strip()]
                known = {p["slug"] for p in catalog}
                for s in want:
                    if s not in known:
                        failed.append((s, "카탈로그에 없음"))
                slugs = [s for s in want if s in known]
            elif a.brand:
                b = a.brand.lower()
                slugs = [p["slug"] for p in catalog if b in (p["brand"].lower(), p["brandKo"].lower())]
                if not slugs:
                    sys.exit(f"'{a.brand}' 브랜드 상품이 없습니다.")
            elif a.with_model:
                slugs = [p["slug"] for p in catalog if p["model"]]
            else:
                slugs = [p["slug"] for p in catalog]
            if a.web:
                web_entries = {}
                print(f"웹 상품 상세용 {len(slugs)}개 · {WEB_W}px webp · 장당 ≤{a.max_h}px · 뺀 섹션 {', '.join(WEB_OFF)}")
                for n, s in enumerate(slugs, 1):
                    try:
                        job = st.evaluate(WEB_JS, [s, WEB_OFF, WEB_BAD_HOOKS])
                        if job["priceLeft"]:
                            raise RuntimeError("가격이 이미지에 남는다 — 섹션 목록을 확인하라")
                        pieces = render_web(ctx_factory, base, job, a.max_h)
                        web_entries[s] = pieces
                        print(f"[{n}/{len(slugs)}] {s}  {len(pieces)}장")
                    except Exception as e:
                        failed.append((s, str(e).splitlines()[0]))
                        print(f"[{n}/{len(slugs)}] {s}  실패: {e}")
                ctx.close()
                br.close()
                srv.shutdown()
                total = write_web_index(web_entries)
                print(f"\n출력: {WEB_DIR}\n목록: {WEB_INDEX} (상품 {total}개)")
                if failed:
                    print("확인 필요:")
                    for s, why in failed:
                        print(f"  - {s}: {why}")
                    sys.exit(1)
                return
            for s in slugs:
                st.evaluate("(s) => window.__studio.loadProduct(s, { force: true })", s)
                st.wait_for_function("(s) => window.__studio.st.slug === s && document.querySelector('#page > section')", arg=s)
                st.evaluate("() => Promise.all([...document.querySelectorAll('#page img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })))")
                st.wait_for_function("() => document.querySelector('#audit-sum').textContent.trim() !== ''")
                job = st.evaluate(EXTRACT_JS)
                job["source"] = "스튜디오 기본값"
                jobs.append(job)
            ctx.close()

        print(f"{len(jobs)}개 상품 · {', '.join(f'{p} {WIDTH[p]}px' for p in platforms)} · 장당 ≤{a.max_h}px")
        for n, job in enumerate(jobs, 1):
            try:
                for pf, W, k, h, broken, d in render(ctx_factory, base, job, platforms, a.max_h, a.out):
                    warn = f"  ⚠ 깨진 이미지 {len(broken)}" if broken else ""
                    audit = f"  검수:{job['audit']}" if job.get("audit") and job["audit"] != "통과" else ""
                    print(f"[{n}/{len(jobs)}] {job['slug']}  {pf} {k}장 · {h:,}px{audit}{warn}")
                    if broken:
                        failed.append((job["slug"], f"깨진 이미지 {len(broken)}: {broken[0]}"))
            except Exception as e:  # 한 상품이 실패해도 나머지는 계속
                failed.append((job["slug"], str(e).splitlines()[0]))
                print(f"[{n}/{len(jobs)}] {job['slug']}  실패: {e}")
        br.close()
    srv.shutdown()

    print(f"\n출력: {a.out}")
    if failed:
        print("확인 필요:")
        for s, why in failed:
            print(f"  - {s}: {why}")
        sys.exit(1)


if __name__ == "__main__":
    main()
