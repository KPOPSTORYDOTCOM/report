/**
 * 법인 재무진단 리포트 신청 랜딩페이지 스크립트 (index.html)
 * 운영 도메인: https://report.mycard.co.kr
 * - Supabase DB 실시간 연동 (report_settings, report_requests)
 * - Supabase Storage 비공개 버킷(biz-licenses) 사업자등록증 안전 업로드
 * - DB 미설정/오류 시 config.js 기본값 자동 Fallback
 * - 13개 목차 카테고리 필터링, 설립 1년 이상 법인 검증, 파일 드래그&드롭 미리보기
 */

(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const STORAGE_BUCKET = cfg.STORAGE_BUCKET || 'biz-licenses';
  const MAX_UPLOAD_MB = Number(cfg.MAX_UPLOAD_MB) || 10;
  const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;

  const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'pdf'];
  const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf',
  ];

  const { client: supabaseClient, isConfigured } = window.createAppSupabaseClient
    ? window.createAppSupabaseClient()
    : { client: null, isConfigured: false };

  let currentSettings = Object.assign({}, cfg.DEFAULT_REPORT_SETTINGS);
  let selectedFile = null;
  let previewObjectUrl = null;

  /* ---------- Utilities ---------- */
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function cleanDigits(str) {
    return String(str || '').replace(/[^0-9]/g, '');
  }

  function formatKoreanPhone(value) {
    const digits = cleanDigits(value).slice(0, 11);
    if (digits.startsWith('02')) {
      if (digits.length <= 2) return digits;
      if (digits.length <= 5) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
      if (digits.length <= 9) return `${digits.slice(0, 2)}-${digits.slice(2, 5)}-${digits.slice(5)}`;
      return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}`;
    }
    if (digits.length <= 3) return digits;
    if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
    if (digits.length === 10) return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
    return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7, 11)}`;
  }

  function formatFileSize(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function getFileExtension(filename) {
    const parts = String(filename || '').toLowerCase().split('.');
    return parts.length > 1 ? parts.pop() : '';
  }

  function buildSafeStoragePath(ext) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const rand = Math.random().toString(36).slice(2, 10);
    const safeExt = ALLOWED_EXTENSIONS.includes(ext) ? ext : 'bin';
    return `${yyyy}/${mm}/${Date.now()}_${rand}.${safeExt}`;
  }

  function resolveContentType(file, ext) {
    if (file.type && ALLOWED_MIME_TYPES.includes(file.type)) {
      return file.type;
    }
    const map = {
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      png: 'image/png',
      webp: 'image/webp',
      heic: 'image/heic',
      heif: 'image/heif',
      pdf: 'application/pdf',
    };
    return map[ext] || 'application/octet-stream';
  }

  /* ---------- Modal Control ---------- */
  function openModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.remove('open');
    if (!document.querySelector('.modal-backdrop.open')) {
      document.body.style.overflow = '';
    }
  }

  function bindModals() {
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop.id);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => closeModal(m.id));
      }
    });

    const openPrivacyBtn = document.getElementById('openPrivacyModalBtn');
    const footerPrivacyBtn = document.getElementById('footerPrivacyBtn');
    const footerTermsBtn = document.getElementById('footerTermsBtn');
    const agreeCloseBtn = document.getElementById('agreeAndClosePrivacyBtn');

    if (openPrivacyBtn) openPrivacyBtn.addEventListener('click', () => openModal('privacyModal'));
    if (footerPrivacyBtn) footerPrivacyBtn.addEventListener('click', () => openModal('privacyModal'));
    if (footerTermsBtn) footerTermsBtn.addEventListener('click', () => openModal('termsModal'));

    if (agreeCloseBtn) {
      agreeCloseBtn.addEventListener('click', () => {
        const cb = document.getElementById('privacyAgree');
        if (cb) cb.checked = true;
        closeModal('privacyModal');
      });
    }
  }

  /* ---------- Header & Mobile Drawer ---------- */
  function bindNavigation() {
    const header = document.getElementById('siteHeader');
    const hamburger = document.getElementById('hamburgerBtn');
    const drawer = document.getElementById('mobileDrawer');

    window.addEventListener(
      'scroll',
      () => {
        if (!header) return;
        header.classList.toggle('scrolled', window.scrollY > 16);
      },
      { passive: true }
    );

    function setDrawer(open) {
      if (!hamburger || !drawer) return;
      hamburger.setAttribute('aria-expanded', String(open));
      drawer.setAttribute('aria-hidden', String(!open));
      drawer.classList.toggle('open', open);
    }

    if (hamburger && drawer) {
      hamburger.addEventListener('click', () => {
        setDrawer(!drawer.classList.contains('open'));
      });
      drawer.querySelectorAll('a').forEach((link) => {
        link.addEventListener('click', () => setDrawer(false));
      });
    }
  }

  /* ---------- TOC Category Filter ---------- */
  function bindTocFilter() {
    const chips = document.querySelectorAll('#tocFilterChips [data-toc-filter]');
    const items = document.querySelectorAll('#tocGrid .toc-item');
    if (!chips.length || !items.length) return;

    chips.forEach((chip) => {
      chip.addEventListener('click', () => {
        const filter = chip.getAttribute('data-toc-filter');
        chips.forEach((c) => {
          const active = c === chip;
          c.classList.toggle('active', active);
          c.setAttribute('aria-selected', String(active));
        });

        items.forEach((item) => {
          const cat = item.getAttribute('data-toc-cat');
          const show = filter === 'all' || cat === filter;
          item.classList.toggle('hidden-by-filter', !show);
        });
      });
    });
  }

  /* ---------- FAQ Accordion ---------- */
  function bindFaqAccordion() {
    const items = document.querySelectorAll('#faqList .faq-item');
    items.forEach((item) => {
      const btn = item.querySelector('.faq-question');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const willOpen = !item.classList.contains('open');
        items.forEach((other) => {
          other.classList.remove('open');
          const otherBtn = other.querySelector('.faq-question');
          if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
        });
        if (willOpen) {
          item.classList.add('open');
          btn.setAttribute('aria-expanded', 'true');
        }
      });
    });
  }

  /* ---------- Render Dynamic Settings ---------- */
  function renderReportSettings(settings) {
    currentSettings = Object.assign({}, cfg.DEFAULT_REPORT_SETTINGS, settings || {});
    const telDigits = cleanDigits(currentSettings.manager_phone || '01045581663');
    const telHref = `tel:${telDigits}`;
    const formattedPhone = formatKoreanPhone(currentSettings.manager_phone || '010-4558-1663');
    const email = (currentSettings.manager_email || 'gfc.manager@samsunglife.com').trim();
    const mailHref = `mailto:${email}`;

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    const normalizedTitle = String(currentSettings.service_title || '').replace(/^107p\b/, '100p 내외');
    const normalizedSubtitle = String(currentSettings.service_subtitle || '').replace('우리 법인을 어떻게', '대표님의 법인을 어떻게');
    const normalizedNotice = String(currentSettings.briefing_notice || '')
      .replace('사업자등록증 업로드만으로 간편 신청', '대표자 성함·휴대전화·사업자등록증 접수')
      .replace('분석 전산 활용 외 보험 상품 권유 일절 없음', '1차 순수 진단 브리핑(일방적 가입 강요 없음)');

    setText('serviceTitleDisplay', normalizedTitle);
    setText('serviceSubtitleDisplay', normalizedSubtitle);
    setText('briefingNoticeDisplay', normalizedNotice);
    setText('managerDisplay', `${currentSettings.manager_name} · ${formattedPhone}`);
    setText('footerManagerName', currentSettings.manager_name);
    setText('footerOfficeAddress', currentSettings.office_address);
    setText(
      'privacyCollector',
      `삼성생명 남산법인지점 / 담당: ${currentSettings.manager_name} (${formattedPhone} · ${email})`
    );
    setText('termsContactText', `${currentSettings.manager_name} · ${formattedPhone} · ${email}`);

    const managerPhoneLink = document.getElementById('managerPhoneLink');
    const managerEmailLink = document.getElementById('managerEmailLink');
    const managerMailBtn = document.getElementById('managerMailBtn');
    const footerPhone = document.getElementById('footerManagerPhone');
    const footerEmail = document.getElementById('footerManagerEmail');
    const floatingPhone = document.getElementById('floatingPhoneLink');
    const successPhoneBtn = document.getElementById('successPhoneBtn');

    if (managerPhoneLink) managerPhoneLink.setAttribute('href', telHref);
    if (managerEmailLink) {
      managerEmailLink.textContent = email;
      managerEmailLink.setAttribute('href', mailHref);
    }
    if (managerMailBtn) managerMailBtn.setAttribute('href', mailHref);
    if (footerPhone) {
      footerPhone.textContent = formattedPhone;
      footerPhone.setAttribute('href', telHref);
    }
    if (footerEmail) {
      footerEmail.textContent = email;
      footerEmail.setAttribute('href', mailHref);
    }
    if (floatingPhone) floatingPhone.setAttribute('href', telHref);
    if (successPhoneBtn) {
      successPhoneBtn.setAttribute('href', telHref);
      successPhoneBtn.textContent = `${currentSettings.manager_name}에게 바로 문의하기 (${formattedPhone})`;
    }
  }

  async function loadSettingsFromDB() {
    renderReportSettings(cfg.DEFAULT_REPORT_SETTINGS);
    if (!isConfigured || !supabaseClient) return;

    try {
      const { data, error } = await supabaseClient
        .from('report_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        renderReportSettings(data);
      }
    } catch (err) {
      console.warn('[REPORT] Supabase 설정 로드 오류 — 기본값 사용:', err);
    }
  }

  /* ---------- Business License File Upload UI ---------- */
  function showFormError(msg) {
    const errBox = document.getElementById('formError');
    if (!errBox) return;
    if (!msg) {
      errBox.textContent = '';
      errBox.classList.remove('show');
      return;
    }
    errBox.textContent = msg;
    errBox.classList.add('show');
    errBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function clearSelectedFile() {
    selectedFile = null;
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }

    const input = document.getElementById('licenseFileInput');
    const dropzone = document.getElementById('uploadDropzone');
    const thumb = document.getElementById('uploadThumb');
    const pdfBadge = document.getElementById('uploadPdfBadge');
    const fileNameEl = document.getElementById('uploadFileName');
    const fileSizeEl = document.getElementById('uploadFileSize');

    if (input) input.value = '';
    if (dropzone) dropzone.classList.remove('has-file', 'dragover');
    if (thumb) {
      thumb.src = '';
      thumb.style.display = 'none';
    }
    if (pdfBadge) pdfBadge.style.display = 'none';
    if (fileNameEl) fileNameEl.textContent = '';
    if (fileSizeEl) fileSizeEl.textContent = '';
  }

  function validateAndSetFile(file) {
    showFormError('');
    if (!file) {
      clearSelectedFile();
      return false;
    }

    const ext = getFileExtension(file.name);
    const mimeOk = !file.type || ALLOWED_MIME_TYPES.includes(file.type);
    const extOk = ALLOWED_EXTENSIONS.includes(ext);

    if (!extOk || !mimeOk) {
      clearSelectedFile();
      showFormError('사업자등록증은 JPG, PNG, WEBP, HEIC 이미지 또는 PDF 파일만 업로드할 수 있습니다.');
      return false;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      clearSelectedFile();
      showFormError(`파일 용량은 최대 ${MAX_UPLOAD_MB}MB 이하만 업로드할 수 있습니다. (현재 ${formatFileSize(file.size)})`);
      return false;
    }

    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }

    selectedFile = file;

    const dropzone = document.getElementById('uploadDropzone');
    const thumb = document.getElementById('uploadThumb');
    const pdfBadge = document.getElementById('uploadPdfBadge');
    const fileNameEl = document.getElementById('uploadFileName');
    const fileSizeEl = document.getElementById('uploadFileSize');

    if (dropzone) dropzone.classList.add('has-file');
    if (fileNameEl) fileNameEl.textContent = file.name;
    if (fileSizeEl) fileSizeEl.textContent = `${formatFileSize(file.size)} · 업로드 준비 완료`;

    const isPdf = ext === 'pdf' || file.type === 'application/pdf';
    if (isPdf) {
      if (thumb) thumb.style.display = 'none';
      if (pdfBadge) pdfBadge.style.display = 'flex';
    } else {
      if (pdfBadge) pdfBadge.style.display = 'none';
      if (thumb) {
        previewObjectUrl = URL.createObjectURL(file);
        thumb.src = previewObjectUrl;
        thumb.style.display = 'block';
      }
    }

    return true;
  }

  function bindFileUpload() {
    const dropzone = document.getElementById('uploadDropzone');
    const input = document.getElementById('licenseFileInput');
    const removeBtn = document.getElementById('removeFileBtn');

    if (!dropzone || !input) return;

    input.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      validateAndSetFile(file);
    });

    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('dragover');
      });
    });

    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('dragover');
      });
    });

    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (file) validateAndSetFile(file);
    });

    if (removeBtn) {
      removeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        clearSelectedFile();
        input.click();
      });
    }
  }

  /* ---------- Application Form Submission ---------- */
  function bindApplicationForm() {
    const form = document.getElementById('reportApplicationForm');
    const phoneInput = document.getElementById('ceoPhone');
    const submitBtn = document.getElementById('submitReportBtn');
    const ageRadios = document.querySelectorAll('input[name="corpAge"]');
    const eligibilityAlert = document.getElementById('eligibilityAlert');

    // Radio card visual state + 1년 이상 법인 안내
    function updateEligibilityUI() {
      const selected = document.querySelector('input[name="corpAge"]:checked')?.value || 'over1year';
      ageRadios.forEach((r) => {
        const card = r.closest('.radio-card');
        if (card) card.classList.toggle('selected', r.checked);
      });

      if (!eligibilityAlert) return;
      if (selected === 'under1year') {
        eligibilityAlert.textContent =
          '죄송합니다. 100p 내외 정밀 재무·가치평가 리포트는 최소 1개 사업연도 결산 재무제표가 있는 설립 1년 이상 법인사업자만 산출 가능합니다.';
        eligibilityAlert.className = 'eligibility-alert blocked';
      } else {
        eligibilityAlert.textContent = '';
        eligibilityAlert.className = 'eligibility-alert';
      }
    }

    ageRadios.forEach((radio) => radio.addEventListener('change', updateEligibilityUI));
    updateEligibilityUI();

    // Interest topic chips fallback toggle for older browsers without :has()
    document.querySelectorAll('#interestTopicGrid .topic-chip input').forEach((cb) => {
      cb.addEventListener('change', () => {
        cb.closest('.topic-chip')?.classList.toggle('checked', cb.checked);
      });
    });

    if (phoneInput) {
      phoneInput.addEventListener('input', (e) => {
        e.target.value = formatKoreanPhone(e.target.value);
      });
    }

    if (!form) return;

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      showFormError('');

      const corpAgeVal = document.querySelector('input[name="corpAge"]:checked')?.value || 'over1year';
      const companyName = (document.getElementById('companyName')?.value || '').trim();
      const ceoName = (document.getElementById('ceoName')?.value || '').trim();
      const phone = formatKoreanPhone(document.getElementById('ceoPhone')?.value || '');
      const phoneDigits = cleanDigits(phone);
      const briefingRegion = (document.getElementById('briefingRegion')?.value || '').trim();
      const preferredTime = (document.getElementById('preferredTime')?.value || '').trim();
      const privacyAgreed = Boolean(document.getElementById('privacyAgree')?.checked);
      const systemAck = Boolean(document.getElementById('systemConsentAck')?.checked);

      const interestTopics = Array.from(
        document.querySelectorAll('#interestTopicGrid input:checked')
      )
        .map((cb) => cb.value)
        .join(', ');

      if (corpAgeVal !== 'over1year') {
        updateEligibilityUI();
        showFormError('본 100p 내외 정밀 진단 리포트는 결산 재무제표를 보유한 설립 1년 이상 법인사업자만 신청 가능합니다.');
        return;
      }

      if (companyName.length < 2) {
        showFormError('법인명을 2자 이상 정확히 입력해 주세요.');
        document.getElementById('companyName')?.focus();
        return;
      }

      if (ceoName.length < 2) {
        showFormError('대표자 성함을 2자 이상 정확히 입력해 주세요.');
        document.getElementById('ceoName')?.focus();
        return;
      }

      if (!/^01[016789][0-9]{7,8}$/.test(phoneDigits)) {
        showFormError('대표자 휴대전화 번호를 정확히 입력해 주세요. (예: 010-1234-5678)');
        document.getElementById('ceoPhone')?.focus();
        return;
      }

      if (!selectedFile) {
        showFormError('사업자등록증 파일(이미지 또는 PDF)을 업로드해 주세요.');
        document.getElementById('uploadDropzone')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }

      if (!briefingRegion) {
        showFormError('방문 브리핑 희망 지역을 선택해 주세요.');
        document.getElementById('briefingRegion')?.focus();
        return;
      }

      if (!privacyAgreed) {
        showFormError('필수 개인정보 및 사업자등록증 수집·이용에 동의해 주세요.');
        document.getElementById('privacyAgree')?.focus();
        return;
      }

      if (!systemAck) {
        showFormError('삼성생명 분석 전산 동의 알림톡 발송 안내 확인에 체크해 주세요.');
        document.getElementById('systemConsentAck')?.focus();
        return;
      }

      const originalBtnText = submitBtn ? submitBtn.textContent : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '사업자등록증 안전 전송 중...';
      }

      try {
        const ext = getFileExtension(selectedFile.name);
        const contentType = resolveContentType(selectedFile, ext);
        const storagePath = buildSafeStoragePath(ext);

        const payload = {
          company_name: companyName,
          ceo_name: ceoName,
          phone: phone,
          corp_age_confirmed: true,
          briefing_region: briefingRegion,
          preferred_time: preferredTime,
          interest_topics: interestTopics || '전체 13개 영역 종합',
          license_file_path: storagePath,
          license_file_name: selectedFile.name,
          license_file_type: contentType,
          license_file_size: selectedFile.size,
          consent_sent: false,
          consent_completed: false,
          is_contacted: false,
          status: '신규접수',
          memo: '',
        };

        if (isConfigured && supabaseClient) {
          // 1) 비공개 Storage 버킷에 사업자등록증 업로드
          const { error: uploadErr } = await supabaseClient.storage
            .from(STORAGE_BUCKET)
            .upload(storagePath, selectedFile, {
              contentType,
              cacheControl: '3600',
              upsert: false,
            });

          if (uploadErr) {
            const msg = String(uploadErr.message || '');
            if (msg.toLowerCase().includes('bucket') || msg.toLowerCase().includes('not found')) {
              throw new Error(
                `사업자등록증 저장소(${STORAGE_BUCKET})가 아직 초기화되지 않았습니다. 담당자(${currentSettings.manager_phone})로 문의해 주세요.`
              );
            }
            throw uploadErr;
          }

          if (submitBtn) {
            submitBtn.textContent = '신청 정보 저장 중...';
          }

          // 2) report_requests 테이블에 신청 레코드 등록
          const { error: insertErr } = await supabaseClient
            .from('report_requests')
            .insert([payload]);

          if (insertErr) {
            throw insertErr;
          }
        } else {
          console.info('[REPORT 로컬 데모 모드] 접수 시뮬레이션:', payload);
        }

        // 성공 요약 모달 표시
        const summaryEl = document.getElementById('successSummary');
        const leadEl = document.getElementById('successLeadText');
        if (leadEl) {
          leadEl.textContent = `${currentSettings.manager_name}이 사업자등록증 확인 후 영업일 기준 1일 이내에 안내 드리겠습니다.`;
        }
        if (summaryEl) {
          summaryEl.innerHTML = `
            <div><span>법인명</span><strong>${escapeHtml(payload.company_name)}</strong></div>
            <div><span>대표자 성함</span><strong>${escapeHtml(payload.ceo_name)}</strong></div>
            <div><span>알림톡 수신 번호</span><strong>${escapeHtml(payload.phone)}</strong></div>
            <div><span>제출 서류</span><strong>${escapeHtml(payload.license_file_name)}</strong></div>
            <div><span>방문 희망 지역</span><strong>${escapeHtml(payload.briefing_region)} (${escapeHtml(payload.preferred_time)})</strong></div>
          `;
        }

        form.reset();
        clearSelectedFile();
        document.querySelectorAll('#interestTopicGrid .topic-chip').forEach((c) => c.classList.remove('checked'));
        updateEligibilityUI();
        openModal('successModal');
      } catch (err) {
        console.error('[REPORT] 신청 저장 실패:', err);
        showFormError(
          err?.message && err.message.includes('저장소')
            ? err.message
            : `신청 접수 중 일시적인 오류가 발생했습니다. 잠시 후 다시 시도하시거나 담당자(${currentSettings.manager_phone})로 직접 문의해 주세요.`
        );
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = originalBtnText;
        }
      }
    });
  }

  /* ---------- Init ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    bindNavigation();
    bindTocFilter();
    bindFaqAccordion();
    bindModals();
    bindFileUpload();
    bindApplicationForm();
    loadSettingsFromDB();
  });
})();
