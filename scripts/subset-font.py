#!/usr/bin/env python3
"""화면에 실제로 쓰는 글자만 담은 Pretendard 한 파일을 만든다 → assets/fonts/ (커밋 대상).

    npm run fonts:subset      # fonttools, brotli 가 필요하다 (pip install fonttools brotli)

왜: 유니코드 조각 92개 가운데 한 화면이 14~18개(367~449KB)를 받았다. 같은 글자를 한 파일로 묶고
쓰지 않는 굵기를 빼면 약 140KB 다 (2026-12-24).

**이 파일에 없는 글자는 깨지지 않는다.** `sync-fonts.mjs` 가 조각을 그대로 두고 이 파일을 그 위에
얹는다 — 새 상품명이나 고객이 쓴 드문 글자는 같은 Pretendard 의 조각에서 나온다. 그래서 문구를
고칠 때마다 다시 만들 필요는 없다. 새 문구가 많이 쌓였을 때 돌리면 받는 조각이 줄어든다.

파일 이름에 내용 해시가 있어 브라우저가 1년 동안 다시 묻지 않아도 된다 (netlify.toml).
"""
import hashlib, json, re, subprocess, sys, tempfile
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
PKG = ROOT / 'node_modules/pretendard'
SRC = PKG / 'dist/web/variable/woff2/PretendardVariable.woff2'
OUT = ROOT / 'assets/fonts'

# 화면은 400·500·600·700 만 쓴다 (DESIGN.md §3)
WEIGHTS = 'wght=400:700'
# 문장부호·기호. 라틴은 이름과 주소에 어떤 글자든 올 수 있어 통째로 넣는다
ALWAYS = set(range(0x20, 0x7F)) | set(range(0xA0, 0x180)) | {ord(c) for c in '₩–—‘’“”…•™×←→↑↓'}


def used_chars() -> set[int]:
    chars: set[int] = set()
    for f in (ROOT / 'src').rglob('*.ts*'):
        # /ja 는 Pretendard JP 를 쓴다
        if '.test.' in f.name or f.is_relative_to(ROOT / 'src/app/ja') or f.is_relative_to(ROOT / 'src/app/dev'):
            continue
        text = f.read_text(encoding='utf8')
        text = re.sub(r'/\*.*?\*/', '', text, flags=re.S)  # 주석은 화면에 나오지 않는다
        text = re.sub(r'(?m)(?<![:"\'])//.*$', '', text)
        chars |= {ord(c) for c in text}
    return chars


def ranges(cps: list[int]) -> str:
    out, i = [], 0
    while i < len(cps):
        j = i
        while j + 1 < len(cps) and cps[j + 1] == cps[j] + 1:
            j += 1
        out.append(f'U+{cps[i]:x}' if i == j else f'U+{cps[i]:x}-{cps[j]:x}')
        i = j + 1
    return ', '.join(out)


def run(*args: str) -> None:
    subprocess.run([sys.executable, '-m', *args], check=True)


with tempfile.TemporaryDirectory() as tmp:
    inst, uni, sub = Path(tmp, 'inst.ttf'), Path(tmp, 'u.txt'), Path(tmp, 'sub.woff2')
    uni.write_text(','.join(f'U+{c:X}' for c in sorted(used_chars() | ALWAYS)))
    run('fontTools.varLib.instancer', str(SRC), WEIGHTS, '-o', str(inst), '-q')
    run('fontTools.subset', str(inst), f'--unicodes-file={uni}', '--flavor=woff2',
        '--layout-features+=tnum', f'--output-file={sub}')  # tnum: 금액 자릿수 정렬
    data = sub.read_bytes()
    # 범위는 넣으려던 글자가 아니라 **실제로 담긴 글자**에서 뽑는다
    cps = sorted(TTFont(sub).getBestCmap())

OUT.mkdir(parents=True, exist_ok=True)
for old in OUT.glob('ricky-*.woff2'):
    old.unlink()
name = f'ricky-{hashlib.sha256(data).hexdigest()[:10]}.woff2'
(OUT / name).write_bytes(data)
(OUT / 'ricky.json').write_text(json.dumps({
    'file': name,
    'pretendard': json.loads((PKG / 'package.json').read_text())['version'],
    'unicodeRange': ranges(cps),
}, indent=2) + '\n')
print(f'{name}  글자 {len(cps)}개  {len(data) / 1024:.0f}KB')
