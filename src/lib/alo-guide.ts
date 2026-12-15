/**
 * 알로 상품 상세의 핏 가이드(기장·라이즈)와 원단 비교.
 *
 * 원본: aloyoga.com/en-ca 레깅스 상품 페이지의 THE FIT · COMPARE FABRICS 섹션을 운영자가 저장한
 * 화면(2026-12-14). 문구는 그 화면을 옮긴 것이고 숫자는 화면 그대로다(인치 → cm 는 화면에서 환산).
 *
 * 사진은 같은 섹션의 공식 컷을 쓴다. 파일이 아직 없으면 `image` 를 비워 두고 글만 보인다 —
 * 다른 상품의 사진으로 채우지 않는다.
 */
import type { CatalogProduct } from '@/lib/catalog';

export type AloFitCard = { name: string; text: string; image?: string };

export const ALO_LENGTHS: { model: string; cards: AloFitCard[] } = {
  model: '모델 키 178cm(5\'10") · XS 착용',
  cards: [
    { name: 'FULL LENGTH', text: '인심 71cm (28")' },
    { name: '7/8', text: '인심 61cm (24")' },
    { name: 'CAPRI', text: '인심 41–53cm (16–21")' },
  ],
};

export const ALO_RISES: { model: string; cards: AloFitCard[] } = {
  model: '모델 키 178cm(5\'10") · S 착용',
  cards: [
    { name: 'HIGH-RISE', text: '허리에 오도록 디자인했습니다. 배꼽 위로 올라옵니다.' },
    { name: 'MID-RISE', text: '골반에 오도록 디자인했습니다. 배꼽 아래에 걸칩니다.' },
    { name: 'LOW-RISE', text: '골반 아래쪽에 낮게 걸치도록 디자인했습니다.' },
  ],
};

export type AloFabric = {
  key: 'softsculpt' | 'airlift' | 'airbrush' | 'alosoft';
  name: string;
  look: string;
  feel: string[];
  fit: string;
  where: string;
  image?: string;
};

export const ALO_FABRICS: AloFabric[] = [
  {
    key: 'softsculpt',
    name: 'ALO SOFTSCULPT',
    look: '은은한 광택이 도는 부드러운 원단으로, 자연스럽게 통기됩니다.',
    feel: ['아주 부드러운 촉감', '중간 압박', '자연스러운 통기성'],
    fit: '중간 압박 — 최대한 덮어 주면서도 입은 느낌은 최소로',
    where: '고강도 운동부터 느긋한 휴식까지, 그 사이 모든 순간',
  },
  {
    key: 'airlift',
    name: 'AIRLIFT',
    look: '은은한 광택에 매끈하게 몸매를 잡아 줍니다.',
    feel: ['매끈한 촉감', '강한 압박', '몸매를 잡아 주는 핏'],
    fit: '강한 압박 — 몸에 꼭 맞는 핏',
    where: '땀 흘리는 운동, 바쁜 하루, 휴식과 회복',
  },
  {
    key: 'airbrush',
    name: 'AIRBRUSH',
    look: '매트하게 마감한 부드럽고 신축성 있는 원단입니다.',
    feel: ['면처럼 부드러운 촉감', '중간 압박', '4방향 스트레치'],
    fit: '중간 압박 — 운동할 때 받쳐 주는 핏',
    where: '커피 사러 갈 때, 요가 수업, 공항 라운지',
  },
  {
    key: 'alosoft',
    name: 'ALOSOFT',
    look: '기모 마감의 버터처럼 부드럽고 가벼운 원단입니다.',
    feel: ['버터처럼 부드러운 촉감', '최소 압박', '가벼움'],
    fit: '가볍고 편안한 압박',
    where: '핫 필라테스, HIIT 수업, 볼일 보러 나갈 때',
  },
];

/** 상품 이름으로 원단을 고른다. 네 원단이 아니면 null — 원단 비교를 싣지 않는다. */
export function aloFabricOf(p: CatalogProduct): AloFabric['key'] | null {
  if (p.brandSlug !== 'alo') return null;
  for (const f of ALO_FABRICS) if (p.slug.includes(f.key)) return f.key;
  return null;
}

/** 기장·라이즈 가이드는 레깅스에만 싣는다 — 원본 섹션이 레깅스 상품에만 있다. */
export function aloShowsFit(p: CatalogProduct): boolean {
  return p.brandSlug === 'alo' && /legging/.test(p.slug);
}
