(() => {
  'use strict';

  // Подключение Supabase (только публичный ANON KEY)
  const SUPABASE_URL = 'https://pbgagvfpygnxjnhsboii.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable__mzhBT9Vuxu46LhMjvt1DQ_cvgu_2ej';
  const VOICE_CAPTURE_URL = `${SUPABASE_URL}/functions/v1/voice-capture`;

  const ALLOWED_TAGS = ['Работа', 'Семья', 'Личное', 'Идеи', 'Покупки'];
  const AUTO_REFRESH_COOLDOWN_MS = 5000;
  const MAX_TITLE_LENGTH = 240;
  const MAX_CONTENT_LENGTH = 20000;
  const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_IMPORT_ITEMS = 2000;
  const MAX_VOICE_BYTES = 10 * 1024 * 1024;
  const MAX_VOICE_DURATION_MS = 5 * 60 * 1000;
  const WAVE_BAR_COUNT = 16;

  const MONTH_NAMES_CAPITALIZED_RU = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
  ];
  const SHORT_MONTHS_RU = [
    'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
    'июл', 'авг', 'сен', 'окт', 'ноя', 'дек',
  ];
  const TAG_ICON_MAP = {
    Работа: 'briefcase',
    Семья: 'heart',
    Личное: 'user',
    Идеи: 'lightbulb',
    Покупки: 'shopping-bag',
  };

  const state = {
    user: null,
    items: [],
    activeTab: 'tasks', // 'tasks' | 'notes' | 'archive'
    lastMainTab: 'tasks',
    searchOpen: false,
    searchQuery: '',
    selectedDateFilter: null, // null | 'YYYY-MM-DD'
    calendarExpanded: false,
    calendarYear: new Date().getFullYear(),
    calendarMonth: new Date().getMonth(),
    archiveTypeFilter: 'all', // 'all' | 'task' | 'note'
    doneTodayExpanded: false,
    pendingArchiveClear: false,
    syncStatus: 'idle', // 'idle' | 'saving' | 'error'
    loadedUserId: null,
    lastSyncTimestamp: 0,
    toastTimer: null,
    sheetDeleteTimer: null,
    archiveClearTimer: null,
    isLoadingItems: false,

    // Состояние чёрной шторки (#dark-sheet)
    sheetMode: null, // null | 'voice' | 'manual'
    voicePhase: null, // null | 'recording' | 'processing' | 'review' | 'error'
    voiceCancelled: false,
    reviewItems: [],
    reviewSeq: 0,
    isSavingReview: false,

    // Состояние ручной формы в шторке
    editingId: null,
    manualType: 'task',
    manualTag: null,
    sheetPendingDelete: false,
    isSubmittingManual: false,
  };

  const voiceSession = {
    stream: null,
    recorder: null,
    chunks: [],
    mimeType: '',
    audioCtx: null,
    analyser: null,
    rafId: null,
    timerId: null,
    startedAt: 0,
  };

  let sb = null;

  const dom = {
    metaThemeColor: document.getElementById('meta-theme-color'),
    authLoadingScreen: document.getElementById('auth-loading-screen'),
    authLoginScreen: document.getElementById('auth-login-screen'),
    appShell: document.getElementById('app-shell'),

    loginForm: document.getElementById('login-form'),
    loginEmail: document.getElementById('login-email'),
    loginPassword: document.getElementById('login-password'),
    loginError: document.getElementById('login-error'),
    loginSubmitBtn: document.getElementById('login-submit-btn'),

    archiveBackBtn: document.getElementById('archive-back-btn'),
    syncIndicator: document.getElementById('sync-indicator'),
    syncDot: document.getElementById('sync-dot'),
    syncIconIdle: document.getElementById('sync-icon-idle'),
    syncIconSaving: document.getElementById('sync-icon-saving'),
    syncIconError: document.getElementById('sync-icon-error'),
    syncText: document.getElementById('sync-text'),
    headerAddBtn: document.getElementById('header-add-btn'),
    headerMenuBtn: document.getElementById('header-menu-btn'),
    headerMenuPopover: document.getElementById('header-menu-popover'),
    menuSearchBtn: document.getElementById('menu-search-btn'),
    menuArchiveBtn: document.getElementById('menu-archive-btn'),
    menuArchiveCount: document.getElementById('menu-archive-count'),
    menuRefreshBtn: document.getElementById('menu-refresh-btn'),
    menuExportBtn: document.getElementById('menu-export-btn'),
    menuImportBtn: document.getElementById('menu-import-btn'),
    menuLogoutBtn: document.getElementById('menu-logout-btn'),
    importFileInput: document.getElementById('import-file-input'),

    searchWrap: document.getElementById('search-wrap'),
    searchInput: document.getElementById('search-input'),
    searchCloseBtn: document.getElementById('search-close-btn'),

    tasksCalendarCard: document.getElementById('tasks-calendar-card'),
    calExpandBtn: document.getElementById('cal-expand-btn'),
    calMonthTitle: document.getElementById('cal-month-title'),
    calChevronWrap: document.getElementById('cal-chevron-wrap'),
    calClearDateBtn: document.getElementById('cal-clear-date-btn'),
    calMonthNav: document.getElementById('cal-month-nav'),
    calPrevMonthBtn: document.getElementById('cal-prev-month-btn'),
    calNextMonthBtn: document.getElementById('cal-next-month-btn'),
    calDaysGrid: document.getElementById('cal-days-grid'),
    calStripHandle: document.getElementById('cal-strip-handle'),

    notesHeaderRow: document.getElementById('notes-header-row'),
    notesCountPill: document.getElementById('notes-count-pill'),

    viewTasksNotes: document.getElementById('view-tasks-notes'),
    itemsSectionHeading: document.getElementById('items-section-heading'),
    itemsSectionTitle: document.getElementById('items-section-title'),
    itemsSectionCount: document.getElementById('items-section-count'),
    itemsList: document.getElementById('items-list'),
    doneTodaySection: document.getElementById('done-today-section'),
    doneTodayToggle: document.getElementById('done-today-toggle'),
    doneTodayLabel: document.getElementById('done-today-label'),
    doneTodayChevronWrap: document.getElementById('done-today-chevron-wrap'),
    doneTodayList: document.getElementById('done-today-list'),

    viewArchive: document.getElementById('view-archive'),
    archiveTypeBtns: document.querySelectorAll('.archive-type-btn'),
    archiveCountPill: document.getElementById('archive-count-pill'),
    archiveClearWrap: document.getElementById('archive-clear-wrap'),
    archiveList: document.getElementById('archive-list'),

    bottomDock: document.getElementById('bottom-dock'),
    bottomNavBtns: document.querySelectorAll('.bottom-nav-btn'),
    voiceCaptureBtn: document.getElementById('voice-capture-btn'),

    darkSheetBackdrop: document.getElementById('dark-sheet-backdrop'),
    darkSheet: document.getElementById('dark-sheet'),

    sheetVoiceRecording: document.getElementById('sheet-voice-recording'),
    voiceTimer: document.getElementById('voice-timer'),
    voiceWaveform: document.getElementById('voice-waveform'),
    voiceCancelBtn: document.getElementById('voice-cancel-btn'),
    voiceDoneBtn: document.getElementById('voice-done-btn'),

    sheetVoiceProcessing: document.getElementById('sheet-voice-processing'),

    sheetVoiceError: document.getElementById('sheet-voice-error'),
    voiceErrorTitle: document.getElementById('voice-error-title'),
    voiceErrorMessage: document.getElementById('voice-error-message'),
    voiceErrorRetryBtn: document.getElementById('voice-error-retry-btn'),
    voiceErrorManualBtn: document.getElementById('voice-error-manual-btn'),
    voiceErrorCloseBtn: document.getElementById('voice-error-close-btn'),

    sheetVoiceReview: document.getElementById('sheet-voice-review'),
    reviewCountPill: document.getElementById('review-count-pill'),
    reviewCardsList: document.getElementById('review-cards-list'),
    reviewAddCardBtn: document.getElementById('review-add-card-btn'),
    reviewRerecordBtn: document.getElementById('review-rerecord-btn'),
    reviewCancelBtn: document.getElementById('review-cancel-btn'),
    reviewSaveBtn: document.getElementById('review-save-btn'),

    sheetManual: document.getElementById('sheet-manual'),
    manualHeading: document.getElementById('manual-heading'),
    manualTypeBtns: document.querySelectorAll('.manual-type-btn'),
    manualForm: document.getElementById('manual-form'),
    manualTitleInput: document.getElementById('manual-title-input'),
    manualContentInput: document.getElementById('manual-content-input'),
    manualTagPills: document.getElementById('manual-tag-pills'),
    manualDeadlineRow: document.getElementById('manual-deadline-row'),
    manualDueDateInput: document.getElementById('manual-due-date-input'),
    manualDueClearBtn: document.getElementById('manual-due-clear-btn'),
    manualFormError: document.getElementById('manual-form-error'),
    manualCancelBtn: document.getElementById('manual-cancel-btn'),
    manualSubmitBtn: document.getElementById('manual-submit-btn'),
    manualEditActions: document.getElementById('manual-edit-actions'),

    toastBanner: document.getElementById('toast-banner'),
    toastMessage: document.getElementById('toast-message'),
  };

  // --- Утилиты ---

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pluralizeRu(count, one, few, many) {
    const abs = Math.abs(count) % 100;
    const mod10 = abs % 10;
    if (abs > 10 && abs < 20) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  }

  function toLocalDateStr(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayLocalStr() {
    return toLocalDateStr(new Date());
  }

  function getTomorrowLocalStr() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateStr(d);
  }

  function getStartOfTodayLocal() {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function parseLocalDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function isValidDateString(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function formatDueDate(dateStr) {
    if (!dateStr) return null;
    const todayStr = getTodayLocalStr();
    const tomorrowStr = getTomorrowLocalStr();

    if (dateStr === todayStr) {
      return { label: 'Сегодня', isOverdue: false, isToday: true };
    }
    if (dateStr === tomorrowStr) {
      return { label: 'Завтра', isOverdue: false, isToday: false };
    }

    const parsed = parseLocalDate(dateStr);
    const currentYear = new Date().getFullYear();
    const day = parsed.getDate();
    const month = SHORT_MONTHS_RU[parsed.getMonth()];
    const yearSuffix = parsed.getFullYear() !== currentYear ? ` ${parsed.getFullYear()}` : '';

    return {
      label: `${day} ${month}${yearSuffix}`,
      isOverdue: dateStr < todayStr,
      isToday: false,
    };
  }

  function formatCreatedDate(isoStr) {
    if (!isoStr) return '';
    const date = new Date(isoStr);
    if (Number.isNaN(date.getTime())) return '';
    const currentYear = new Date().getFullYear();
    const day = date.getDate();
    const month = SHORT_MONTHS_RU[date.getMonth()];
    const yearSuffix = date.getFullYear() !== currentYear ? ` ${date.getFullYear()}` : '';
    return `${day} ${month}${yearSuffix}`;
  }

  function autoResizeTextarea(el, maxPx = 200) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, maxPx)}px`;
  }

  function bytesToBase64(bytes) {
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      const chunk = bytes.subarray(i, i + chunkSize);
      let binary = '';
      for (let j = 0; j < chunk.length; j += 1) {
        binary += String.fromCharCode(chunk[j]);
      }
      parts.push(binary);
    }
    return btoa(parts.join(''));
  }

  function formatDurationMs(ms) {
    const totalSec = Math.max(0, Math.floor(ms / 1000));
    const min = String(Math.floor(totalSec / 60)).padStart(2, '0');
    const sec = String(totalSec % 60).padStart(2, '0');
    return `${min}:${sec}`;
  }

  function showToast(message) {
    if (!dom.toastBanner || !dom.toastMessage) return;
    dom.toastMessage.textContent = message;
    dom.toastBanner.classList.add('is-visible');
    if (state.toastTimer) {
      clearTimeout(state.toastTimer);
    }
    state.toastTimer = setTimeout(() => {
      dom.toastBanner.classList.remove('is-visible');
    }, 2600);
  }

  function setThemeColor(hex) {
    if (dom.metaThemeColor) {
      dom.metaThemeColor.setAttribute('content', hex);
    }
  }

  function setSyncStatus(status) {
    state.syncStatus = status;

    dom.syncIconIdle.classList.toggle('hidden', status !== 'idle');
    dom.syncIconIdle.classList.toggle('inline-flex', status === 'idle');
    dom.syncIconSaving.classList.toggle('hidden', status !== 'saving');
    dom.syncIconSaving.classList.toggle('inline-flex', status === 'saving');
    dom.syncIconError.classList.toggle('hidden', status !== 'error');
    dom.syncIconError.classList.toggle('inline-flex', status === 'error');

    if (status === 'saving') {
      dom.syncDot.className = 'w-1.5 h-1.5 rounded-full bg-neutral-400 animate-pulse shrink-0';
      dom.syncText.textContent = '';
      dom.syncText.classList.add('hidden');
      dom.syncIndicator.classList.remove('text-rose-500', 'text-neutral-300');
      dom.syncIndicator.classList.add('text-neutral-400');
    } else if (status === 'error') {
      dom.syncDot.className = 'w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0';
      dom.syncText.textContent = 'Ошибка сети';
      dom.syncText.classList.remove('hidden');
      dom.syncIndicator.classList.remove('text-neutral-400', 'text-neutral-300');
      dom.syncIndicator.classList.add('text-rose-500');
    } else {
      dom.syncDot.className = 'w-1.5 h-1.5 rounded-full bg-neutral-300 shrink-0';
      dom.syncText.textContent = '';
      dom.syncText.classList.add('hidden');
      dom.syncIndicator.classList.remove('text-rose-500', 'text-neutral-400');
      dom.syncIndicator.classList.add('text-neutral-300');
    }
  }

  function showScreen(screenName) {
    dom.authLoadingScreen.classList.toggle('hidden', screenName !== 'loading');
    dom.authLoginScreen.classList.toggle('hidden', screenName !== 'login');
    dom.appShell.classList.toggle('hidden', screenName !== 'app');
  }

  function closeHeaderMenu() {
    dom.headerMenuPopover.classList.add('hidden');
  }

  function clearSheetPendingDelete() {
    if (!state.sheetPendingDelete) return;
    state.sheetPendingDelete = false;
    if (state.sheetDeleteTimer) {
      clearTimeout(state.sheetDeleteTimer);
      state.sheetDeleteTimer = null;
    }
    if (state.sheetMode === 'manual' && state.editingId) {
      renderManualEditActions();
    }
  }

  function clearPendingArchiveClear() {
    if (!state.pendingArchiveClear) return;
    state.pendingArchiveClear = false;
    if (state.archiveClearTimer) {
      clearTimeout(state.archiveClearTimer);
      state.archiveClearTimer = null;
    }
    renderActiveView();
  }

  // --- Авторизация ---

  function formatAuthError(error) {
    const msg = error?.message || '';
    if (msg.toLowerCase().includes('invalid login credentials')) {
      return 'Неверный email или пароль';
    }
    if (msg.toLowerCase().includes('email not confirmed')) {
      return 'Email ещё не подтверждён';
    }
    if (msg.toLowerCase().includes('too many requests')) {
      return 'Слишком много попыток. Подождите немного';
    }
    return msg || 'Не удалось войти. Проверьте подключение';
  }

  function showLoginError(text) {
    dom.loginError.textContent = text;
    dom.loginError.classList.remove('hidden');
  }

  function clearLoginError() {
    dom.loginError.textContent = '';
    dom.loginError.classList.add('hidden');
  }

  async function handleLoginSubmit(e) {
    e.preventDefault();
    clearLoginError();

    const email = dom.loginEmail.value.trim();
    const password = dom.loginPassword.value;

    if (!email || !password) {
      showLoginError('Введите email и пароль');
      return;
    }

    dom.loginSubmitBtn.disabled = true;
    dom.loginSubmitBtn.textContent = 'Вход…';

    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        showLoginError(formatAuthError(error));
        return;
      }

      if (data?.user) {
        await enterAuthenticatedApp(data.user);
      }
    } catch (_) {
      showLoginError('Ошибка соединения с сервером');
    } finally {
      dom.loginSubmitBtn.disabled = false;
      dom.loginSubmitBtn.textContent = 'Войти';
    }
  }

  async function handleLogout() {
    closeHeaderMenu();
    closeSheet();
    try {
      await sb.auth.signOut();
    } catch (_) {
      // Игнорируем сетевую ошибку при сбросе локальной сессии
    }
    resetWorkspaceOnSignOut();
    showScreen('login');
    showToast('Вы вышли из аккаунта');
  }

  function resetWorkspaceOnSignOut() {
    closeSheet();
    if (state.sheetDeleteTimer) {
      clearTimeout(state.sheetDeleteTimer);
      state.sheetDeleteTimer = null;
    }
    if (state.archiveClearTimer) {
      clearTimeout(state.archiveClearTimer);
      state.archiveClearTimer = null;
    }

    state.user = null;
    state.loadedUserId = null;
    state.lastSyncTimestamp = 0;
    state.items = [];
    state.activeTab = 'tasks';
    state.lastMainTab = 'tasks';
    state.searchOpen = false;
    state.searchQuery = '';
    state.selectedDateFilter = null;
    state.calendarExpanded = false;
    const now = new Date();
    state.calendarYear = now.getFullYear();
    state.calendarMonth = now.getMonth();
    state.archiveTypeFilter = 'all';
    state.doneTodayExpanded = false;
    state.sheetPendingDelete = false;
    state.pendingArchiveClear = false;
    state.editingId = null;
    state.reviewItems = [];

    dom.searchInput.value = '';
    dom.loginPassword.value = '';
    dom.calDaysGrid.innerHTML = '';
    dom.itemsList.innerHTML = '';
    dom.doneTodayList.innerHTML = '';
    dom.archiveList.innerHTML = '';
    dom.reviewCardsList.innerHTML = '';
    dom.archiveClearWrap.innerHTML = '';
    clearLoginError();
  }

  async function enterAuthenticatedApp(user) {
    const alreadyLoaded = state.loadedUserId === user.id;
    state.user = user;
    showScreen('app');
    updateNavigationUI();
    updateSearchUI();

    if (!alreadyLoaded) {
      await loadItems({ showSpinner: false });
    } else {
      renderActiveView();
    }
  }

  // --- Загрузка и автоархивация ---

  async function loadItems({ showSpinner = false, silent = false } = {}) {
    if (!state.user || state.isLoadingItems) return;
    state.isLoadingItems = true;
    setSyncStatus('saving');

    try {
      const { data, error } = await sb
        .from('items')
        .select('*')
        .eq('user_id', state.user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;

      const rows = Array.isArray(data) ? data : [];
      await archivePastDoneTasks(rows);

      state.items = rows;
      state.loadedUserId = state.user.id;
      state.lastSyncTimestamp = Date.now();
      setSyncStatus('idle');
      renderActiveView();
      if (showSpinner) {
        showToast('Список обновлён');
      }
    } catch (_) {
      setSyncStatus('error');
      if (!silent) {
        showToast('Не удалось загрузить данные');
      }
    } finally {
      state.isLoadingItems = false;
    }
  }

  function maybeAutoRefresh() {
    if (!state.user || state.isLoadingItems || state.sheetMode === 'voice') return;
    if (document.visibilityState === 'hidden') return;
    if (Date.now() - state.lastSyncTimestamp < AUTO_REFRESH_COOLDOWN_MS) return;
    loadItems({ showSpinner: false, silent: true });
  }

  async function archivePastDoneTasks(rows) {
    const startOfToday = getStartOfTodayLocal();
    const staleDone = rows.filter((item) => {
      if (item.type !== 'task' || item.status !== 'done') return false;
      const doneDate = new Date(item.done_at || item.updated_at || item.created_at);
      return doneDate < startOfToday;
    });

    if (staleDone.length === 0) return;

    const staleIds = staleDone.map((item) => item.id);
    const nowIso = new Date().toISOString();

    const { error } = await sb
      .from('items')
      .update({ status: 'archived', updated_at: nowIso })
      .in('id', staleIds)
      .eq('user_id', state.user.id);

    if (error) throw error;

    const staleSet = new Set(staleIds);
    rows.forEach((item) => {
      if (staleSet.has(item.id)) {
        item.status = 'archived';
        item.updated_at = nowIso;
      }
    });
  }

  // --- Управление чёрной шторкой (#dark-sheet) ---

  function showSheetSubView(viewName) {
    dom.sheetVoiceRecording.classList.toggle('hidden', viewName !== 'recording');
    dom.sheetVoiceProcessing.classList.toggle('hidden', viewName !== 'processing');
    dom.sheetVoiceError.classList.toggle('hidden', viewName !== 'error');
    dom.sheetVoiceReview.classList.toggle('hidden', viewName !== 'review');
    dom.sheetManual.classList.toggle('hidden', viewName !== 'manual');
  }

  function openSheet(mode) {
    closeHeaderMenu();
    state.sheetMode = mode;

    const isVoice = mode === 'voice';
    dom.darkSheet.className = isVoice
      ? 'pointer-events-auto w-full bg-[#0B0B0D] text-white flex flex-col overflow-hidden sheet-transition h-[100dvh] max-w-none rounded-none'
      : 'pointer-events-auto w-full bg-[#0B0B0D] text-white flex flex-col overflow-hidden sheet-transition max-w-[540px] max-h-[90dvh] rounded-t-[28px] border-t border-white/[0.08]';

    setThemeColor('#0B0B0D');
    document.body.style.overflow = 'hidden';

    dom.darkSheetBackdrop.classList.remove('opacity-0', 'pointer-events-none');
    dom.darkSheetBackdrop.classList.add('opacity-100', 'pointer-events-auto');

    dom.bottomDock.classList.add('opacity-0', 'pointer-events-none');

    requestAnimationFrame(() => {
      dom.darkSheet.classList.remove('translate-y-full');
      dom.darkSheet.classList.add('translate-y-0');
    });
  }

  function closeSheet() {
    cleanupVoiceSession(true);
    if (state.sheetDeleteTimer) {
      clearTimeout(state.sheetDeleteTimer);
      state.sheetDeleteTimer = null;
    }
    state.sheetMode = null;
    state.voicePhase = null;
    state.editingId = null;
    state.sheetPendingDelete = false;
    state.reviewItems = [];
    state.isSavingReview = false;
    state.isSubmittingManual = false;

    setThemeColor('#F7F8FA');
    document.body.style.overflow = '';

    dom.darkSheet.classList.remove('translate-y-0');
    dom.darkSheet.classList.add('translate-y-full');

    dom.darkSheetBackdrop.classList.remove('opacity-100', 'pointer-events-auto');
    dom.darkSheetBackdrop.classList.add('opacity-0', 'pointer-events-none');

    dom.bottomDock.classList.remove('opacity-0', 'pointer-events-none');
  }

  // --- Запись и разбор голоса ---

  function stopStreamTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch (_) {
        // Игнорируем ошибку остановки трека
      }
    });
  }

  function cleanupVoiceSession(cancelRecording) {
    if (cancelRecording) {
      state.voiceCancelled = true;
    }

    if (voiceSession.timerId) {
      clearInterval(voiceSession.timerId);
      voiceSession.timerId = null;
    }

    if (voiceSession.rafId) {
      cancelAnimationFrame(voiceSession.rafId);
      voiceSession.rafId = null;
    }

    if (voiceSession.audioCtx) {
      voiceSession.audioCtx.close().catch(() => {});
      voiceSession.audioCtx = null;
      voiceSession.analyser = null;
    }

    if (cancelRecording && voiceSession.recorder && voiceSession.recorder.state !== 'inactive') {
      try {
        voiceSession.recorder.ondataavailable = null;
        voiceSession.recorder.onstop = null;
        voiceSession.recorder.stop();
      } catch (_) {
        // Игнорируем ошибку остановки рекордера
      }
    }

    if (cancelRecording && voiceSession.stream) {
      stopStreamTracks(voiceSession.stream);
      voiceSession.stream = null;
    }

    if (cancelRecording) {
      voiceSession.recorder = null;
      voiceSession.chunks = [];
    }
  }

  function pickSupportedAudioMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    if (typeof MediaRecorder.isTypeSupported !== 'function') return '';
    const candidates = [
      'audio/mp4',
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
    ];
    return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) || '';
  }

  function initWaveformBars() {
    const bars = [];
    for (let i = 0; i < WAVE_BAR_COUNT; i += 1) {
      bars.push(
        '<span class="wave-bar w-1.5 rounded-full bg-white/80" style="height: 12px;"></span>'
      );
    }
    dom.voiceWaveform.innerHTML = bars.join('');
  }

  function activateCssWaveFallback() {
    const barEls = dom.voiceWaveform.querySelectorAll('.wave-bar');
    barEls.forEach((bar, idx) => {
      const baseHeight = 20 + ((idx * 13) % 28);
      bar.style.height = `${baseHeight}px`;
      bar.style.animationDelay = `${(idx % 6) * 0.14}s`;
      bar.classList.add('is-css-fallback');
    });
  }

  function startWaveformVisualizer(stream) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      activateCssWaveFallback();
      return;
    }

    try {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      voiceSession.audioCtx = ctx;
      voiceSession.analyser = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const barEls = dom.voiceWaveform.querySelectorAll('.wave-bar');
      let silentFrames = 0;

      const tick = () => {
        if (state.voicePhase !== 'recording' || !voiceSession.analyser) return;
        analyser.getByteFrequencyData(data);

        let sum = 0;
        barEls.forEach((bar, i) => {
          const binIdx = Math.min(data.length - 1, Math.floor((i * data.length) / barEls.length));
          const val = data[binIdx] || 0;
          sum += val;
          const norm = val / 255;
          const centerWeight = 1 - Math.abs(i - (barEls.length - 1) / 2) / barEls.length;
          const height = Math.round(10 + norm * (36 + centerWeight * 16));
          bar.style.height = `${height}px`;
          bar.style.opacity = String((0.35 + norm * 0.65).toFixed(2));
        });

        // Если Web Audio не отдаёт сигнал (например, ограничение платформы), включаем плавный CSS-фолбэк
        if (sum === 0) {
          silentFrames += 1;
          if (silentFrames === 45) {
            activateCssWaveFallback();
          }
        } else {
          silentFrames = 0;
        }

        voiceSession.rafId = requestAnimationFrame(tick);
      };

      voiceSession.rafId = requestAnimationFrame(tick);
    } catch (_) {
      activateCssWaveFallback();
    }
  }

  function showVoiceError(title, message) {
    cleanupVoiceSession(true);
    state.voicePhase = 'error';
    dom.voiceErrorTitle.textContent = title;
    dom.voiceErrorMessage.textContent = message;
    showSheetSubView('error');
    refreshIcons();
  }

  function startVoiceRecording() {
    if (!state.user) return;

    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      openSheet('voice');
      showVoiceError(
        'Микрофон недоступен',
        'Браузер не поддерживает запись аудио или страница открыта без HTTPS. Вы можете добавить запись вручную.'
      );
      return;
    }

    cleanupVoiceSession(true);
    state.voiceCancelled = false;
    state.voicePhase = 'recording';
    state.reviewItems = [];

    dom.voiceTimer.textContent = '00:00';
    dom.voiceDoneBtn.disabled = true;
    initWaveformBars();
    openSheet('voice');
    showSheetSubView('recording');
    refreshIcons();

    // ВАЖНО для iOS Safari: вызываем getUserMedia синхронно в обработчике клика
    const streamPromise = navigator.mediaDevices.getUserMedia({ audio: true });

    streamPromise
      .then((stream) => {
        if (state.voiceCancelled || state.sheetMode !== 'voice' || state.voicePhase !== 'recording') {
          stopStreamTracks(stream);
          return;
        }

        const preferredMime = pickSupportedAudioMime();
        let recorder;
        try {
          recorder = preferredMime
            ? new MediaRecorder(stream, { mimeType: preferredMime })
            : new MediaRecorder(stream);
        } catch (_) {
          recorder = new MediaRecorder(stream);
        }

        voiceSession.stream = stream;
        voiceSession.recorder = recorder;
        voiceSession.chunks = [];
        voiceSession.mimeType = recorder.mimeType || preferredMime || 'audio/mp4';
        voiceSession.startedAt = Date.now();

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            voiceSession.chunks.push(event.data);
          }
        };

        recorder.onerror = () => {
          if (!state.voiceCancelled && state.voicePhase === 'recording') {
            showVoiceError('Ошибка записи', 'Не удалось записать аудио с микрофона.');
          }
        };

        recorder.start();
        dom.voiceDoneBtn.disabled = false;

        startWaveformVisualizer(stream);

        voiceSession.timerId = setInterval(() => {
          if (state.voicePhase !== 'recording') return;
          const elapsed = Date.now() - voiceSession.startedAt;
          dom.voiceTimer.textContent = formatDurationMs(elapsed);
          if (elapsed >= MAX_VOICE_DURATION_MS) {
            finishVoiceRecording();
          }
        }, 250);
      })
      .catch((err) => {
        if (state.voiceCancelled || state.sheetMode !== 'voice') return;
        const name = err?.name || '';
        const msg = name === 'NotAllowedError' || name === 'PermissionDeniedError'
          ? 'Доступ к микрофону запрещён. Разрешите доступ в настройках браузера или введите запись вручную.'
          : name === 'NotFoundError'
            ? 'Микрофон не найден на устройстве.'
            : 'Не удалось включить микрофон. Попробуйте ещё раз или введите текст вручную.';
        showVoiceError('Нет доступа к микрофону', msg);
      });
  }

  async function finishVoiceRecording() {
    if (state.voicePhase !== 'recording' || !voiceSession.recorder) return;

    const recorder = voiceSession.recorder;
    const stream = voiceSession.stream;
    const fallbackMime = voiceSession.mimeType || 'audio/mp4';

    state.voicePhase = 'processing';
    dom.voiceDoneBtn.disabled = true;
    cleanupVoiceSession(false);
    showSheetSubView('processing');

    const audioBlob = await new Promise((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        stopStreamTracks(stream);
        voiceSession.stream = null;
        voiceSession.recorder = null;
        const mime = recorder.mimeType || fallbackMime;
        const blob = new Blob(voiceSession.chunks, { type: mime });
        voiceSession.chunks = [];
        resolve({ blob, mime });
      };

      const safetyTimeout = setTimeout(finish, 1800);
      recorder.onstop = () => {
        clearTimeout(safetyTimeout);
        finish();
      };

      try {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        } else {
          clearTimeout(safetyTimeout);
          finish();
        }
      } catch (_) {
        clearTimeout(safetyTimeout);
        finish();
      }
    });

    if (state.voiceCancelled || state.sheetMode !== 'voice') return;

    if (!audioBlob.blob || audioBlob.blob.size < 128) {
      showVoiceError(
        'Запись слишком короткая',
        'Похоже, аудио получилось пустым. Попробуйте продиктовать чуть дольше.'
      );
      return;
    }

    if (audioBlob.blob.size > MAX_VOICE_BYTES) {
      showVoiceError(
        'Запись слишком большая',
        'Максимальный размер аудио — 10 МБ. Попробуйте разбить на две короткие записи.'
      );
      return;
    }

    try {
      const arrayBuf = await audioBlob.blob.arrayBuffer();
      const base64 = bytesToBase64(new Uint8Array(arrayBuf));
      await sendAudioForParsing(base64, audioBlob.mime);
    } catch (_) {
      if (!state.voiceCancelled && state.sheetMode === 'voice') {
        showVoiceError(
          'Ошибка обработки',
          'Не удалось разобрать аудио. Проверьте интернет или повторите запись.'
        );
      }
    }
  }

  async function sendAudioForParsing(audioBase64, mimeType) {
    const { data: sessionData, error: sessionErr } = await sb.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    if (sessionErr || !accessToken) {
      throw new Error('Missing auth session');
    }

    const res = await fetch(VOICE_CAPTURE_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: SUPABASE_ANON_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ audioBase64, mimeType }),
    });

    if (!res.ok) {
      throw new Error(`Voice capture HTTP ${res.status}`);
    }

    const payload = await res.json();
    if (state.voiceCancelled || state.sheetMode !== 'voice') return;

    const rawItems = Array.isArray(payload?.items) ? payload.items : [];
    if (rawItems.length === 0) {
      showVoiceError(
        'Ничего не распознано',
        'В записи не найдено задач или заметок. Попробуйте сказать чуть отчётливее.'
      );
      return;
    }

    state.reviewItems = rawItems.map((raw) => createReviewDraft(raw));
    state.voicePhase = 'review';
    showSheetSubView('review');
    renderReviewCards();
  }

  function createReviewDraft(raw = {}) {
    state.reviewSeq += 1;
    const type = raw.type === 'note' ? 'note' : 'task';
    return {
      _uid: `draft-${state.reviewSeq}`,
      type,
      title: typeof raw.title === 'string' ? raw.title.trim().slice(0, MAX_TITLE_LENGTH) : '',
      content: typeof raw.content === 'string' ? raw.content.trim().slice(0, MAX_CONTENT_LENGTH) : '',
      tag: ALLOWED_TAGS.includes(raw.tag) ? raw.tag : null,
      due_date: type === 'task' && isValidDateString(raw.due_date) ? raw.due_date : null,
    };
  }

  function updateReviewSaveButton() {
    const count = state.reviewItems.length;
    dom.reviewCountPill.textContent = String(count);
    dom.reviewSaveBtn.textContent = `Сохранить (${count})`;
    dom.reviewSaveBtn.disabled = count === 0 || state.isSavingReview;
  }

  function renderReviewCards() {
    updateReviewSaveButton();

    if (state.reviewItems.length === 0) {
      dom.reviewCardsList.innerHTML = `
        <div class="bg-[#1C1C1F] rounded-[20px] p-6 text-center border border-white/[0.06]">
          <p class="text-sm font-medium text-white/80">Карточек нет</p>
          <p class="text-xs font-normal text-white/45 mt-1">Добавьте карточку вручную или перезапишите голос</p>
        </div>
      `;
      refreshIcons();
      return;
    }

    dom.reviewCardsList.innerHTML = state.reviewItems
      .map((item) => {
        const uid = escapeHtml(item._uid);
        const isTask = item.type === 'task';
        const tagButtons = ALLOWED_TAGS.map((tag) => {
          const active = item.tag === tag;
          const cls = active
            ? 'bg-white text-[#0B0B0D]'
            : 'bg-white/[0.07] text-white/65 hover:text-white';
          return `<button type="button" data-review-action="toggle-tag" data-uid="${uid}" data-tag="${escapeHtml(tag)}" class="px-2.5 py-1 rounded-full text-[11px] font-medium transition ${cls}">${escapeHtml(tag)}</button>`;
        }).join('');

        return `
          <article data-review-uid="${uid}" class="bg-[#1C1C1F] border border-white/[0.07] rounded-[20px] p-4 space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div class="bg-[#0B0B0D] p-1 rounded-full inline-flex items-center gap-0.5">
                <button type="button" data-review-action="set-type" data-uid="${uid}" data-type="task" class="px-3 py-1 rounded-full text-xs font-medium transition ${isTask ? 'bg-white text-[#0B0B0D]' : 'text-white/55 hover:text-white'}">Задача</button>
                <button type="button" data-review-action="set-type" data-uid="${uid}" data-type="note" class="px-3 py-1 rounded-full text-xs font-medium transition ${!isTask ? 'bg-white text-[#0B0B0D]' : 'text-white/55 hover:text-white'}">Заметка</button>
              </div>

              <button type="button" data-review-action="remove" data-uid="${uid}" class="w-8 h-8 rounded-full text-white/40 hover:text-rose-400 hover:bg-white/[0.06] flex items-center justify-center transition" aria-label="Удалить карточку" title="Удалить карточку">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
              </button>
            </div>

            <div class="bg-[#0B0B0D]/60 rounded-[12px] px-3 py-2 border border-white/[0.06] focus-within:border-white/25 transition">
              <input
                type="text"
                maxlength="240"
                data-review-field="title"
                data-uid="${uid}"
                value="${escapeHtml(item.title)}"
                placeholder="${isTask ? 'Название задачи' : 'Заголовок заметки'}"
                class="w-full bg-transparent text-sm font-medium text-white placeholder:text-white/35 focus:outline-none"
              >
            </div>

            <div class="bg-[#0B0B0D]/60 rounded-[12px] px-3 py-2 border border-white/[0.06] focus-within:border-white/25 transition">
              <textarea
                rows="2"
                data-review-field="content"
                data-uid="${uid}"
                placeholder="Подробности (необязательно)"
                class="review-textarea w-full bg-transparent text-sm font-normal text-white/85 placeholder:text-white/35 focus:outline-none resize-none leading-relaxed"
              >${escapeHtml(item.content)}</textarea>
            </div>

            <div class="flex flex-wrap items-center gap-1.5">${tagButtons}</div>

            ${isTask ? `
              <div class="flex flex-wrap items-center gap-2 pt-0.5">
                <div class="inline-flex items-center gap-1.5 bg-[#0B0B0D]/60 rounded-[12px] px-2.5 py-1.5 border border-white/[0.06]">
                  <i data-lucide="calendar" class="w-3.5 h-3.5 text-white/45 shrink-0"></i>
                  <input
                    type="date"
                    data-review-field="due_date"
                    data-uid="${uid}"
                    value="${escapeHtml(item.due_date || '')}"
                    class="dark-date-input bg-transparent text-xs font-medium text-white/85 focus:outline-none"
                  >
                  ${item.due_date ? `
                    <button type="button" data-review-action="clear-date" data-uid="${uid}" class="text-white/45 hover:text-white transition" aria-label="Убрать срок">
                      <i data-lucide="x" class="w-3.5 h-3.5"></i>
                    </button>
                  ` : ''}
                </div>
              </div>
            ` : ''}
          </article>
        `;
      })
      .join('');

    dom.reviewCardsList.querySelectorAll('.review-textarea').forEach((el) => {
      autoResizeTextarea(el, 150);
    });
    refreshIcons();
  }

  async function saveReviewedItems() {
    if (!state.user || state.isSavingReview || state.reviewItems.length === 0) return;

    const emptyCard = state.reviewItems.find((item) => !item.title.trim());
    if (emptyCard) {
      showToast('Заполните заголовок у всех карточек');
      const input = dom.reviewCardsList.querySelector(
        `input[data-review-field="title"][data-uid="${CSS.escape(emptyCard._uid)}"]`
      );
      if (input) input.focus();
      return;
    }

    const nowIso = new Date().toISOString();
    const payloadRows = state.reviewItems.map((item) => {
      const type = item.type === 'note' ? 'note' : 'task';
      return {
        user_id: state.user.id,
        type,
        status: 'active',
        title: item.title.trim().slice(0, MAX_TITLE_LENGTH),
        content: (item.content || '').trim().slice(0, MAX_CONTENT_LENGTH),
        tag: ALLOWED_TAGS.includes(item.tag) ? item.tag : null,
        due_date: type === 'task' && isValidDateString(item.due_date) ? item.due_date : null,
        is_pinned: false,
        is_new: false,
        source: 'web',
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    state.isSavingReview = true;
    updateReviewSaveButton();
    setSyncStatus('saving');

    try {
      const { data, error } = await sb
        .from('items')
        .insert(payloadRows)
        .select();

      if (error) throw error;

      const inserted = Array.isArray(data) ? data : [];
      state.items = [...inserted, ...state.items];
      state.lastSyncTimestamp = Date.now();

      if (state.activeTab === 'archive') {
        const hasTask = inserted.some((i) => i.type === 'task');
        state.activeTab = hasTask ? 'tasks' : 'notes';
        state.lastMainTab = state.activeTab;
      }

      closeSheet();
      setSyncStatus('idle');
      updateNavigationUI();
      renderActiveView();
      showToast(`Сохранено: ${inserted.length}`);
    } catch (_) {
      state.isSavingReview = false;
      updateReviewSaveButton();
      setSyncStatus('error');
      showToast('Не удалось сохранить карточки');
    }
  }

  // --- Ручное добавление / редактирование в чёрной шторке ---

  function openManualSheet({ item = null, defaultType = null } = {}) {
    if (state.sheetDeleteTimer) {
      clearTimeout(state.sheetDeleteTimer);
      state.sheetDeleteTimer = null;
    }
    state.editingId = item ? item.id : null;
    state.manualType = item ? item.type : (defaultType || (state.activeTab === 'notes' ? 'note' : 'task'));
    state.manualTag = item ? (item.tag || null) : null;
    state.sheetPendingDelete = false;

    dom.manualTitleInput.value = item ? item.title : '';
    dom.manualContentInput.value = item ? (item.content || '') : '';
    const defaultNewDue = !item && state.manualType === 'task' && state.selectedDateFilter
      ? state.selectedDateFilter
      : '';
    dom.manualDueDateInput.value = item && item.type === 'task' && item.due_date
      ? item.due_date
      : defaultNewDue;
    clearManualFormError();

    openSheet('manual');
    showSheetSubView('manual');
    updateManualSheetUI();
    autoResizeTextarea(dom.manualContentInput, 220);
    refreshIcons();

    if (!item) {
      setTimeout(() => dom.manualTitleInput.focus(), 140);
    }
  }

  function showManualFormError(msg) {
    dom.manualFormError.textContent = msg;
    dom.manualFormError.classList.remove('hidden');
  }

  function clearManualFormError() {
    dom.manualFormError.textContent = '';
    dom.manualFormError.classList.add('hidden');
  }

  function renderManualEditActions() {
    const item = state.editingId ? state.items.find((i) => i.id === state.editingId) : null;
    if (!item) {
      dom.manualEditActions.classList.add('hidden');
      dom.manualEditActions.innerHTML = '';
      return;
    }

    dom.manualEditActions.classList.remove('hidden');

    const isPinned = Boolean(item.is_pinned);
    const pinBtnCls = isPinned
      ? 'inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-white text-[#0B0B0D] text-xs font-medium transition'
      : 'inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#1C1C1F] hover:bg-[#28282D] text-white/80 border border-white/[0.06] text-xs font-medium transition';

    const moveLabel = item.type === 'task' ? 'Перенести в заметки' : 'Перенести в задачи';
    const moveIcon = item.type === 'task' ? 'sticky-note' : 'check-square';

    const isArchived = item.status === 'archived';
    const archiveBtnHtml = isArchived
      ? `<button type="button" data-sheet-action="restore" class="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#1C1C1F] hover:bg-[#28282D] text-white/80 border border-white/[0.06] text-xs font-medium transition">
          <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 shrink-0"></i>
          <span>Восстановить</span>
        </button>`
      : `<button type="button" data-sheet-action="archive" class="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#1C1C1F] hover:bg-[#28282D] text-white/80 border border-white/[0.06] text-xs font-medium transition">
          <i data-lucide="archive" class="w-3.5 h-3.5 shrink-0"></i>
          <span>В архив</span>
        </button>`;

    const deleteBtnHtml = state.sheetPendingDelete
      ? `<div class="inline-flex items-center gap-1.5">
          <button type="button" data-sheet-action="delete-confirm" class="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/35 text-xs font-medium transition">
            <i data-lucide="trash-2" class="w-3.5 h-3.5 shrink-0"></i>
            <span>Точно удалить?</span>
          </button>
          <button type="button" data-sheet-action="delete-cancel" class="px-3 h-9 rounded-full bg-[#1C1C1F] hover:bg-[#2A2A2E] text-white/75 text-xs font-medium transition">
            Отмена
          </button>
        </div>`
      : `<button type="button" data-sheet-action="delete-request" class="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#1C1C1F] hover:bg-rose-500/15 text-rose-400 border border-white/[0.06] text-xs font-medium transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5 shrink-0"></i>
          <span>Удалить</span>
        </button>`;

    dom.manualEditActions.innerHTML = `
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" data-sheet-action="toggle-pin" class="${pinBtnCls}">
          <i data-lucide="pin" class="w-3.5 h-3.5 shrink-0"></i>
          <span>${isPinned ? 'Открепить' : 'Закрепить'}</span>
        </button>
        <button type="button" data-sheet-action="toggle-type" class="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-full bg-[#1C1C1F] hover:bg-[#28282D] text-white/80 border border-white/[0.06] text-xs font-medium transition">
          <i data-lucide="${moveIcon}" class="w-3.5 h-3.5 shrink-0"></i>
          <span>${moveLabel}</span>
        </button>
        ${archiveBtnHtml}
        ${deleteBtnHtml}
      </div>
    `;
    refreshIcons();
  }

  function updateManualSheetUI() {
    const isEditing = Boolean(state.editingId);
    const isTask = state.manualType === 'task';

    dom.manualHeading.textContent = isEditing
      ? 'Редактирование'
      : isTask
        ? 'Новая задача'
        : 'Новая заметка';

    dom.manualTypeBtns.forEach((btn) => {
      const active = btn.dataset.manualType === state.manualType;
      btn.className = active
        ? 'manual-type-btn px-3 py-1 rounded-full text-xs font-medium transition bg-white text-[#0B0B0D]'
        : 'manual-type-btn px-3 py-1 rounded-full text-xs font-medium transition text-white/55 hover:text-white';
    });

    dom.manualTitleInput.placeholder = isTask ? 'Что нужно сделать?' : 'Заголовок заметки';
    dom.manualDeadlineRow.classList.toggle('hidden', !isTask);
    dom.manualDueClearBtn.classList.toggle('hidden', !dom.manualDueDateInput.value);

    dom.manualTagPills.innerHTML = ALLOWED_TAGS.map((tag) => {
      const active = state.manualTag === tag;
      const cls = active
        ? 'bg-white text-[#0B0B0D]'
        : 'bg-[#1C1C1F] text-white/65 hover:text-white border border-white/[0.06]';
      return `<button type="button" data-manual-tag="${escapeHtml(tag)}" class="px-3 py-1.5 rounded-full text-xs font-medium transition ${cls}">${escapeHtml(tag)}</button>`;
    }).join('');

    dom.manualSubmitBtn.textContent = isEditing ? 'Сохранить' : 'Добавить';
    renderManualEditActions();
  }

  async function handleManualSubmit(e) {
    e.preventDefault();
    if (!state.user || state.isSubmittingManual) return;

    clearManualFormError();
    const title = dom.manualTitleInput.value.trim().slice(0, MAX_TITLE_LENGTH);
    const content = dom.manualContentInput.value.trim().slice(0, MAX_CONTENT_LENGTH);

    if (!title) {
      showManualFormError('Введите заголовок');
      dom.manualTitleInput.focus();
      return;
    }

    const type = state.manualType === 'note' ? 'note' : 'task';
    const rawDate = dom.manualDueDateInput.value.trim();
    const dueDate = type === 'task' && isValidDateString(rawDate) ? rawDate : null;
    const tag = ALLOWED_TAGS.includes(state.manualTag) ? state.manualTag : null;
    const nowIso = new Date().toISOString();

    state.isSubmittingManual = true;
    dom.manualSubmitBtn.disabled = true;
    setSyncStatus('saving');

    try {
      if (state.editingId) {
        const targetId = state.editingId;
        const { data, error } = await sb
          .from('items')
          .update({
            type,
            title,
            content,
            tag,
            due_date: dueDate,
            is_new: false,
            updated_at: nowIso,
          })
          .eq('id', targetId)
          .eq('user_id', state.user.id)
          .select()
          .single();

        if (error) throw error;

        state.items = state.items.map((item) => (item.id === targetId ? data : item));
        closeSheet();
        setSyncStatus('idle');
        renderActiveView();
        showToast('Изменения сохранены');
      } else {
        const payload = {
          user_id: state.user.id,
          type,
          status: 'active',
          title,
          content,
          tag,
          due_date: dueDate,
          is_pinned: false,
          is_new: false,
          source: 'web',
          created_at: nowIso,
          updated_at: nowIso,
        };

        const { data, error } = await sb
          .from('items')
          .insert(payload)
          .select()
          .single();

        if (error) throw error;

        state.items.unshift(data);
        if (state.activeTab === 'archive') {
          state.activeTab = type === 'note' ? 'notes' : 'tasks';
          state.lastMainTab = state.activeTab;
        }
        closeSheet();
        setSyncStatus('idle');
        updateNavigationUI();
        renderActiveView();
        showToast(type === 'task' ? 'Задача добавлена' : 'Заметка добавлена');
      }
    } catch (_) {
      setSyncStatus('error');
      showManualFormError('Не удалось сохранить. Проверьте подключение');
    } finally {
      state.isSubmittingManual = false;
      dom.manualSubmitBtn.disabled = false;
    }
  }

  // --- Операции над записями ---

  async function mutateItem(itemId, patch, successToast) {
    if (!state.user) return;
    const index = state.items.findIndex((i) => i.id === itemId);
    if (index === -1) return;

    const previous = { ...state.items[index] };
    const nowIso = new Date().toISOString();
    const updated = { ...previous, ...patch, updated_at: nowIso };

    state.items[index] = updated;
    renderActiveView();
    setSyncStatus('saving');

    try {
      const { error } = await sb
        .from('items')
        .update({ ...patch, updated_at: nowIso })
        .eq('id', itemId)
        .eq('user_id', state.user.id);

      if (error) throw error;

      setSyncStatus('idle');
      if (successToast) showToast(successToast);
    } catch (_) {
      state.items[index] = previous;
      renderActiveView();
      if (state.sheetMode === 'manual' && state.editingId === itemId) {
        renderManualEditActions();
      }
      setSyncStatus('error');
      showToast('Не удалось обновить запись');
    }
  }

  async function deleteItem(itemId) {
    if (!state.user) return;
    const index = state.items.findIndex((i) => i.id === itemId);
    if (index === -1) return;

    const removed = state.items[index];
    state.items.splice(index, 1);

    renderActiveView();
    setSyncStatus('saving');

    try {
      const { error } = await sb
        .from('items')
        .delete()
        .eq('id', itemId)
        .eq('user_id', state.user.id);

      if (error) throw error;

      setSyncStatus('idle');
      showToast('Удалено');
    } catch (_) {
      state.items.splice(index, 0, removed);
      renderActiveView();
      setSyncStatus('error');
      showToast('Не удалось удалить запись');
    }
  }

  function handleItemAction(action, itemId) {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    switch (action) {
      case 'toggle-done': {
        const isDone = item.status === 'done';
        mutateItem(
          itemId,
          {
            status: isDone ? 'active' : 'done',
            done_at: isDone ? null : new Date().toISOString(),
          },
          isDone ? 'Задача возвращена в активные' : 'Задача выполнена'
        );
        break;
      }
      case 'edit': {
        if (item.is_new) {
          mutateItem(itemId, { is_new: false }, null);
        }
        const latestItem = state.items.find((i) => i.id === itemId) || item;
        openManualSheet({ item: latestItem });
        break;
      }
      case 'restore': {
        mutateItem(itemId, { status: 'active', done_at: null }, 'Восстановлено');
        break;
      }
      default:
        break;
    }
  }

  // --- Сортировка, фильтры и рендер ---

  function sortActiveTasks(tasks) {
    return [...tasks].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) {
        return a.is_pinned ? -1 : 1;
      }
      const aHasDue = Boolean(a.due_date);
      const bHasDue = Boolean(b.due_date);
      if (aHasDue !== bHasDue) {
        return aHasDue ? -1 : 1;
      }
      if (aHasDue && bHasDue && a.due_date !== b.due_date) {
        return a.due_date.localeCompare(b.due_date);
      }
      return (b.created_at || '').localeCompare(a.created_at || '');
    });
  }

  function sortActiveNotes(notes) {
    return [...notes].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) {
        return a.is_pinned ? -1 : 1;
      }
      return (b.created_at || '').localeCompare(a.created_at || '');
    });
  }

  function updateNavigationUI() {
    const isArchive = state.activeTab === 'archive';
    dom.archiveBackBtn.classList.toggle('hidden', !isArchive);
    dom.syncIndicator.classList.toggle('hidden', isArchive);

    dom.bottomNavBtns.forEach((btn) => {
      const isActive = btn.dataset.navTab === state.activeTab;
      btn.className = isActive
        ? 'bottom-nav-btn justify-self-center py-2 px-3 text-[15px] font-medium text-white transition whitespace-nowrap'
        : 'bottom-nav-btn justify-self-center py-2 px-3 text-[15px] font-normal text-white/40 hover:text-white/70 transition whitespace-nowrap';
    });
  }

  function updateSearchUI() {
    const shouldShowSearch = state.searchOpen || Boolean(state.searchQuery);
    dom.searchWrap.classList.toggle('hidden', !shouldShowSearch);
  }

  function hasActiveFilters() {
    return Boolean(state.searchQuery.trim() || (state.activeTab === 'tasks' && state.selectedDateFilter));
  }

  function matchesSearchQuery(item) {
    const query = state.searchQuery.trim().toLowerCase();
    if (!query) return true;
    const title = (item.title || '').toLowerCase();
    const content = (item.content || '').toLowerCase();
    return title.includes(query) || content.includes(query);
  }

  function resetAllFilters() {
    state.searchQuery = '';
    state.searchOpen = false;
    if (state.activeTab === 'tasks') {
      state.selectedDateFilter = null;
    }
    dom.searchInput.value = '';
    updateSearchUI();
    renderActiveView();
  }

  function switchTab(nextTab) {
    if (state.activeTab === nextTab) return;
    if (nextTab === 'tasks' || nextTab === 'notes') {
      state.lastMainTab = nextTab;
    }
    state.activeTab = nextTab;
    state.pendingArchiveClear = false;
    closeHeaderMenu();
    updateNavigationUI();
    renderActiveView();
  }

  function toggleCalendarExpanded() {
    const nextExpanded = !state.calendarExpanded;
    state.calendarExpanded = nextExpanded;
    if (nextExpanded) {
      const anchor = state.selectedDateFilter
        ? parseLocalDate(state.selectedDateFilter)
        : new Date();
      state.calendarYear = anchor.getFullYear();
      state.calendarMonth = anchor.getMonth();
    }
    renderTasksView();
    refreshIcons();
  }

  function shiftCalendarMonth(delta) {
    const shifted = new Date(state.calendarYear, state.calendarMonth + delta, 1);
    state.calendarYear = shifted.getFullYear();
    state.calendarMonth = shifted.getMonth();
    renderTasksView();
    refreshIcons();
  }

  function renderCalendarDayCell(dateObj, { count = 0, isToday = false, isSelected = false, isOutsideMonth = false } = {}) {
    const dateStr = toLocalDateStr(dateObj);
    const dayNum = dateObj.getDate();

    const cellClasses = isSelected
      ? 'rounded-[13px] bg-[#1E222B] text-white h-[52px] flex flex-col items-center justify-between py-1.5 px-1 transition cursor-pointer min-w-0 active:scale-95'
      : `rounded-[13px] bg-[#F4F5F7] hover:bg-[#EBEDF0] h-[52px] flex flex-col items-center justify-between py-1.5 px-1 transition cursor-pointer min-w-0 active:scale-95${isToday ? ' ring-1 ring-neutral-900/20' : ''}`;

    const badgeHtml = count > 0
      ? `<span class="bg-white rounded-full px-2 py-[1px] text-[11px] font-semibold text-[#2563EB] shadow-[0_1px_2px_rgba(0,0,0,0.06)] tabular-nums leading-tight">${count}</span>`
      : '<span class="h-[15px]" aria-hidden="true"></span>';

    const numClass = isSelected
      ? 'text-[13px] font-medium text-white tabular-nums leading-none'
      : `text-[13px] font-medium ${isOutsideMonth ? 'text-neutral-400' : 'text-neutral-700'} tabular-nums leading-none`;

    const monthWord = MONTH_NAMES_CAPITALIZED_RU[dateObj.getMonth()].toLowerCase();
    const ariaLabel = count > 0
      ? `${dayNum} ${monthWord}, задач: ${count}`
      : `${dayNum} ${monthWord}`;

    return `
      <button
        type="button"
        data-cal-day="${dateStr}"
        class="${cellClasses}"
        aria-pressed="${isSelected ? 'true' : 'false'}"
        aria-label="${escapeHtml(ariaLabel)}"
      >
        ${badgeHtml}
        <span class="${numClass}">${dayNum}</span>
      </button>
    `;
  }

  function renderTasksCalendar(activeTasks) {
    const todayStr = getTodayLocalStr();
    const countByDate = new Map();
    activeTasks.forEach((task) => {
      if (task.due_date) {
        countByDate.set(task.due_date, (countByDate.get(task.due_date) || 0) + 1);
      }
    });

    dom.calClearDateBtn.classList.toggle('hidden', !state.selectedDateFilter);
    dom.calMonthNav.classList.toggle('hidden', !state.calendarExpanded);
    dom.calMonthNav.classList.toggle('flex', state.calendarExpanded);
    dom.calExpandBtn.setAttribute('aria-expanded', state.calendarExpanded ? 'true' : 'false');
    dom.calChevronWrap.style.transform = state.calendarExpanded ? 'rotate(180deg)' : 'rotate(0deg)';

    if (!state.calendarExpanded) {
      const anchor = state.selectedDateFilter
        ? parseLocalDate(state.selectedDateFilter)
        : new Date();
      const anchorMonth = anchor.getMonth();
      dom.calMonthTitle.textContent = `${MONTH_NAMES_CAPITALIZED_RU[anchorMonth]} ${anchor.getFullYear()}`;

      const jsDay = anchor.getDay();
      const mondayOffset = (jsDay + 6) % 7;
      const monday = new Date(anchor.getFullYear(), anchorMonth, anchor.getDate() - mondayOffset);

      const cells = [];
      for (let i = 0; i < 7; i += 1) {
        const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
        const dateStr = toLocalDateStr(d);
        cells.push(
          renderCalendarDayCell(d, {
            count: countByDate.get(dateStr) || 0,
            isToday: dateStr === todayStr,
            isSelected: dateStr === state.selectedDateFilter,
            isOutsideMonth: d.getMonth() !== anchorMonth,
          })
        );
      }
      dom.calDaysGrid.innerHTML = cells.join('');
      return;
    }

    const year = state.calendarYear;
    const month = state.calendarMonth;
    dom.calMonthTitle.textContent = `${MONTH_NAMES_CAPITALIZED_RU[month]} ${year}`;

    const firstDay = new Date(year, month, 1);
    const leadingEmptyCount = (firstDay.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells = [];
    for (let i = 0; i < leadingEmptyCount; i += 1) {
      cells.push('<div class="h-[52px]" aria-hidden="true"></div>');
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const d = new Date(year, month, day);
      const dateStr = toLocalDateStr(d);
      cells.push(
        renderCalendarDayCell(d, {
          count: countByDate.get(dateStr) || 0,
          isToday: dateStr === todayStr,
          isSelected: dateStr === state.selectedDateFilter,
          isOutsideMonth: false,
        })
      );
    }
    dom.calDaysGrid.innerHTML = cells.join('');
  }

  function getItemIconName(item) {
    if (item.tag && TAG_ICON_MAP[item.tag]) {
      return TAG_ICON_MAP[item.tag];
    }
    return item.type === 'note' ? 'file-text' : 'check';
  }

  function renderCategoryCircle(item, { muted = false } = {}) {
    const iconName = getItemIconName(item);
    const circleCls = muted
      ? 'w-11 h-11 rounded-full bg-[#F4F5F7] text-neutral-400 shrink-0 flex items-center justify-center relative'
      : 'w-11 h-11 rounded-full bg-[#1C1C1E] text-white shrink-0 flex items-center justify-center relative';
    const newDotHtml = item.is_new && !muted
      ? '<span class="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#22C55E] ring-2 ring-white" aria-label="Новое из Telegram"></span>'
      : '';

    return `
      <div class="${circleCls}">
        <i data-lucide="${escapeHtml(iconName)}" class="w-[18px] h-[18px]"></i>
        ${newDotHtml}
      </div>
    `;
  }

  function renderWhiteEmptyCard(contentHtml) {
    return `
      <div class="bg-white rounded-[20px] px-5 py-8 border border-black/[0.03] shadow-[0_1px_3px_rgba(0,0,0,0.02)] text-center min-w-0 max-w-full">
        ${contentHtml}
      </div>
    `;
  }

  function renderTaskRow(task, { isDone = false } = {}) {
    const id = escapeHtml(task.id);
    const trimmedContent = (task.content || '').trim();

    if (isDone) {
      return `
        <article data-action="edit" data-id="${id}" class="bg-white rounded-[20px] px-4 py-3.5 border border-black/[0.03] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition min-w-0 max-w-full opacity-75">
          ${renderCategoryCircle(task, { muted: true })}
          <div class="flex-1 min-w-0">
            <p class="text-[15px] font-normal text-neutral-400 line-through leading-snug break-anywhere">${escapeHtml(task.title)}</p>
          </div>
          <div class="shrink-0 flex items-center gap-2.5">
            <button
              type="button"
              data-action="toggle-done"
              data-id="${id}"
              class="w-6 h-6 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0 hover:opacity-80 transition"
              title="Вернуть в активные"
              aria-label="Вернуть задачу в активные"
            >
              <i data-lucide="check" class="w-3.5 h-3.5"></i>
            </button>
          </div>
        </article>
      `;
    }

    const pinHtml = task.is_pinned
      ? '<i data-lucide="pin" class="inline w-3 h-3 text-neutral-400 mr-1 -translate-y-[1px]" aria-label="Закреплено"></i>'
      : '';
    const due = task.due_date ? formatDueDate(task.due_date) : null;

    const subtitleParts = [];
    if (trimmedContent) {
      subtitleParts.push(`<span class="truncate min-w-0">${escapeHtml(trimmedContent)}</span>`);
    }
    if (due) {
      if (trimmedContent) {
        subtitleParts.push('<span class="shrink-0 text-neutral-300">·</span>');
      }
      const dueCls = due.isOverdue
        ? 'shrink-0 tabular-nums text-rose-500 font-medium'
        : 'shrink-0 tabular-nums';
      subtitleParts.push(`<span class="${dueCls}">${escapeHtml(due.label)}</span>`);
    }
    const subtitleHtml = subtitleParts.length > 0
      ? `<div class="text-xs font-normal text-neutral-400 mt-0.5 flex items-center gap-1.5 min-w-0">${subtitleParts.join('')}</div>`
      : '';

    return `
      <article data-action="edit" data-id="${id}" class="bg-white rounded-[20px] px-4 py-3.5 border border-black/[0.03] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition min-w-0 max-w-full">
        ${renderCategoryCircle(task)}

        <div class="flex-1 min-w-0">
          <p class="text-[15px] font-medium text-neutral-900 leading-snug break-anywhere">${pinHtml}${escapeHtml(task.title)}</p>
          ${subtitleHtml}
        </div>

        <div class="shrink-0 flex items-center gap-2.5">
          <button
            type="button"
            data-action="toggle-done"
            data-id="${id}"
            class="w-6 h-6 rounded-full border-2 border-neutral-200 hover:border-neutral-900 bg-white flex items-center justify-center shrink-0 transition"
            title="Отметить выполненной"
            aria-label="Выполнить задачу"
          ></button>
        </div>
      </article>
    `;
  }

  function renderNoteRow(note) {
    const id = escapeHtml(note.id);
    const content = (note.content || '').trim();
    const pinHtml = note.is_pinned
      ? '<i data-lucide="pin" class="inline w-3 h-3 text-neutral-400 mr-1 -translate-y-[1px]" aria-label="Закреплено"></i>'
      : '';
    const dateLabel = note.created_at ? formatCreatedDate(note.created_at) : '';

    const subtitleParts = [];
    if (content) {
      subtitleParts.push(`<span class="truncate min-w-0">${escapeHtml(content)}</span>`);
    }
    if (dateLabel) {
      if (content) {
        subtitleParts.push('<span class="shrink-0 text-neutral-300">·</span>');
      }
      subtitleParts.push(`<span class="shrink-0 tabular-nums">${escapeHtml(dateLabel)}</span>`);
    }
    const subtitleHtml = subtitleParts.length > 0
      ? `<div class="text-xs font-normal text-neutral-400 mt-0.5 flex items-center gap-1.5 min-w-0">${subtitleParts.join('')}</div>`
      : '';

    return `
      <article data-action="edit" data-id="${id}" class="bg-white rounded-[20px] px-4 py-3.5 border border-black/[0.03] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition min-w-0 max-w-full">
        ${renderCategoryCircle(note)}

        <div class="flex-1 min-w-0">
          <h3 class="text-[15px] font-medium text-neutral-900 leading-snug break-anywhere">${pinHtml}${escapeHtml(note.title)}</h3>
          ${subtitleHtml}
        </div>

        <div class="shrink-0 flex items-center gap-2.5">
          <i data-lucide="chevron-right" class="w-4 h-4 text-neutral-300"></i>
        </div>
      </article>
    `;
  }

  function renderArchiveRow(item) {
    const id = escapeHtml(item.id);
    const content = (item.content || '').trim();
    const typeLabel = item.type === 'task' ? 'Задача' : 'Заметка';
    const dateLabel = item.created_at ? formatCreatedDate(item.created_at) : '';

    const subtitleParts = [`<span class="shrink-0">${typeLabel}</span>`];
    if (content) {
      subtitleParts.push('<span class="shrink-0 text-neutral-300">·</span>');
      subtitleParts.push(`<span class="truncate min-w-0">${escapeHtml(content)}</span>`);
    }
    if (dateLabel) {
      subtitleParts.push('<span class="shrink-0 text-neutral-300">·</span>');
      subtitleParts.push(`<span class="shrink-0 tabular-nums">${escapeHtml(dateLabel)}</span>`);
    }

    return `
      <article data-action="edit" data-id="${id}" class="bg-white rounded-[20px] px-4 py-3.5 border border-black/[0.03] shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex items-center gap-3.5 cursor-pointer active:scale-[0.99] transition min-w-0 max-w-full">
        ${renderCategoryCircle(item)}

        <div class="flex-1 min-w-0">
          <h3 class="text-[15px] font-medium text-neutral-900 leading-snug break-anywhere">${escapeHtml(item.title)}</h3>
          <div class="text-xs font-normal text-neutral-400 mt-0.5 flex items-center gap-1.5 min-w-0">
            ${subtitleParts.join('')}
          </div>
        </div>

        <div class="shrink-0 flex items-center gap-2">
          <button
            type="button"
            data-action="restore"
            data-id="${id}"
            class="w-8 h-8 rounded-full bg-[#F4F5F7] text-neutral-600 hover:bg-[#E5E7EB] hover:text-neutral-900 flex items-center justify-center transition shrink-0"
            title="Восстановить в активные"
            aria-label="Восстановить в активные"
          >
            <i data-lucide="rotate-ccw" class="w-3.5 h-3.5"></i>
          </button>
          <i data-lucide="chevron-right" class="w-4 h-4 text-neutral-300"></i>
        </div>
      </article>
    `;
  }

  function renderFilteredEmptyState() {
    return renderWhiteEmptyCard(`
      <p class="text-sm font-medium text-neutral-900">Ничего не найдено</p>
      <p class="text-xs font-normal text-neutral-400 mt-1">Попробуйте изменить запрос или сбросить фильтр</p>
      <button type="button" data-action="reset-filters" class="mt-3 px-4 py-1.5 rounded-full bg-[#F4F5F7] hover:bg-[#E5E7EB] text-xs font-medium text-neutral-800 transition">
        Сбросить фильтры
      </button>
    `);
  }

  function renderTasksView() {
    const todayStr = getTodayLocalStr();
    const startOfToday = getStartOfTodayLocal();

    dom.tasksCalendarCard.classList.remove('hidden');
    dom.notesHeaderRow.classList.add('hidden');
    dom.itemsSectionHeading.classList.remove('hidden');

    const activeTasks = sortActiveTasks(
      state.items.filter((i) => i.type === 'task' && i.status === 'active')
    );

    renderTasksCalendar(activeTasks);

    const dateScopedTasks = state.selectedDateFilter
      ? activeTasks.filter((t) => t.due_date === state.selectedDateFilter)
      : activeTasks;
    const filteredActiveTasks = dateScopedTasks.filter(matchesSearchQuery);

    if (state.selectedDateFilter) {
      if (state.selectedDateFilter === todayStr) {
        dom.itemsSectionTitle.textContent = 'Задачи на сегодня';
      } else {
        const dueLabel = formatDueDate(state.selectedDateFilter)?.label || state.selectedDateFilter;
        dom.itemsSectionTitle.textContent = `Задачи · ${dueLabel}`;
      }
    } else if (state.searchQuery.trim()) {
      dom.itemsSectionTitle.textContent = 'Найденные задачи';
    } else {
      dom.itemsSectionTitle.textContent = 'Все задачи';
    }
    dom.itemsSectionCount.textContent = String(filteredActiveTasks.length);

    if (activeTasks.length === 0 && !state.selectedDateFilter) {
      dom.itemsList.innerHTML = renderWhiteEmptyCard(`
        <p class="text-sm font-medium text-neutral-900">Нет активных задач</p>
        <p class="text-xs font-normal text-neutral-400 mt-1">Нажмите на микрофон внизу или «+» сверху</p>
      `);
    } else if (filteredActiveTasks.length === 0) {
      if (state.selectedDateFilter && !state.searchQuery.trim()) {
        dom.itemsList.innerHTML = renderWhiteEmptyCard(`
          <p class="text-sm font-medium text-neutral-900">На этот день задач нет</p>
          <p class="text-xs font-normal text-neutral-400 mt-1">Добавьте задачу на выбранную дату или вернитесь ко всем</p>
          <div class="mt-3 flex items-center justify-center gap-2">
            <button type="button" data-action="reset-filters" class="px-4 py-1.5 rounded-full bg-[#F4F5F7] hover:bg-[#E5E7EB] text-xs font-medium text-neutral-800 transition">
              Показать все
            </button>
            <button type="button" data-action="quick-add-date" class="px-4 py-1.5 rounded-full bg-neutral-900 hover:bg-neutral-800 text-xs font-medium text-white transition">
              Добавить
            </button>
          </div>
        `);
      } else {
        dom.itemsList.innerHTML = renderFilteredEmptyState();
      }
    } else {
      dom.itemsList.innerHTML = filteredActiveTasks.map((t) => renderTaskRow(t)).join('');
    }

    const showDoneToday = !state.selectedDateFilter || state.selectedDateFilter === todayStr;
    const allDoneTodayTasks = showDoneToday
      ? state.items
          .filter((i) => {
            if (i.type !== 'task' || i.status !== 'done') return false;
            const doneDate = new Date(i.done_at || i.updated_at || i.created_at);
            return doneDate >= startOfToday;
          })
          .sort((a, b) => (b.done_at || b.updated_at || '').localeCompare(a.done_at || a.updated_at || ''))
      : [];
    const doneTodayTasks = allDoneTodayTasks.filter(matchesSearchQuery);

    if (doneTodayTasks.length > 0) {
      dom.doneTodaySection.classList.remove('hidden');
      dom.doneTodayLabel.textContent = `Выполнено сегодня (${doneTodayTasks.length})`;
      dom.doneTodayList.classList.toggle('hidden', !state.doneTodayExpanded);
      dom.doneTodayChevronWrap.style.transform = state.doneTodayExpanded ? 'rotate(180deg)' : 'rotate(0deg)';
      dom.doneTodayList.innerHTML = doneTodayTasks
        .map((t) => renderTaskRow(t, { isDone: true }))
        .join('');
    } else {
      dom.doneTodaySection.classList.add('hidden');
      dom.doneTodayList.innerHTML = '';
    }
  }

  function renderNotesView() {
    dom.tasksCalendarCard.classList.add('hidden');
    dom.notesHeaderRow.classList.remove('hidden');
    dom.itemsSectionHeading.classList.add('hidden');
    dom.doneTodaySection.classList.add('hidden');
    dom.doneTodayList.innerHTML = '';

    const activeNotes = sortActiveNotes(
      state.items.filter((i) => i.type === 'note' && i.status === 'active')
    );
    const filteredNotes = activeNotes.filter(matchesSearchQuery);

    dom.notesCountPill.textContent = state.searchQuery.trim()
      ? `${filteredNotes.length} из ${activeNotes.length}`
      : String(activeNotes.length);

    if (activeNotes.length === 0) {
      dom.itemsList.innerHTML = renderWhiteEmptyCard(`
        <p class="text-sm font-medium text-neutral-900">Заметок пока нет</p>
        <p class="text-xs font-normal text-neutral-400 mt-1">Надиктуйте мысль или нажмите «+» сверху</p>
      `);
    } else if (filteredNotes.length === 0) {
      dom.itemsList.innerHTML = renderFilteredEmptyState();
    } else {
      dom.itemsList.innerHTML = filteredNotes.map((n) => renderNoteRow(n)).join('');
    }
  }

  function renderArchiveView() {
    dom.tasksCalendarCard.classList.add('hidden');
    dom.notesHeaderRow.classList.add('hidden');
    dom.itemsSectionHeading.classList.add('hidden');

    dom.archiveTypeBtns.forEach((btn) => {
      const isActive = btn.dataset.archiveType === state.archiveTypeFilter;
      btn.className = isActive
        ? 'archive-type-btn px-3 py-1 rounded-full text-xs font-medium transition bg-neutral-900 text-white'
        : 'archive-type-btn px-3 py-1 rounded-full text-xs font-medium transition text-neutral-500 hover:text-neutral-900';
    });

    const allArchived = state.items
      .filter((i) => i.status === 'archived')
      .sort((a, b) =>
        (b.done_at || b.updated_at || b.created_at || '').localeCompare(
          a.done_at || a.updated_at || a.created_at || ''
        )
      );

    const byType = state.archiveTypeFilter === 'all'
      ? allArchived
      : allArchived.filter((i) => i.type === state.archiveTypeFilter);

    const filtered = byType.filter(matchesSearchQuery);

    dom.archiveCountPill.textContent = state.searchQuery.trim() || state.archiveTypeFilter !== 'all'
      ? `${filtered.length} из ${allArchived.length}`
      : String(allArchived.length);

    if (allArchived.length === 0) {
      dom.archiveClearWrap.innerHTML = '';
    } else if (state.pendingArchiveClear) {
      dom.archiveClearWrap.innerHTML = `
        <button type="button" data-archive-clear="confirm" class="px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-medium transition">
          Точно очистить (${allArchived.length})?
        </button>
        <button type="button" data-archive-clear="cancel" class="w-8 h-8 rounded-full bg-white text-neutral-500 hover:text-neutral-900 flex items-center justify-center transition" title="Отмена" aria-label="Отменить очистку">
          <i data-lucide="x" class="w-3.5 h-3.5"></i>
        </button>
      `;
    } else {
      dom.archiveClearWrap.innerHTML = `
        <button type="button" data-archive-clear="request" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-medium transition">
          <i data-lucide="trash-2" class="w-3.5 h-3.5 shrink-0"></i>
          <span>Очистить архив</span>
        </button>
      `;
    }

    if (allArchived.length === 0) {
      dom.archiveList.innerHTML = renderWhiteEmptyCard(`
        <p class="text-sm font-medium text-neutral-900">Архив пуст</p>
        <p class="text-xs font-normal text-neutral-400 mt-1">Завершённые за прошлые дни задачи и архивные заметки появятся здесь</p>
      `);
    } else if (filtered.length === 0) {
      dom.archiveList.innerHTML = renderFilteredEmptyState();
    } else {
      dom.archiveList.innerHTML = filtered.map((item) => renderArchiveRow(item)).join('');
    }
  }

  async function clearAllArchived() {
    if (!state.user) return;
    const archivedItems = state.items.filter((i) => i.status === 'archived');
    if (archivedItems.length === 0) return;

    const snapshot = [...state.items];
    state.items = state.items.filter((i) => i.status !== 'archived');
    state.pendingArchiveClear = false;
    if (state.archiveClearTimer) {
      clearTimeout(state.archiveClearTimer);
      state.archiveClearTimer = null;
    }

    renderActiveView();
    setSyncStatus('saving');

    try {
      const { error } = await sb
        .from('items')
        .delete()
        .eq('user_id', state.user.id)
        .eq('status', 'archived');

      if (error) throw error;

      setSyncStatus('idle');
      showToast('Архив очищен');
    } catch (_) {
      state.items = snapshot;
      renderActiveView();
      setSyncStatus('error');
      showToast('Не удалось очистить архив');
    }
  }

  function renderActiveView() {
    const archivedCount = state.items.filter((i) => i.status === 'archived').length;
    dom.menuArchiveCount.textContent = String(archivedCount);

    const isArchive = state.activeTab === 'archive';
    dom.viewTasksNotes.classList.toggle('hidden', isArchive);
    dom.viewArchive.classList.toggle('hidden', !isArchive);

    if (state.activeTab === 'tasks') {
      renderTasksView();
    } else if (state.activeTab === 'notes') {
      renderNotesView();
    } else {
      renderArchiveView();
    }

    refreshIcons();
  }

  // --- Экспорт и Импорт JSON ---

  function handleExportJson() {
    closeHeaderMenu();
    const payload = {
      app: 'Klentask',
      version: 1,
      exported_at: new Date().toISOString(),
      items: state.items.map(({ user_id, ...rest }) => rest),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `klentask-backup-${getTodayLocalStr()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    showToast(`Экспортировано записей: ${state.items.length}`);
  }

  function triggerImportJson() {
    closeHeaderMenu();
    dom.importFileInput.click();
  }

  function normalizeIsoTimestamp(val, fallback) {
    if (typeof val !== 'string' || !val.trim()) return fallback;
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
  }

  function normalizeImportedItem(raw, userId, nowIso) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

    const title = typeof raw.title === 'string' ? raw.title.trim() : '';
    if (!title) return null;

    const type = raw.type === 'note' ? 'note' : raw.type === 'task' ? 'task' : null;
    if (!type) return null;

    const status = ['active', 'done', 'archived'].includes(raw.status) ? raw.status : 'active';
    const content = typeof raw.content === 'string' ? raw.content.slice(0, MAX_CONTENT_LENGTH) : '';
    const tag = ALLOWED_TAGS.includes(raw.tag) ? raw.tag : null;
    const dueDate = type === 'task' && isValidDateString(raw.due_date) ? raw.due_date : null;
    const isPinned = Boolean(raw.is_pinned);
    const isNew = Boolean(raw.is_new);
    const source = ['web', 'tg_voice', 'tg_text'].includes(raw.source) ? raw.source : 'web';
    const tgBatchId = typeof raw.tg_batch_id === 'string' && raw.tg_batch_id.trim()
      ? raw.tg_batch_id.trim().slice(0, 64)
      : null;
    const createdAt = normalizeIsoTimestamp(raw.created_at, nowIso);
    const updatedAt = normalizeIsoTimestamp(raw.updated_at, nowIso);
    const doneAt = status === 'done'
      ? normalizeIsoTimestamp(raw.done_at, nowIso)
      : status === 'archived' && raw.done_at
        ? normalizeIsoTimestamp(raw.done_at, null)
        : null;

    return {
      user_id: userId,
      type,
      status,
      title: title.slice(0, MAX_TITLE_LENGTH),
      content,
      tag,
      due_date: dueDate,
      is_pinned: isPinned,
      is_new: isNew,
      source,
      tg_batch_id: tgBatchId,
      created_at: createdAt,
      updated_at: updatedAt,
      done_at: doneAt,
    };
  }

  async function handleImportFileChange(e) {
    const file = e.target.files?.[0];
    dom.importFileInput.value = '';
    if (!file || !state.user) return;

    if (file.size > MAX_IMPORT_FILE_BYTES) {
      showToast('Файл слишком большой (максимум 5 МБ)');
      return;
    }

    let parsed;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch (_) {
      showToast('Неверный формат JSON-файла');
      return;
    }

    const rawItems = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray(parsed.items)
        ? parsed.items
        : null;

    if (!rawItems) {
      showToast('Файл не содержит список записей');
      return;
    }

    if (rawItems.length > MAX_IMPORT_ITEMS) {
      showToast(`Слишком много записей (максимум ${MAX_IMPORT_ITEMS})`);
      return;
    }

    const nowIso = new Date().toISOString();
    const validRows = [];
    let skippedCount = 0;

    rawItems.forEach((raw) => {
      const normalized = normalizeImportedItem(raw, state.user.id, nowIso);
      if (normalized) {
        validRows.push(normalized);
      } else {
        skippedCount += 1;
      }
    });

    if (validRows.length === 0) {
      showToast('В файле нет корректных записей');
      return;
    }

    setSyncStatus('saving');
    showToast('Импорт записей…');

    try {
      const chunkSize = 100;
      for (let i = 0; i < validRows.length; i += chunkSize) {
        const chunk = validRows.slice(i, i + chunkSize);
        const { error } = await sb.from('items').insert(chunk);
        if (error) throw error;
      }

      await loadItems({ showSpinner: false });
      const msg = skippedCount > 0
        ? `Импортировано: ${validRows.length} (пропущено: ${skippedCount})`
        : `Импортировано записей: ${validRows.length}`;
      showToast(msg);
    } catch (_) {
      setSyncStatus('error');
      showToast('Ошибка при импорте в базу');
    }
  }

  // --- Подписка на события ---

  function bindEvents() {
    dom.loginForm.addEventListener('submit', handleLoginSubmit);

    // Верхняя панель и меню «•••»
    dom.archiveBackBtn.addEventListener('click', () => {
      switchTab(state.lastMainTab || 'tasks');
    });

    dom.headerAddBtn.addEventListener('click', () => {
      openManualSheet();
    });

    dom.headerMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dom.headerMenuPopover.classList.toggle('hidden');
    });

    dom.menuSearchBtn.addEventListener('click', () => {
      closeHeaderMenu();
      state.searchOpen = true;
      updateSearchUI();
      setTimeout(() => dom.searchInput.focus(), 40);
    });

    dom.menuArchiveBtn.addEventListener('click', () => {
      switchTab('archive');
    });

    dom.menuRefreshBtn.addEventListener('click', () => {
      closeHeaderMenu();
      loadItems({ showSpinner: true });
    });

    dom.menuExportBtn.addEventListener('click', handleExportJson);
    dom.menuImportBtn.addEventListener('click', triggerImportJson);
    dom.menuLogoutBtn.addEventListener('click', handleLogout);
    dom.importFileInput.addEventListener('change', handleImportFileChange);

    // Поиск и календарь
    dom.searchInput.addEventListener('input', () => {
      state.searchQuery = dom.searchInput.value;
      updateSearchUI();
      renderActiveView();
    });

    dom.searchCloseBtn.addEventListener('click', () => {
      state.searchQuery = '';
      state.searchOpen = false;
      dom.searchInput.value = '';
      updateSearchUI();
      renderActiveView();
    });

    dom.calExpandBtn.addEventListener('click', toggleCalendarExpanded);
    dom.calStripHandle.addEventListener('click', toggleCalendarExpanded);

    dom.calPrevMonthBtn.addEventListener('click', () => shiftCalendarMonth(-1));
    dom.calNextMonthBtn.addEventListener('click', () => shiftCalendarMonth(1));

    dom.calClearDateBtn.addEventListener('click', () => {
      state.selectedDateFilter = null;
      renderActiveView();
    });

    dom.calDaysGrid.addEventListener('click', (e) => {
      const dayBtn = e.target.closest('[data-cal-day]');
      if (!dayBtn) return;
      const dateStr = dayBtn.dataset.calDay;
      if (!isValidDateString(dateStr)) return;

      state.selectedDateFilter = state.selectedDateFilter === dateStr ? null : dateStr;
      renderActiveView();
    });

    // Нижняя чёрная панель (3 кнопки)
    dom.bottomNavBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
    });

    dom.voiceCaptureBtn.addEventListener('click', () => {
      startVoiceRecording();
    });

    // Голосовая запись и шторка
    dom.voiceCancelBtn.addEventListener('click', closeSheet);
    dom.voiceDoneBtn.addEventListener('click', finishVoiceRecording);

    dom.voiceErrorRetryBtn.addEventListener('click', startVoiceRecording);
    dom.voiceErrorManualBtn.addEventListener('click', () => {
      cleanupVoiceSession(true);
      openManualSheet();
    });
    dom.voiceErrorCloseBtn.addEventListener('click', closeSheet);

    // Предпросмотр распознанных карточек
    dom.reviewCardsList.addEventListener('input', (e) => {
      const target = e.target;
      const uid = target.dataset?.uid;
      const field = target.dataset?.reviewField;
      if (!uid || !field) return;

      const draft = state.reviewItems.find((item) => item._uid === uid);
      if (!draft) return;

      if (field === 'title') {
        draft.title = target.value.slice(0, MAX_TITLE_LENGTH);
      } else if (field === 'content') {
        draft.content = target.value.slice(0, MAX_CONTENT_LENGTH);
        autoResizeTextarea(target, 150);
      } else if (field === 'due_date') {
        draft.due_date = isValidDateString(target.value) ? target.value : null;
      }
    });

    dom.reviewCardsList.addEventListener('change', (e) => {
      const target = e.target;
      if (target.dataset?.reviewField === 'due_date') {
        renderReviewCards();
      }
    });

    dom.reviewCardsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-review-action]');
      if (!btn) return;
      const { reviewAction, uid, type, tag } = btn.dataset;
      const index = state.reviewItems.findIndex((item) => item._uid === uid);
      if (index === -1) return;

      if (reviewAction === 'remove') {
        state.reviewItems.splice(index, 1);
        renderReviewCards();
      } else if (reviewAction === 'set-type') {
        const nextType = type === 'note' ? 'note' : 'task';
        state.reviewItems[index].type = nextType;
        if (nextType === 'note') {
          state.reviewItems[index].due_date = null;
        }
        renderReviewCards();
      } else if (reviewAction === 'toggle-tag') {
        state.reviewItems[index].tag = state.reviewItems[index].tag === tag ? null : tag;
        renderReviewCards();
      } else if (reviewAction === 'clear-date') {
        state.reviewItems[index].due_date = null;
        renderReviewCards();
      }
    });

    dom.reviewAddCardBtn.addEventListener('click', () => {
      state.reviewItems.push(createReviewDraft({ type: 'task' }));
      renderReviewCards();
      const inputs = dom.reviewCardsList.querySelectorAll('input[data-review-field="title"]');
      const last = inputs[inputs.length - 1];
      if (last) last.focus();
    });

    dom.reviewRerecordBtn.addEventListener('click', startVoiceRecording);
    dom.reviewCancelBtn.addEventListener('click', closeSheet);
    dom.reviewSaveBtn.addEventListener('click', saveReviewedItems);

    // Ручное добавление / редактирование в шторке
    dom.manualTypeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.manualType = btn.dataset.manualType === 'note' ? 'note' : 'task';
        updateManualSheetUI();
      });
    });

    dom.manualContentInput.addEventListener('input', () => {
      autoResizeTextarea(dom.manualContentInput, 180);
    });

    dom.manualContentInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        dom.manualForm.requestSubmit();
      }
    });

    dom.manualTagPills.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-manual-tag]');
      if (!btn) return;
      const clicked = btn.dataset.manualTag;
      state.manualTag = state.manualTag === clicked ? null : clicked;
      updateManualSheetUI();
    });

    dom.manualDueDateInput.addEventListener('change', () => {
      dom.manualDueClearBtn.classList.toggle('hidden', !dom.manualDueDateInput.value);
    });

    dom.manualDueClearBtn.addEventListener('click', () => {
      dom.manualDueDateInput.value = '';
      dom.manualDueClearBtn.classList.add('hidden');
    });

    dom.manualDeadlineRow.addEventListener('click', (e) => {
      const quickBtn = e.target.closest('[data-manual-quick-date]');
      if (!quickBtn) return;
      const mode = quickBtn.dataset.manualQuickDate;
      dom.manualDueDateInput.value = mode === 'today' ? getTodayLocalStr() : getTomorrowLocalStr();
      dom.manualDueClearBtn.classList.remove('hidden');
    });

    dom.manualForm.addEventListener('submit', handleManualSubmit);
    dom.manualCancelBtn.addEventListener('click', closeSheet);

    dom.manualEditActions.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sheet-action]');
      if (!btn || !state.editingId) return;
      const item = state.items.find((i) => i.id === state.editingId);
      if (!item) return;

      const sheetAction = btn.dataset.sheetAction;
      if (sheetAction !== 'delete-request' && sheetAction !== 'delete-confirm') {
        clearSheetPendingDelete();
      }

      switch (sheetAction) {
        case 'toggle-pin': {
          const nextPinned = !item.is_pinned;
          mutateItem(item.id, { is_pinned: nextPinned }, nextPinned ? 'Закреплено' : 'Откреплено');
          renderManualEditActions();
          break;
        }
        case 'toggle-type': {
          const nextType = item.type === 'task' ? 'note' : 'task';
          const patch = nextType === 'note' ? { type: 'note', due_date: null } : { type: 'task' };
          mutateItem(
            item.id,
            patch,
            nextType === 'note' ? 'Перенесено в заметки' : 'Перенесено в задачи'
          );
          closeSheet();
          break;
        }
        case 'archive': {
          mutateItem(
            item.id,
            { status: 'archived' },
            item.type === 'note' ? 'Заметка отправлена в архив' : 'Задача отправлена в архив'
          );
          closeSheet();
          break;
        }
        case 'restore': {
          mutateItem(item.id, { status: 'active', done_at: null }, 'Восстановлено');
          closeSheet();
          break;
        }
        case 'delete-request': {
          e.stopPropagation();
          state.sheetPendingDelete = true;
          if (state.sheetDeleteTimer) clearTimeout(state.sheetDeleteTimer);
          state.sheetDeleteTimer = setTimeout(() => {
            clearSheetPendingDelete();
          }, 4500);
          renderManualEditActions();
          break;
        }
        case 'delete-cancel': {
          clearSheetPendingDelete();
          break;
        }
        case 'delete-confirm': {
          const targetId = item.id;
          closeSheet();
          deleteItem(targetId);
          break;
        }
        default:
          break;
      }
    });

    dom.darkSheetBackdrop.addEventListener('click', () => {
      if (state.sheetMode === 'manual') {
        closeSheet();
      }
    });

    // Списки, архив и сворачиваемый блок
    dom.doneTodayToggle.addEventListener('click', () => {
      state.doneTodayExpanded = !state.doneTodayExpanded;
      renderTasksView();
      refreshIcons();
    });

    dom.archiveTypeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.archiveTypeFilter = btn.dataset.archiveType || 'all';
        renderActiveView();
      });
    });

    dom.archiveClearWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-archive-clear]');
      if (!btn) return;
      const mode = btn.dataset.archiveClear;
      if (mode === 'request') {
        state.pendingArchiveClear = true;
        if (state.archiveClearTimer) clearTimeout(state.archiveClearTimer);
        state.archiveClearTimer = setTimeout(() => {
          if (state.pendingArchiveClear) {
            state.pendingArchiveClear = false;
            renderActiveView();
          }
        }, 4500);
        renderActiveView();
      } else if (mode === 'cancel') {
        clearPendingArchiveClear();
      } else if (mode === 'confirm') {
        clearAllArchived();
      }
    });

    const handleListClick = (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      e.stopPropagation();
      const { action, id } = actionBtn.dataset;
      if (action === 'reset-filters') {
        resetAllFilters();
        return;
      }
      if (action === 'quick-add-date') {
        openManualSheet({ defaultType: 'task' });
        return;
      }
      if (action && id) {
        handleItemAction(action, id);
      }
    };

    dom.itemsList.addEventListener('click', handleListClick);
    dom.doneTodayList.addEventListener('click', handleListClick);
    dom.archiveList.addEventListener('click', handleListClick);

    // Глобальные закрытия
    document.addEventListener('click', (e) => {
      if (!dom.headerMenuBtn.contains(e.target) && !dom.headerMenuPopover.contains(e.target)) {
        closeHeaderMenu();
      }
      if (state.sheetPendingDelete && !e.target.closest('[data-sheet-action^="delete-"]')) {
        clearSheetPendingDelete();
      }
      if (state.pendingArchiveClear && !e.target.closest('[data-archive-clear]')) {
        clearPendingArchiveClear();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeHeaderMenu();
        clearPendingArchiveClear();
        if (state.sheetMode === 'manual') {
          closeSheet();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        maybeAutoRefresh();
      }
    });

    window.addEventListener('focus', () => {
      maybeAutoRefresh();
    });
  }

  // --- Инициализация ---

  async function init() {
    refreshIcons();
    bindEvents();

    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      showScreen('login');
      showLoginError('Не удалось загрузить библиотеку Supabase. Проверьте интернет.');
      return;
    }

    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    sb.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_OUT') {
        resetWorkspaceOnSignOut();
        showScreen('login');
      } else if (event === 'SIGNED_IN' && session?.user) {
        await enterAuthenticatedApp(session.user);
      }
    });

    try {
      const { data, error } = await sb.auth.getSession();
      if (error || !data?.session?.user) {
        showScreen('login');
        return;
      }
      await enterAuthenticatedApp(data.session.user);
    } catch (_) {
      showScreen('login');
    }
  }

  init();
})();
