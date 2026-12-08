/**
 * 법인 재무분석 리포트 신청 및 방문 브리핑 서비스 환경 설정
 * 운영 도메인: https://report.mycard.co.kr
 * -----------------------------------------------------------------------------
 * 아래 SUPABASE_URL과 SUPABASE_ANON_KEY에 프로젝트 값을 입력하고
 * supabase-schema.sql을 Supabase SQL Editor에서 실행하면
 * 별도 빌드 없이 index.html 및 admin.html이 즉시 Supabase DB·Storage와 연동됩니다.
 */

window.APP_CONFIG = {
  // 운영 도메인
  SITE_URL: 'https://report.mycard.co.kr',

  // 사업자등록증 저장용 Supabase 비공개 Storage 버킷명
  STORAGE_BUCKET: 'biz-licenses',

  // 업로드 허용 파일 최대 용량 (10MB)
  MAX_UPLOAD_MB: 10,

  // [필수 입력] Supabase 프로젝트 URL 및 공개 Publishable/Anon Key
  SUPABASE_URL: 'https://dgubjkilgnyjyekesyry.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_QXGaHu24oDKFvt1uuJnlIQ_jtAX-ZIk',

  // DB 미연결 또는 오류 시 화면이 깨지지 않도록 표시되는 기본값
  DEFAULT_REPORT_SETTINGS: {
    id: 1,
    service_title: '100p 내외 법인 정밀 진단 리포트 · 무료 방문 브리핑',
    service_subtitle:
      '은행·신용평가기관 등 외부에서는 대표님의 법인을 어떻게 보고 있을까요? 13개 핵심 영역 분석 리포트를 제작해 직접 방문 브리핑해 드립니다.',
    briefing_notice:
      '설립 1년 이상 법인 대상 · 대표자 성함·휴대전화·사업자등록증 접수 · 1차 순수 진단 브리핑(일방적 가입 강요 없음)',
    manager_name: '김지훈 팀장',
    manager_phone: '010-4558-1663',
    manager_email: 'gfc.manager@samsunglife.com',
    office_address: '06620 서울특별시 서초구 서초대로74길 11(서초동) 삼성생명 · 남산법인지점',
  },
};

/**
 * Supabase 설정 완료 여부 판별 및 클라이언트 생성 헬퍼
 */
window.createAppSupabaseClient = function () {
  const cfg = window.APP_CONFIG || {};
  const url = (cfg.SUPABASE_URL || '').trim();
  const key = (cfg.SUPABASE_ANON_KEY || '').trim();
  const isConfigured =
    Boolean(url) &&
    Boolean(key) &&
    !url.includes('YOUR_PROJECT_ID') &&
    !key.includes('YOUR_SUPABASE_ANON_KEY') &&
    typeof window.supabase !== 'undefined' &&
    typeof window.supabase.createClient === 'function';

  if (!isConfigured) {
    return { client: null, isConfigured: false };
  }
  return {
    client: window.supabase.createClient(url, key),
    isConfigured: true,
  };
};
