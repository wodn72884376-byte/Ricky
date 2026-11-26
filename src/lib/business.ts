/**
 * 사업자 정보 — 푸터·이용약관·개인정보처리방침이 함께 쓴다. 한 곳에서만 고친다.
 *
 * 출처(2026-11-07 운영자 제공):
 *   - City of Calgary Business Licence BL308058 (2026-08-26 ~ 2027-08-25)
 *     RETAIL DEALER - PREMISES (MAIL ORDER) — '소매상'으로 등록돼 있다 (PROJECT.md §3.1 과 맞다)
 *   - Alberta Corporate Registry 통지서(2026-08-24): 등록번호 TN28464170, CRA Business Number 757639778
 *
 * 면허 만료일이 있다. 갱신하면 여기 날짜를 고친다.
 */
export const BUSINESS = {
  name: 'SMILE RICKY',
  nameKo: '스마일리키',
  owner: '김재우',
  ownerEn: 'KIM, JAEWOO',
  address: '#203, 3508 8 Ave SW, Calgary, AB T3C 0E9, Canada',
  addressKo: '캐나다 알버타주 캘거리 8 Ave SW 3508, #203 (T3C 0E9)',
  /** 캐나다 국세청(CRA) 사업자번호 */
  businessNumber: '757639778',
  /** 알버타주 상호 등록번호 */
  albertaRegistration: 'TN28464170',
  /** 캘거리시 사업자 면허 */
  cityLicence: 'BL308058',
  licenceExpires: '2027-08-25',
  /**
   * TODO(business): 고객 연락용 이메일·전화. 전자상거래법상 통신판매 사업자 표시 항목이다.
   * 운영자가 정하기 전까지 null — 화면은 1:1 문의로 안내한다. 개인 이메일을 임의로 넣지 않는다.
   */
  email: null as string | null,
  phone: null as string | null,
} as const;
