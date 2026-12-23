/**
 * 목록 카드에 쓸 수 있는 우리 착용 컷과, 그 컷을 놓는 간격 (운영자 결정 2026-12-23).
 *
 * 착용 컷은 한 장씩 보면 좋지만 목록에 나란히 놓이면 티가 난다 — 창문 위치·커튼·휴대폰이
 * 컷마다 조금씩 달라서다. 그래서 목록에는 **상반신이고, 휴대폰이 안 보이고, 방이 거의
 * 안 보이는 컷만** 쓰고, **한 줄에 한 장을 넘기지 않는다.** 나머지 컷은 상품 상세에서 쓴다.
 *
 * 허용 목록이다. 새 착용 컷은 여기 적기 전까지 목록에 나오지 않는다 — 셀카가 저절로 섞이는
 * 것보다 빠지는 편이 낫다. 이름은 `<상품>-<색상>-model-<번호>` (`modelCardImages` 파일 이름에서
 * `-card.webp` 를 뗀 것). 눈으로 골랐다.
 */
const ALLOWED = new Set([
  'alo-accolade-1-4-zip-pullover-women-athletic-heather-grey-model-4',
  'alo-accolade-1-4-zip-pullover-women-ivory-model-4',
  'alo-accolade-crew-neck-pullover-women-dark-ruby-model-4',
  'alo-accolade-full-zip-hoodie-women-athletic-heather-grey-model-4',
  'alo-airbrush-corset-full-zip-jacket-women-frosted-pearl-model-4',
  'alo-alo-softsculpt-precision-1-4-zip-long-sleeve-women-black-model-4',
  'alo-alosoft-1-2-zip-rapid-pullover-women-white-model-4',
  'arcteryx-alpha-sl-jacket-men-euphoria-black-model-4',
  'arcteryx-altira-cropped-jacket-women-black-model-4',
  'arcteryx-atom-hoody-women-black-model-2',
  'arcteryx-atom-sv-hoody-women-black-model-4',
  'arcteryx-clarkia-ar-insulated-hoody-women-black-model-3',
  'arcteryx-gamma-hoody-women-kasumi-model-3',
  'arcteryx-gamma-mx-hoody-women-arctic-silk-model-2',
  'arcteryx-gamma-mx-hoody-women-black-model-3',
  'arcteryx-naya-cropped-jacket-women-black-model-4',
  'arcteryx-thorium-jacket-women-kasumi-model-3',
  'canada-goose-langford-parka-men-classic-disc-limestone-model-4',
  'canada-goose-mystique-parka-women-black-model-4',
  'canada-goose-shelburne-parka-women-black-disc-north-star-white-model-1',
  'canada-goose-shelburne-parka-women-classic-disc-limestone-model-4',
  'lululemon-big-cozy-half-zip-women-pinecone-model-2',
  'lululemon-big-cozy-half-zip-women-pinecone-model-3',
  'lululemon-cross-chill-performance-jacket-women-light-ivory-model-3',
  'lululemon-define-cropped-hooded-jacket-nulu-black-model-4',
  'lululemon-define-jacket-nulu-black-model-1',
  'lululemon-define-jacket-nulu-white-model-3',
  'lululemon-polartec-200-series-fleece-half-zip-heathered-bleu-nuit-model-2',
  'lululemon-scuba-cropped-funnel-neck-half-zip-waffle-heathered-warm-ash-grey-model-1',
  'lululemon-wunder-puff-oversized-jacket-uptown-tan-model-4',
  'polo-cable-knit-cotton-crewneck-cardigan-women-carmel-pink-model-3',
  'polo-cable-knit-cotton-crewneck-cardigan-women-new-litchfield-blue-model-2',
  'polo-cable-knit-cotton-quarter-zip-sweater-women-hunter-navy-model-4',
  'polo-cable-knit-wool-cashmere-cardigan-women-cedar-heather-model-4',
  'polo-cable-knit-wool-cashmere-cardigan-women-flannel-grey-heather-model-2',
  'polo-cable-knit-wool-cashmere-polo-sweater-women-authentic-cream-model-1',
  'polo-cable-knit-wool-cashmere-polo-sweater-women-authentic-cream-model-2',
  'polo-cable-knit-wool-cashmere-polo-sweater-women-flannel-grey-heather-model-3',
  'polo-cable-wool-cashmere-half-zip-sweater-women-authentic-cream-model-4',
  'polo-polo-bear-wool-cashmere-sweater-women-gray-heather-model-4',
  'polo-relaxed-fit-cable-knit-sweater-jacket-men-dark-granite-heather-model-3',
]);

export function isListShot(src: string): boolean {
  return ALLOWED.has(src.replace(/^.*\//, '').replace(/-card\.webp$/, ''));
}

/** 테스트용 — 카탈로그에 없는 이름이 남아 있으면 알아차리게 한다 */
export const LIST_SHOTS: ReadonlySet<string> = ALLOWED;

/**
 * 착용 컷 사이의 최소 칸 수. 가장 넓은 그리드가 5열이고, 홈은 첫 상품이 네 칸을 차지해
 * 둘째 줄이 여섯 번째 다음 상품까지 간다 — 7칸을 띄우면 어느 폭에서도 한 줄에 한 장이다.
 */
export const MODEL_SHOT_GAP = 7;

/**
 * 순서가 정해진 카드 목록에서 착용 컷을 쓸 자리를 고른다.
 * 첫 칸은 공식 사진으로 둔다 — 홈에서는 그 자리가 가장 크다.
 */
export function modelShotSlots(cards: readonly { modelShot?: unknown }[]): Set<number> {
  const slots = new Set<number>();
  let last = -Infinity;
  cards.forEach((card, i) => {
    if (i === 0 || !card.modelShot || i - last < MODEL_SHOT_GAP) return;
    slots.add(i);
    last = i;
  });
  return slots;
}
