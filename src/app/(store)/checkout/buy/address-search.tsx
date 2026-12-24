'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';

/**
 * 주소 검색 (2026-12-21, 사장님 요청) — 카카오(다음) 우편번호 서비스. 무료이고 키가 필요 없다.
 *
 * 우편번호와 도로명 주소는 검색 결과로만 채운다(읽기 전용). 우편번호는 국제 특송 라벨에 들어가므로
 * 칸은 남긴다. 상세 주소만 직접 입력한다.
 *
 * 스크립트는 버튼을 누를 때 처음 불러온다 — 주문서를 여는 모든 사람에게 외부 스크립트를 싣지 않는다.
 * 불러오지 못하면(차단·네트워크) 두 칸을 직접 입력할 수 있게 푼다. 서버 검증(`parseBuyForm`)은 그대로다.
 */
const SCRIPT_SRC = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

type PostcodeData = {
  zonecode: string;
  roadAddress: string;
  jibunAddress: string;
  userSelectedType: 'R' | 'J';
  bname: string;
  buildingName: string;
  apartment: 'Y' | 'N';
};
type DaumNs = { Postcode: new (opts: { oncomplete: (d: PostcodeData) => void }) => { open: () => void } };
declare global {
  interface Window {
    daum?: DaumNs;
  }
}

let loading: Promise<DaumNs> | null = null;
function loadPostcode(): Promise<DaumNs> {
  if (window.daum?.Postcode) return Promise.resolve(window.daum);
  loading ??= new Promise<DaumNs>((resolve, reject) => {
    const el = document.createElement('script');
    el.src = SCRIPT_SRC;
    el.async = true;
    el.onload = () => (window.daum?.Postcode ? resolve(window.daum) : reject(new Error('no postcode')));
    el.onerror = () => reject(new Error('load failed'));
    document.head.appendChild(el);
  }).catch((e) => {
    loading = null; // 다음 클릭에서 다시 시도
    throw e;
  });
  return loading;
}

/** 카카오 가이드의 참고항목: 도로명 주소일 때 법정동·공동주택 건물명을 괄호로 붙인다. */
export function formatAddress(d: PostcodeData): string {
  if (d.userSelectedType === 'J') return d.jibunAddress || d.roadAddress;
  const extra: string[] = [];
  if (d.bname && /[동로가]$/.test(d.bname)) extra.push(d.bname);
  if (d.buildingName && d.apartment === 'Y') extra.push(d.buildingName);
  const base = d.roadAddress || d.jibunAddress;
  return extra.length ? `${base} (${extra.join(', ')})` : base;
}

export function AddressSearch({
  defaults,
  errors,
}: {
  defaults: { postcode?: string; address1?: string; address2?: string };
  errors: { postcode?: string; address1?: string; address2?: string };
}) {
  const [postcode, setPostcode] = useState(defaults.postcode ?? '');
  const [address1, setAddress1] = useState(defaults.address1 ?? '');
  const [manual, setManual] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const detailRef = useRef<HTMLInputElement>(null);

  async function openSearch() {
    try {
      const daum = await loadPostcode();
      setLoadError(false);
      new daum.Postcode({
        oncomplete(d) {
          setPostcode(d.zonecode);
          setAddress1(formatAddress(d));
          // 팝업이 닫힌 뒤 상세 주소로 — 남은 입력이 그것뿐이다
          window.setTimeout(() => detailRef.current?.focus(), 0);
        },
      }).open();
    } catch {
      setLoadError(true);
      setManual(true);
    }
  }

  const readOnly = !manual;

  return (
    <>
      <div className="flex flex-col gap-2">
        <div className="flex items-end gap-3">
          <Field
            className="min-w-0 flex-1"
            label="우편번호"
            name="postcode"
            value={postcode}
            onChange={(e) => setPostcode(e.target.value)}
            readOnly={readOnly}
            onClick={readOnly ? openSearch : undefined}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            required
            error={errors.postcode}
          />
          <Button type="button" onClick={openSearch} className="shrink-0">
            주소 검색
          </Button>
        </div>
        {loadError && (
          <p role="alert" className="text-meta text-muted-text">
            주소 검색을 불러오지 못했습니다. 우편번호와 주소를 직접 입력해 주시기 바랍니다.
          </p>
        )}
      </div>
      <Field
        label="주소"
        name="address1"
        value={address1}
        onChange={(e) => setAddress1(e.target.value)}
        readOnly={readOnly}
        onClick={readOnly ? openSearch : undefined}
        placeholder={readOnly ? '주소 검색을 눌러 주소를 선택해 주시기 바랍니다' : undefined}
        autoComplete="address-line1"
        required
        error={errors.address1}
      />
      <Field
        ref={detailRef}
        label="상세 주소"
        name="address2"
        defaultValue={defaults.address2}
        placeholder="동·호수 등"
        autoComplete="address-line2"
        error={errors.address2}
      />
    </>
  );
}
