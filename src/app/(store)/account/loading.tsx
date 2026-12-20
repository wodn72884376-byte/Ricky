import { AccountSkeleton } from '@/components/store/account-skeleton';

/** 계정 안에서 화면을 옮길 때(`내 정보` → `주문 내역`)의 자리. 첫 진입은 `layout.tsx` 의 Suspense 가 맡는다 */
export default function Loading() {
  return <AccountSkeleton />;
}
