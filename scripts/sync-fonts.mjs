/**
 * Pretendard Variable(동적 서브셋)을 node_modules에서 public/fonts로 복사한다.
 * postinstall에서 자동 실행되며, public/fonts는 gitignore 대상이다.
 *
 * 동적 서브셋을 쓰는 이유: 전체 variable woff2는 2.0MB지만,
 * 92개 유니코드 범위로 쪼갠 서브셋은 브라우저가 실제 쓰는 범위만 내려받는다.
 *
 * 그 위에 화면에 쓰는 글자만 담은 한 파일(`assets/fonts/`, `subset-font.py` 가 만들고 커밋한다)을 얹는다.
 * 대부분의 화면은 그 파일 하나만 받고, 거기 없는 글자만 조각에서 나온다 (2026-12-24).
 *
 * /fonts 는 1년 캐시다(netlify.toml). 내용이 바뀌면 주소도 바뀌어야 하므로 한 파일은 이름에 해시를,
 * 조각은 경로에 패키지 버전을 넣는다. **pretendard-jp 는 경로에 버전이 없다 — 올릴 때 같이 넣을 것.**
 */
import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

// 경로에 한글이 포함되므로 URL.pathname 대신 fileURLToPath를 쓴다
const root = fileURLToPath(new URL('..', import.meta.url));
const src = join(root, 'node_modules/pretendard/dist/web/variable');
const dest = join(root, 'public/fonts/pretendard');

if (!existsSync(src)) {
  console.error('pretendard 패키지를 찾을 수 없습니다. npm install을 먼저 실행하세요.');
  process.exit(1);
}

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });

const { version } = JSON.parse(await readFile(join(root, 'node_modules/pretendard/package.json'), 'utf8'));
await cp(join(src, 'woff2-dynamic-subset'), join(dest, version), { recursive: true });

/*
 * 한 파일 서브셋. 범위가 겹치면 **나중에 선언한 쪽이 이긴다** — 그래서 조각 뒤에 붙인다.
 * font-weight 는 조각과 똑같이 적어야 한다. 다르면 브라우저가 다른 서체로 묶어서, 여기 없는 글자가
 * 조각이 아니라 시스템 서체로 떨어진다 (파일 안의 실제 굵기는 400~700 이다).
 * 패키지 버전이 달라졌으면 쓰지 않는다 — 두 버전의 글자가 한 줄에 섞이는 것보다 조각만 쓰는 편이 낫다.
 */
const subset = JSON.parse(await readFile(join(root, 'assets/fonts/ricky.json'), 'utf8'));
let subsetCss = '';
if (subset.pretendard === version) {
  await cp(join(root, 'assets/fonts', subset.file), join(dest, subset.file));
  subsetCss = `
/* 화면에 쓰는 글자를 담은 한 파일 — 조각보다 뒤에 있어야 한다 */
@font-face {
	font-family: 'Pretendard Variable';
	font-style: normal;
	font-display: swap;
	font-weight: 45 920;
	src: url(/fonts/pretendard/${subset.file}) format('woff2-variations');
	unicode-range: ${subset.unicodeRange};
}
`;
} else {
  console.warn(`글꼴 서브셋이 pretendard ${subset.pretendard} 기준입니다(설치된 것은 ${version}). npm run fonts:subset 을 다시 실행하세요.`);
}

// @font-face 선언은 src/app/fonts.css로 내보내 Next 번들러가 처리하게 한다.
// (public에 두고 <link>로 부르면 @next/next/no-css-tags 경고가 난다)
// CSS는 커밋 대상, woff2 바이너리는 gitignore 대상이다.
const css = await readFile(join(src, 'pretendardvariable-dynamic-subset.css'), 'utf8');
await writeFile(
  join(root, 'src/app/fonts.css'),
  '/* 생성 파일 — 직접 수정하지 말 것. `npm run fonts:sync`로 재생성한다. */\n' +
    css.replaceAll('./woff2-dynamic-subset/', `/fonts/pretendard/${version}/`) +
    subsetCss,
);

console.log('Pretendard Variable → public/fonts/pretendard + src/app/fonts.css');

/*
 * Pretendard JP — 일본어 페이지(`/ja`) 전용 (2026-11-10).
 * Pretendard 에는 가나가 없고 한자는 한국식 자형이라, 일본어를 그대로 두면 가나만 시스템 서체로
 * 떨어져 한 줄에 서체가 둘 섞인다. 같은 디자인의 JP 판을 `/ja` 레이아웃에서만 불러온다 —
 * 한국어 화면은 이 파일을 내려받지 않는다.
 */
const jpSrc = join(root, 'node_modules/pretendard-jp/dist/web/variable');
const jpDest = join(root, 'public/fonts/pretendard-jp');
if (existsSync(jpSrc)) {
  await rm(jpDest, { recursive: true, force: true });
  await mkdir(jpDest, { recursive: true });
  await cp(join(jpSrc, 'woff2-dynamic-subset'), join(jpDest, 'woff2-dynamic-subset'), { recursive: true });
  const jpCss = await readFile(join(jpSrc, 'pretendardvariable-jp-dynamic-subset.css'), 'utf8');
  await writeFile(
    join(root, 'src/app/fonts-jp.css'),
    '/* 생성 파일 — 직접 수정하지 말 것. `npm run fonts:sync`로 재생성한다. */\n' +
      jpCss.replaceAll('./woff2-dynamic-subset/', '/fonts/pretendard-jp/woff2-dynamic-subset/'),
  );
  console.log('Pretendard JP Variable → public/fonts/pretendard-jp + src/app/fonts-jp.css');
}
