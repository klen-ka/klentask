(() => {
  'use strict';

  // Подключение Supabase (только публичный ANON KEY)
  const SUPABASE_URL = 'https://pbgagvfpygnxjnhsboii.supabase.co';
  const SUPABASE_ANON_KEY = 'sb_publishable__mzhBT9Vuxu46LhMjvt1DQ_cvgu_2ej';

  const ALLOWED_TAGS = ['Работа', 'Семья', 'Личное', 'Идеи', 'Покупки'];
  const AUTO_REFRESH_COOLDOWN_MS = 5000;
  const MAX_TITLE_LENGTH = 240;
  const MAX_CONTENT_LENGTH = 20000;
  const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_IMPORT_ITEMS = 2000;
  const MONTH_NAMES_RU = [
    'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
    'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'
  ];
  const SHORT_MONTHS_RU = [
    'янв', 'фев', 'мар', 'апр', 'мая', 'июн',
    'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'
  ];

  const state = {
    user: null,
    items: [],
    activeTab: 'tasks', // 'tasks' | 'notes' | 'archive'
    formType: 'task',   // 'task' | 'note'
    editingId: null,
    selectedDueDate: null,
    selectedTag: null,
    searchQuery: '',
    selectedFilterTag: null, // null | one of ALLOWED_TAGS
    archiveTypeFilter: 'all', // 'all' | 'task' | 'note'
    calendarMonth: new Date().getMonth(),
    calendarYear: new Date().getFullYear(),
    doneTodayExpanded: false,
    pendingDeleteId: null,
    pendingArchiveClear: false,
    expandedNoteIds: new Set(),
    syncStatus: 'idle', // 'idle' | 'saving' | 'error'
    loadedUserId: null,
    lastSyncTimestamp: 0,
    toastTimer: null,
    deleteResetTimer: null,
    archiveClearTimer: null,
    isSubmitting: false,
    isLoadingItems: false,
  };

  let sb = null;

  // DOM-элементы
  const dom = {
    authLoadingScreen: document.getElementById('auth-loading-screen'),
    authLoginScreen: document.getElementById('auth-login-screen'),
    appShell: document.getElementById('app-shell'),

    loginForm: document.getElementById('login-form'),
    loginEmail: document.getElementById('login-email'),
    loginPassword: document.getElementById('login-password'),
    loginError: document.getElementById('login-error'),
    loginSubmitBtn: document.getElementById('login-submit-btn'),

    dockNavBtns: document.querySelectorAll('.dock-nav-btn'),
    mobileNavBtns: document.querySelectorAll('.mobile-nav-btn'),
    desktopExportBtn: document.getElementById('desktop-export-btn'),
    desktopImportBtn: document.getElementById('desktop-import-btn'),
    desktopLogoutBtn: document.getElementById('desktop-logout-btn'),
    mobileMenuBtn: document.getElementById('mobile-menu-btn'),
    mobileMenuPopover: document.getElementById('mobile-menu-popover'),
    mobileExportBtn: document.getElementById('mobile-export-btn'),
    mobileImportBtn: document.getElementById('mobile-import-btn'),
    mobileLogoutBtn: document.getElementById('mobile-logout-btn'),
    importFileInput: document.getElementById('import-file-input'),

    sectionTitle: document.getElementById('section-title'),
    searchInput: document.getElementById('search-input'),
    searchClearBtn: document.getElementById('search-clear-btn'),
    tagFilterBtns: document.querySelectorAll('.tag-filter-btn'),
    syncIndicator: document.getElementById('sync-indicator'),
    syncDot: document.getElementById('sync-dot'),
    syncIconIdle: document.getElementById('sync-icon-idle'),
    syncIconSaving: document.getElementById('sync-icon-saving'),
    syncIconError: document.getElementById('sync-icon-error'),
    syncText: document.getElementById('sync-text'),
    refreshBtn: document.getElementById('refresh-btn'),
    refreshIconWrap: document.getElementById('refresh-icon-wrap'),

    viewWorkspace: document.getElementById('view-workspace'),
    viewArchive: document.getElementById('view-archive'),
    archiveTypeBtns: document.querySelectorAll('.archive-type-btn'),
    archiveCountPill: document.getElementById('archive-count-pill'),
    archiveClearWrap: document.getElementById('archive-clear-wrap'),
    archiveList: document.getElementById('archive-list'),

    composerCard: document.getElementById('composer-card'),
    composerHeading: document.getElementById('composer-heading'),
    formTypeBtns: document.querySelectorAll('.form-type-btn'),
    itemForm: document.getElementById('item-form'),
    itemTitleInput: document.getElementById('item-title-input'),
    itemContentInput: document.getElementById('item-content-input'),
    formError: document.getElementById('form-error'),
    formSubmitBtn: document.getElementById('form-submit-btn'),
    formCancelBtn: document.getElementById('form-cancel-btn'),

    deadlinePickerWrap: document.getElementById('deadline-picker-wrap'),
    deadlineTriggerBtn: document.getElementById('deadline-trigger-btn'),
    deadlineLabel: document.getElementById('deadline-label'),
    deadlineClearBtn: document.getElementById('deadline-clear-btn'),
    calendarPopover: document.getElementById('calendar-popover'),
    calPrevBtn: document.getElementById('cal-prev-btn'),
    calNextBtn: document.getElementById('cal-next-btn'),
    calMonthLabel: document.getElementById('cal-month-label'),
    calDaysGrid: document.getElementById('cal-days-grid'),

    tagPickerWrap: document.getElementById('tag-picker-wrap'),
    tagTriggerBtn: document.getElementById('tag-trigger-btn'),
    tagLabel: document.getElementById('tag-label'),
    tagClearBtn: document.getElementById('tag-clear-btn'),
    tagPopover: document.getElementById('tag-popover'),
    tagOptionBtns: document.querySelectorAll('.tag-option-btn'),

    summaryHeading: document.getElementById('summary-heading'),
    summaryTiles: document.getElementById('summary-tiles'),

    listHeading: document.getElementById('list-heading'),
    listCountPill: document.getElementById('list-count-pill'),
    itemsList: document.getElementById('items-list'),

    doneTodaySection: document.getElementById('done-today-section'),
    doneTodayToggle: document.getElementById('done-today-toggle'),
    doneTodayLabel: document.getElementById('done-today-label'),
    doneTodayChevronWrap: document.getElementById('done-today-chevron-wrap'),
    doneTodayList: document.getElementById('done-today-list'),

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

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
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

  function setSyncStatus(status) {
    state.syncStatus = status;

    dom.syncIconIdle.classList.toggle('hidden', status !== 'idle');
    dom.syncIconIdle.classList.toggle('inline-flex', status === 'idle');
    dom.syncIconSaving.classList.toggle('hidden', status !== 'saving');
    dom.syncIconSaving.classList.toggle('inline-flex', status === 'saving');
    dom.syncIconError.classList.toggle('hidden', status !== 'error');
    dom.syncIconError.classList.toggle('inline-flex', status === 'error');

    if (status === 'saving') {
      dom.syncDot.className = 'w-2 h-2 rounded-full bg-neutral-900 animate-pulse shrink-0';
      dom.syncText.textContent = 'Сохранение…';
      dom.syncIndicator.classList.remove('bg-rose-50', 'text-rose-600');
      dom.syncIndicator.classList.add('bg-white', 'text-neutral-600');
    } else if (status === 'error') {
      dom.syncDot.className = 'w-2 h-2 rounded-full bg-rose-500 shrink-0';
      dom.syncText.textContent = 'Ошибка сети';
      dom.syncIndicator.classList.remove('bg-white', 'text-neutral-600');
      dom.syncIndicator.classList.add('bg-rose-50', 'text-rose-600');
    } else {
      dom.syncDot.className = 'w-2 h-2 rounded-full bg-[#22C55E] shrink-0';
      dom.syncText.textContent = 'Синхронизировано';
      dom.syncIndicator.classList.remove('bg-rose-50', 'text-rose-600');
      dom.syncIndicator.classList.add('bg-white', 'text-neutral-600');
    }
  }

  function showScreen(screenName) {
    dom.authLoadingScreen.classList.toggle('hidden', screenName !== 'loading');
    dom.authLoginScreen.classList.toggle('hidden', screenName !== 'login');
    dom.appShell.classList.toggle('hidden', screenName !== 'app');
  }

  function closeAllPopovers() {
    dom.calendarPopover.classList.add('hidden');
    dom.tagPopover.classList.add('hidden');
    dom.mobileMenuPopover.classList.add('hidden');
  }

  function clearPendingDelete() {
    if (!state.pendingDeleteId) return;
    state.pendingDeleteId = null;
    if (state.deleteResetTimer) {
      clearTimeout(state.deleteResetTimer);
      state.deleteResetTimer = null;
    }
    renderActiveView();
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
    } catch (err) {
      showLoginError('Ошибка соединения с сервером');
    } finally {
      dom.loginSubmitBtn.disabled = false;
      dom.loginSubmitBtn.textContent = 'Войти';
    }
  }

  async function handleLogout() {
    closeAllPopovers();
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
    if (state.deleteResetTimer) {
      clearTimeout(state.deleteResetTimer);
      state.deleteResetTimer = null;
    }
    if (state.archiveClearTimer) {
      clearTimeout(state.archiveClearTimer);
      state.archiveClearTimer = null;
    }

    state.user = null;
    state.loadedUserId = null;
    state.lastSyncTimestamp = 0;
    state.items = [];
    state.editingId = null;
    state.pendingDeleteId = null;
    state.pendingArchiveClear = false;
    state.doneTodayExpanded = false;
    state.searchQuery = '';
    state.selectedFilterTag = null;
    state.archiveTypeFilter = 'all';
    state.expandedNoteIds.clear();
    state.activeTab = 'tasks';

    dom.searchInput.value = '';
    dom.loginPassword.value = '';
    dom.itemsList.innerHTML = '';
    dom.doneTodayList.innerHTML = '';
    dom.archiveList.innerHTML = '';
    dom.summaryTiles.innerHTML = '';
    dom.archiveClearWrap.innerHTML = '';
    clearLoginError();
    resetComposerForm('task');
  }

  async function enterAuthenticatedApp(user) {
    const alreadyLoaded = state.loadedUserId === user.id;
    state.user = user;
    showScreen('app');
    updateNavigationUI();
    updateFilterUI();
    updateComposerUI();

    if (!alreadyLoaded) {
      await loadItems({ showSpinner: false });
    }
  }

  // --- Загрузка и автоархивация ---

  async function loadItems({ showSpinner = false, silent = false } = {}) {
    if (!state.user || state.isLoadingItems) return;
    state.isLoadingItems = true;

    if (showSpinner) {
      dom.refreshIconWrap.classList.add('animate-spin');
    }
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
    } catch (err) {
      setSyncStatus('error');
      if (!silent) {
        showToast('Не удалось загрузить данные');
      }
    } finally {
      state.isLoadingItems = false;
      dom.refreshIconWrap.classList.remove('animate-spin');
    }
  }

  function maybeAutoRefresh() {
    if (!state.user || state.isLoadingItems || state.isSubmitting) return;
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

    if (error) {
      throw error;
    }

    const staleSet = new Set(staleIds);
    rows.forEach((item) => {
      if (staleSet.has(item.id)) {
        item.status = 'archived';
        item.updated_at = nowIso;
      }
    });
  }

  // --- Форма добавления и редактирования ---

  function resetComposerForm(defaultType = state.activeTab === 'notes' ? 'note' : 'task') {
    state.editingId = null;
    state.formType = defaultType;
    state.selectedDueDate = null;
    state.selectedTag = null;
    dom.itemTitleInput.value = '';
    dom.itemContentInput.value = '';
    autoResizeTextarea(dom.itemContentInput);
    clearFormError();
    closeAllPopovers();
    updateComposerUI();
  }

  function showFormError(message) {
    dom.formError.textContent = message;
    dom.formError.classList.remove('hidden');
  }

  function clearFormError() {
    dom.formError.textContent = '';
    dom.formError.classList.add('hidden');
  }

  function updateComposerUI() {
    const isEditing = Boolean(state.editingId);
    const isTask = state.formType === 'task';

    if (isEditing) {
      dom.composerHeading.textContent = 'Редактирование';
    } else {
      dom.composerHeading.textContent = isTask ? 'Новая задача' : 'Новая заметка';
    }

    dom.formTypeBtns.forEach((btn) => {
      const active = btn.dataset.formType === state.formType;
      btn.className = active
        ? 'form-type-btn px-3 py-1 rounded-full text-xs font-medium transition bg-neutral-900 text-white'
        : 'form-type-btn px-3 py-1 rounded-full text-xs font-medium transition text-neutral-500 hover:text-neutral-900';
    });

    dom.itemTitleInput.placeholder = isTask ? 'Что нужно сделать?' : 'Заголовок заметки';
    dom.deadlinePickerWrap.classList.toggle('hidden', !isTask);

    // Отображение выбранного дедлайна
    if (state.selectedDueDate) {
      const formatted = formatDueDate(state.selectedDueDate);
      dom.deadlineLabel.textContent = formatted.label;
      dom.deadlineTriggerBtn.classList.remove('text-neutral-600');
      dom.deadlineTriggerBtn.classList.add('text-neutral-900');
      dom.deadlineClearBtn.classList.remove('hidden');
    } else {
      dom.deadlineLabel.textContent = 'Срок';
      dom.deadlineTriggerBtn.classList.remove('text-neutral-900');
      dom.deadlineTriggerBtn.classList.add('text-neutral-600');
      dom.deadlineClearBtn.classList.add('hidden');
    }

    // Отображение выбранного тега
    if (state.selectedTag) {
      dom.tagLabel.textContent = state.selectedTag;
      dom.tagTriggerBtn.classList.remove('text-neutral-600');
      dom.tagTriggerBtn.classList.add('text-neutral-900');
      dom.tagClearBtn.classList.remove('hidden');
    } else {
      dom.tagLabel.textContent = 'Тег';
      dom.tagTriggerBtn.classList.remove('text-neutral-900');
      dom.tagTriggerBtn.classList.add('text-neutral-600');
      dom.tagClearBtn.classList.add('hidden');
    }

    dom.tagOptionBtns.forEach((btn) => {
      const optVal = btn.dataset.selectTag || null;
      const isSelected = optVal === state.selectedTag;
      btn.classList.toggle('bg-[#F5F6F8]', isSelected);
      btn.classList.toggle('text-neutral-900', isSelected);
    });

    dom.formSubmitBtn.textContent = isEditing ? 'Сохранить' : 'Добавить';
    dom.formCancelBtn.classList.toggle('hidden', !isEditing);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    if (!state.user || state.isSubmitting) return;

    clearFormError();
    const title = dom.itemTitleInput.value.trim().slice(0, MAX_TITLE_LENGTH);
    const content = dom.itemContentInput.value.trim().slice(0, MAX_CONTENT_LENGTH);

    if (!title) {
      showFormError('Введите заголовок');
      dom.itemTitleInput.focus();
      return;
    }

    const type = state.formType;
    const dueDate = type === 'task' ? state.selectedDueDate : null;
    const tag = ALLOWED_TAGS.includes(state.selectedTag) ? state.selectedTag : null;
    const nowIso = new Date().toISOString();

    state.isSubmitting = true;
    dom.formSubmitBtn.disabled = true;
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
            updated_at: nowIso,
          })
          .eq('id', targetId)
          .eq('user_id', state.user.id)
          .select()
          .single();

        if (error) throw error;

        state.items = state.items.map((item) => (item.id === targetId ? data : item));
        resetComposerForm(state.activeTab === 'notes' ? 'note' : 'task');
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
        resetComposerForm(state.activeTab === 'notes' ? 'note' : 'task');
        setSyncStatus('idle');
        renderActiveView();
        showToast(type === 'task' ? 'Задача добавлена' : 'Заметка добавлена');
      }
    } catch (err) {
      setSyncStatus('error');
      showToast('Ошибка при сохранении');
    } finally {
      state.isSubmitting = false;
      dom.formSubmitBtn.disabled = false;
    }
  }

  // --- Кастомный календарь ---

  function openCalendarPopover() {
    const isHidden = dom.calendarPopover.classList.contains('hidden');
    closeAllPopovers();
    if (!isHidden) return;

    const baseDate = state.selectedDueDate
      ? parseLocalDate(state.selectedDueDate)
      : new Date();
    state.calendarYear = baseDate.getFullYear();
    state.calendarMonth = baseDate.getMonth();

    renderCalendarGrid();
    dom.calendarPopover.classList.remove('hidden');
    refreshIcons();
  }

  function renderCalendarGrid() {
    const year = state.calendarYear;
    const month = state.calendarMonth;
    dom.calMonthLabel.textContent = `${MONTH_NAMES_RU[month]} ${year}`;

    const firstDay = new Date(year, month, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Пн = 0 ... Вс = 6
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const todayStr = getTodayLocalStr();

    const cells = [];

    for (let i = 0; i < startOffset; i += 1) {
      cells.push('<span class="h-8"></span>');
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateStr = toLocalDateStr(new Date(year, month, day));
      const isSelected = dateStr === state.selectedDueDate;
      const isToday = dateStr === todayStr;

      let cls = 'h-8 w-full rounded-lg text-xs tabular-nums flex items-center justify-center transition ';
      if (isSelected) {
        cls += 'bg-neutral-900 text-white font-medium';
      } else if (isToday) {
        cls += 'bg-[#F5F6F8] text-neutral-900 font-semibold ring-1 ring-neutral-900/20 hover:bg-neutral-200/70';
      } else {
        cls += 'text-neutral-700 font-normal hover:bg-[#F5F6F8]';
      }

      cells.push(
        `<button type="button" data-cal-date="${dateStr}" class="${cls}">${day}</button>`
      );
    }

    dom.calDaysGrid.innerHTML = cells.join('');
  }

  function shiftCalendarMonth(delta) {
    const next = new Date(state.calendarYear, state.calendarMonth + delta, 1);
    state.calendarYear = next.getFullYear();
    state.calendarMonth = next.getMonth();
    renderCalendarGrid();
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
    } catch (err) {
      state.items[index] = previous;
      renderActiveView();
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
    state.pendingDeleteId = null;

    if (state.editingId === itemId) {
      resetComposerForm(state.activeTab === 'notes' ? 'note' : 'task');
    }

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
    } catch (err) {
      state.items.splice(index, 0, removed);
      renderActiveView();
      setSyncStatus('error');
      showToast('Не удалось удалить запись');
    }
  }

  function startEditingItem(itemId) {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    state.editingId = item.id;
    state.formType = item.type;
    state.selectedDueDate = item.type === 'task' ? item.due_date : null;
    state.selectedTag = item.tag || null;
    dom.itemTitleInput.value = item.title;
    dom.itemContentInput.value = item.content || '';
    autoResizeTextarea(dom.itemContentInput);
    clearFormError();
    closeAllPopovers();
    updateComposerUI();

    dom.composerCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    setTimeout(() => dom.itemTitleInput.focus(), 120);
  }

  function handleItemAction(action, itemId) {
    const item = state.items.find((i) => i.id === itemId);
    if (!item) return;

    if (action !== 'delete-request' && action !== 'delete-confirm') {
      state.pendingDeleteId = null;
    }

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
      case 'toggle-pin': {
        const nextPinned = !item.is_pinned;
        mutateItem(itemId, { is_pinned: nextPinned }, nextPinned ? 'Закреплено' : 'Откреплено');
        break;
      }
      case 'edit': {
        startEditingItem(itemId);
        break;
      }
      case 'to-note': {
        if (state.editingId === itemId) {
          resetComposerForm('task');
        }
        mutateItem(itemId, { type: 'note', due_date: null }, 'Перенесено в заметки');
        break;
      }
      case 'to-task': {
        if (state.editingId === itemId) {
          resetComposerForm('note');
        }
        mutateItem(itemId, { type: 'task' }, 'Превращено в задачу');
        break;
      }
      case 'archive-note': {
        if (state.editingId === itemId) {
          resetComposerForm('note');
        }
        mutateItem(itemId, { status: 'archived' }, 'Заметка отправлена в архив');
        break;
      }
      case 'restore': {
        mutateItem(itemId, { status: 'active', done_at: null }, 'Восстановлено');
        break;
      }
      case 'clear-new': {
        if (item.is_new) {
          mutateItem(itemId, { is_new: false }, 'Отмечено прочитанным');
        }
        break;
      }
      case 'toggle-expand': {
        if (state.expandedNoteIds.has(itemId)) {
          state.expandedNoteIds.delete(itemId);
        } else {
          state.expandedNoteIds.add(itemId);
        }
        renderActiveView();
        break;
      }
      case 'delete-request': {
        state.pendingDeleteId = itemId;
        if (state.deleteResetTimer) clearTimeout(state.deleteResetTimer);
        state.deleteResetTimer = setTimeout(() => {
          if (state.pendingDeleteId === itemId) {
            state.pendingDeleteId = null;
            renderActiveView();
          }
        }, 4500);
        renderActiveView();
        break;
      }
      case 'delete-cancel': {
        clearPendingDelete();
        break;
      }
      case 'delete-confirm': {
        deleteItem(itemId);
        break;
      }
      default:
        break;
    }
  }

  // --- Сортировка и рендер разделов ---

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
    const titles = {
      tasks: 'Задачи',
      notes: 'Заметки',
      archive: 'Архив',
    };
    dom.sectionTitle.textContent = titles[state.activeTab] || 'Задачи';

    dom.dockNavBtns.forEach((btn) => {
      const isActive = btn.dataset.navTab === state.activeTab;
      btn.classList.toggle('bg-neutral-900', isActive);
      btn.classList.toggle('text-white', isActive);
      btn.classList.toggle('bg-white', !isActive);
      btn.classList.toggle('text-neutral-500', !isActive);
      btn.classList.toggle('hover:text-neutral-900', !isActive);
      btn.classList.toggle('border', !isActive);
      btn.classList.toggle('border-black/[0.04]', !isActive);
    });

    dom.mobileNavBtns.forEach((btn) => {
      const isActive = btn.dataset.navTab === state.activeTab;
      btn.classList.toggle('bg-neutral-900', isActive);
      btn.classList.toggle('text-white', isActive);
      btn.classList.toggle('text-neutral-500', !isActive);
      btn.classList.toggle('hover:text-neutral-900', !isActive);
    });
  }

  function updateFilterUI() {
    dom.searchClearBtn.classList.toggle('hidden', !state.searchQuery);

    dom.tagFilterBtns.forEach((btn) => {
      const tagVal = btn.dataset.filterTag || null;
      const isActive = tagVal === state.selectedFilterTag;
      btn.className = isActive
        ? 'tag-filter-btn shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium transition bg-neutral-900 text-white border border-transparent'
        : 'tag-filter-btn shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full text-xs font-medium transition bg-white border border-black/[0.04] shadow-[0_1px_2px_rgba(0,0,0,0.02)] text-neutral-600 hover:text-neutral-900';
    });
  }

  function hasActiveFilters() {
    return Boolean(state.selectedFilterTag || state.searchQuery.trim());
  }

  function matchesFilters(item) {
    if (state.selectedFilterTag && item.tag !== state.selectedFilterTag) {
      return false;
    }
    const query = state.searchQuery.trim().toLowerCase();
    if (!query) return true;
    const title = (item.title || '').toLowerCase();
    const content = (item.content || '').toLowerCase();
    return title.includes(query) || content.includes(query);
  }

  function resetAllFilters() {
    state.searchQuery = '';
    state.selectedFilterTag = null;
    dom.searchInput.value = '';
    updateFilterUI();
    renderActiveView();
  }

  function switchTab(nextTab) {
    if (state.activeTab === nextTab) return;
    state.activeTab = nextTab;
    state.pendingDeleteId = null;
    state.pendingArchiveClear = false;
    closeAllPopovers();

    if (!state.editingId && (nextTab === 'tasks' || nextTab === 'notes')) {
      resetComposerForm(nextTab === 'notes' ? 'note' : 'task');
    }

    updateNavigationUI();
    renderActiveView();
  }

  function renderMetaRow(item, { showCreatedDate = false } = {}) {
    const parts = [];

    if (item.is_new) {
      parts.push(
        `<button type="button" data-action="clear-new" data-id="${escapeHtml(item.id)}" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#DCFCE7] text-[#15803D] text-xs font-medium hover:opacity-80 transition" title="Отметить прочитанным">
          <span class="w-1.5 h-1.5 rounded-full bg-[#22C55E] shrink-0"></span>
          <span>Новое</span>
        </button>`
      );
    }

    if (item.tag) {
      parts.push(
        `<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#F5F6F8] text-neutral-600 text-xs font-normal">${escapeHtml(item.tag)}</span>`
      );
    }

    if (item.type === 'task' && item.due_date) {
      const due = formatDueDate(item.due_date);
      let dueCls = 'bg-[#F5F6F8] text-neutral-600';
      if (due.isOverdue) {
        dueCls = 'bg-rose-50 text-rose-600 font-medium';
      } else if (due.isToday) {
        dueCls = 'bg-neutral-900 text-white font-medium';
      }
      parts.push(
        `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-xs tabular-nums ${dueCls}">
          <i data-lucide="calendar" class="w-3 h-3 shrink-0"></i>
          <span>${escapeHtml(due.label)}</span>
        </span>`
      );
    }

    if (showCreatedDate && item.created_at) {
      parts.push(
        `<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#F5F6F8] text-neutral-500 text-xs font-normal tabular-nums">${escapeHtml(formatCreatedDate(item.created_at))}</span>`
      );
    }

    if (item.source && item.source !== 'web') {
      const iconName = item.source === 'tg_voice' ? 'mic' : 'send';
      const title = item.source === 'tg_voice' ? 'Голосовое из Telegram' : 'Из Telegram';
      parts.push(
        `<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-lg text-neutral-400 text-xs font-normal" title="${title}">
          <i data-lucide="${iconName}" class="w-3 h-3"></i>
        </span>`
      );
    }

    if (parts.length === 0) return '';
    return `<div class="flex flex-wrap items-center gap-1.5 mt-2">${parts.join('')}</div>`;
  }

  function renderDeleteControl(itemId) {
    if (state.pendingDeleteId === itemId) {
      return `
        <div class="inline-flex items-center gap-1 shrink-0">
          <button type="button" data-action="delete-confirm" data-id="${escapeHtml(itemId)}" class="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-medium transition">
            Удалить?
          </button>
          <button type="button" data-action="delete-cancel" data-id="${escapeHtml(itemId)}" class="w-7 h-7 rounded-lg bg-[#F5F6F8] text-neutral-500 hover:text-neutral-900 flex items-center justify-center transition" title="Отмена" aria-label="Отменить удаление">
            <i data-lucide="x" class="w-3.5 h-3.5"></i>
          </button>
        </div>
      `;
    }

    return `
      <button type="button" data-action="delete-request" data-id="${escapeHtml(itemId)}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition shrink-0" title="Удалить" aria-label="Удалить">
        <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
      </button>
    `;
  }

  function renderTaskRow(task, { isDone = false } = {}) {
    const id = escapeHtml(task.id);
    const hasContent = Boolean(task.content && task.content.trim());

    if (isDone) {
      return `
        <article class="flex items-start gap-3 p-3.5 rounded-[14px] bg-[#F5F6F8]/70 min-w-0 max-w-full transition">
          <button
            type="button"
            data-action="toggle-done"
            data-id="${id}"
            class="mt-0.5 w-5 h-5 rounded-full bg-[#DCFCE7] text-[#15803D] flex items-center justify-center shrink-0 hover:opacity-80 transition"
            title="Вернуть в активные"
            aria-label="Вернуть задачу в активные"
          >
            <i data-lucide="check" class="w-3.5 h-3.5"></i>
          </button>
          <div class="flex-1 min-w-0">
            <p class="text-sm font-normal text-neutral-400 line-through break-anywhere">${escapeHtml(task.title)}</p>
          </div>
          ${renderDeleteControl(task.id)}
        </article>
      `;
    }

    const pinBtnCls = task.is_pinned
      ? 'w-7 h-7 rounded-lg bg-neutral-900 text-white flex items-center justify-center transition shrink-0'
      : 'w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition shrink-0';

    return `
      <article class="group flex items-start gap-3 p-3.5 rounded-[14px] bg-[#F5F6F8]/65 hover:bg-[#F5F6F8] border border-transparent ${task.is_pinned ? 'border-black/[0.06] bg-[#F5F6F8]' : ''} min-w-0 max-w-full transition">
        <button
          type="button"
          data-action="toggle-done"
          data-id="${id}"
          class="mt-0.5 w-5 h-5 rounded-full border-[1.5px] border-neutral-300 bg-white hover:border-neutral-900 flex items-center justify-center shrink-0 transition"
          title="Отметить выполненной"
          aria-label="Выполнить задачу"
        ></button>

        <div class="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
          <div class="flex-1 min-w-0">
            <p class="text-sm font-medium text-neutral-900 leading-snug break-anywhere">${escapeHtml(task.title)}</p>
            ${hasContent ? `<p class="text-sm font-normal text-neutral-500 mt-1 line-clamp-2 leading-snug break-anywhere">${escapeHtml(task.content)}</p>` : ''}
            ${renderMetaRow(task)}
          </div>

          <div class="flex items-center gap-0.5 shrink-0 self-end sm:self-start">
            ${task.is_new ? `
              <button type="button" data-action="clear-new" data-id="${id}" class="w-7 h-7 rounded-lg text-[#15803D] bg-[#DCFCE7]/70 hover:bg-[#DCFCE7] flex items-center justify-center transition" title="Прочитано" aria-label="Отметить прочитанным">
                <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
            <button type="button" data-action="toggle-pin" data-id="${id}" class="${pinBtnCls}" title="${task.is_pinned ? 'Открепить' : 'Закрепить'}" aria-label="Закрепить">
              <i data-lucide="pin" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="edit" data-id="${id}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition" title="Редактировать" aria-label="Редактировать">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="to-note" data-id="${id}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition" title="Перенести в заметки" aria-label="Перенести в заметки">
              <i data-lucide="sticky-note" class="w-3.5 h-3.5"></i>
            </button>
            ${renderDeleteControl(task.id)}
          </div>
        </div>
      </article>
    `;
  }

  function renderNoteCard(note) {
    const id = escapeHtml(note.id);
    const content = (note.content || '').trim();
    const isLong = content.length > 220 || content.split('\n').length > 4;
    const isExpanded = state.expandedNoteIds.has(note.id);

    const pinBtnCls = note.is_pinned
      ? 'w-7 h-7 rounded-lg bg-neutral-900 text-white flex items-center justify-center transition shrink-0'
      : 'w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition shrink-0';

    const metaHtml = renderMetaRow(note, { showCreatedDate: true });

    return `
      <article class="p-4 rounded-[14px] bg-[#F5F6F8]/65 hover:bg-[#F5F6F8] border border-transparent ${note.is_pinned ? 'border-black/[0.06] bg-[#F5F6F8]' : ''} min-w-0 max-w-full transition">
        <h3 class="text-sm font-medium text-neutral-900 leading-snug break-anywhere">${escapeHtml(note.title)}</h3>

        ${content ? `
          <p class="text-sm font-normal text-neutral-600 mt-1.5 whitespace-pre-line leading-relaxed break-anywhere ${isLong && !isExpanded ? 'line-clamp-4' : ''}">${escapeHtml(content)}</p>
          ${isLong ? `
            <button type="button" data-action="toggle-expand" data-id="${id}" class="mt-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition">
              ${isExpanded ? 'Свернуть' : 'Показать полностью'}
            </button>
          ` : ''}
        ` : ''}

        <div class="flex flex-wrap items-center justify-between gap-2 mt-2.5">
          <div class="min-w-0">${metaHtml ? metaHtml.replace('mt-2', 'mt-0') : ''}</div>
          <div class="flex items-center gap-0.5 shrink-0 ml-auto">
            ${note.is_new ? `
              <button type="button" data-action="clear-new" data-id="${id}" class="w-7 h-7 rounded-lg text-[#15803D] bg-[#DCFCE7]/70 hover:bg-[#DCFCE7] flex items-center justify-center transition" title="Прочитано" aria-label="Отметить прочитанным">
                <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
            <button type="button" data-action="toggle-pin" data-id="${id}" class="${pinBtnCls}" title="${note.is_pinned ? 'Открепить' : 'Закрепить'}" aria-label="Закрепить">
              <i data-lucide="pin" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="edit" data-id="${id}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition" title="Редактировать" aria-label="Редактировать">
              <i data-lucide="pencil" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="to-task" data-id="${id}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition" title="Превратить в задачу" aria-label="Превратить в задачу">
              <i data-lucide="check-square" class="w-3.5 h-3.5"></i>
            </button>
            <button type="button" data-action="archive-note" data-id="${id}" class="w-7 h-7 rounded-lg text-neutral-400 hover:text-neutral-900 hover:bg-white flex items-center justify-center transition" title="Отправить в архив" aria-label="Отправить в архив">
              <i data-lucide="archive" class="w-3.5 h-3.5"></i>
            </button>
            ${renderDeleteControl(note.id)}
          </div>
        </div>
      </article>
    `;
  }

  function renderSummaryCard(mode, metrics) {
    if (mode === 'tasks') {
      dom.summaryHeading.textContent = 'Сводка по задачам';
      dom.summaryTiles.className = 'grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 min-w-0 max-w-full';
      dom.summaryTiles.innerHTML = metrics
        .map(
          (m) => `
          <div class="bg-[#F5F6F8] rounded-[14px] p-2.5 sm:p-3 min-w-0">
            <p class="text-[28px] leading-tight font-semibold tracking-tight ${m.accentClass || 'text-neutral-900'} tabular-nums">${m.value}</p>
            <p class="text-xs font-normal text-neutral-500 mt-1 leading-snug">${escapeHtml(m.label)}</p>
          </div>
        `
        )
        .join('');
    } else {
      dom.summaryHeading.textContent = 'Статистика заметок';
      dom.summaryTiles.className = 'grid grid-cols-2 gap-2 min-w-0 max-w-full';
      dom.summaryTiles.innerHTML = metrics
        .map(
          (m) => `
          <div class="bg-[#F5F6F8] rounded-[14px] p-3.5 min-w-0">
            <p class="text-[28px] leading-tight font-semibold tracking-tight text-neutral-900 tabular-nums">${m.value}</p>
            <p class="text-xs font-normal text-neutral-500 mt-1 leading-snug">${escapeHtml(m.label)}</p>
          </div>
        `
        )
        .join('');
    }
  }

  function renderFilteredEmptyState() {
    return `
      <div class="py-12 text-center">
        <p class="text-sm font-medium text-neutral-900">Ничего не найдено</p>
        <p class="text-xs font-normal text-neutral-500 mt-1">Попробуйте изменить запрос или сбросить фильтр по тегу</p>
        <button type="button" data-action="reset-filters" class="mt-3 px-4 py-1.5 rounded-full bg-[#F5F6F8] hover:bg-neutral-200/70 text-xs font-medium text-neutral-800 transition">
          Сбросить фильтры
        </button>
      </div>
    `;
  }

  function renderTasksView() {
    const todayStr = getTodayLocalStr();
    const startOfToday = getStartOfTodayLocal();

    const activeTasks = sortActiveTasks(
      state.items.filter((i) => i.type === 'task' && i.status === 'active')
    );
    const filteredActiveTasks = activeTasks.filter(matchesFilters);

    const allDoneTodayTasks = state.items
      .filter((i) => {
        if (i.type !== 'task' || i.status !== 'done') return false;
        const doneDate = new Date(i.done_at || i.updated_at || i.created_at);
        return doneDate >= startOfToday;
      })
      .sort((a, b) => (b.done_at || b.updated_at || '').localeCompare(a.done_at || a.updated_at || ''));
    const doneTodayTasks = allDoneTodayTasks.filter(matchesFilters);

    const dueTodayOrOverdueCount = activeTasks.filter(
      (t) => t.due_date && t.due_date <= todayStr
    ).length;
    const newFromTgCount = activeTasks.filter((t) => t.is_new).length;

    renderSummaryCard('tasks', [
      { label: 'Активных', value: activeTasks.length },
      {
        label: 'На сегодня / просрочено',
        value: dueTodayOrOverdueCount,
        accentClass: dueTodayOrOverdueCount > 0 ? 'text-rose-600' : 'text-neutral-900',
      },
      {
        label: 'Новых из TG',
        value: newFromTgCount,
        accentClass: newFromTgCount > 0 ? 'text-[#15803D]' : 'text-neutral-900',
      },
    ]);

    dom.listHeading.textContent = 'Активные задачи';
    dom.listCountPill.textContent = hasActiveFilters()
      ? `${filteredActiveTasks.length} из ${activeTasks.length}`
      : String(activeTasks.length);

    if (activeTasks.length === 0) {
      dom.itemsList.innerHTML = `
        <div class="py-12 text-center">
          <p class="text-sm font-medium text-neutral-900">Нет активных задач</p>
          <p class="text-xs font-normal text-neutral-500 mt-1">Добавьте задачу слева — или отдохните</p>
        </div>
      `;
    } else if (filteredActiveTasks.length === 0) {
      dom.itemsList.innerHTML = renderFilteredEmptyState();
    } else {
      dom.itemsList.innerHTML = filteredActiveTasks.map((t) => renderTaskRow(t)).join('');
    }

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
    const activeNotes = sortActiveNotes(
      state.items.filter((i) => i.type === 'note' && i.status === 'active')
    );
    const filteredNotes = activeNotes.filter(matchesFilters);
    const pinnedCount = activeNotes.filter((n) => n.is_pinned).length;

    renderSummaryCard('notes', [
      { label: 'Всего заметок', value: activeNotes.length },
      { label: 'Закреплённых', value: pinnedCount },
    ]);

    dom.listHeading.textContent = 'Заметки';
    dom.listCountPill.textContent = hasActiveFilters()
      ? `${filteredNotes.length} из ${activeNotes.length}`
      : String(activeNotes.length);
    dom.doneTodaySection.classList.add('hidden');
    dom.doneTodayList.innerHTML = '';

    if (activeNotes.length === 0) {
      dom.itemsList.innerHTML = `
        <div class="py-12 text-center">
          <p class="text-sm font-medium text-neutral-900">Заметок пока нет</p>
          <p class="text-xs font-normal text-neutral-500 mt-1">Запишите мысль или идею в форме слева</p>
        </div>
      `;
    } else if (filteredNotes.length === 0) {
      dom.itemsList.innerHTML = renderFilteredEmptyState();
    } else {
      dom.itemsList.innerHTML = filteredNotes.map((n) => renderNoteCard(n)).join('');
    }
  }

  function renderArchiveCard(item) {
    const id = escapeHtml(item.id);
    const content = (item.content || '').trim();
    const isLong = content.length > 220 || content.split('\n').length > 4;
    const isExpanded = state.expandedNoteIds.has(item.id);
    const typeLabel = item.type === 'task' ? 'Задача' : 'Заметка';
    const metaHtml = renderMetaRow(item, { showCreatedDate: true });

    return `
      <article class="p-4 rounded-[14px] bg-[#F5F6F8]/65 hover:bg-[#F5F6F8] border border-transparent min-w-0 max-w-full transition">
        <div class="flex items-start justify-between gap-2 min-w-0">
          <div class="min-w-0 flex-1">
            <span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-white text-neutral-500 text-[11px] font-medium border border-black/[0.04] mb-1.5">${typeLabel}</span>
            <h3 class="text-sm font-medium text-neutral-900 leading-snug break-anywhere">${escapeHtml(item.title)}</h3>
          </div>
        </div>

        ${content ? `
          <p class="text-sm font-normal text-neutral-600 mt-1.5 whitespace-pre-line leading-relaxed break-anywhere ${isLong && !isExpanded ? 'line-clamp-4' : ''}">${escapeHtml(content)}</p>
          ${isLong ? `
            <button type="button" data-action="toggle-expand" data-id="${id}" class="mt-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 transition">
              ${isExpanded ? 'Свернуть' : 'Показать полностью'}
            </button>
          ` : ''}
        ` : ''}

        <div class="flex flex-wrap items-center justify-between gap-2 mt-2.5">
          <div class="min-w-0">${metaHtml ? metaHtml.replace('mt-2', 'mt-0') : ''}</div>
          <div class="flex items-center gap-1 shrink-0 ml-auto">
            ${item.is_new ? `
              <button type="button" data-action="clear-new" data-id="${id}" class="w-7 h-7 rounded-lg text-[#15803D] bg-[#DCFCE7]/70 hover:bg-[#DCFCE7] flex items-center justify-center transition" title="Прочитано" aria-label="Отметить прочитанным">
                <i data-lucide="check-check" class="w-3.5 h-3.5"></i>
              </button>
            ` : ''}
            <button type="button" data-action="restore" data-id="${id}" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-neutral-900 hover:text-white text-neutral-700 border border-black/[0.04] text-xs font-medium transition" title="Восстановить в активные">
              <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 shrink-0"></i>
              <span>Восстановить</span>
            </button>
            ${renderDeleteControl(item.id)}
          </div>
        </div>
      </article>
    `;
  }

  function renderArchiveView() {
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

    const filtered = byType.filter(matchesFilters);

    dom.archiveCountPill.textContent = hasActiveFilters() || state.archiveTypeFilter !== 'all'
      ? `${filtered.length} из ${allArchived.length}`
      : String(allArchived.length);

    if (allArchived.length === 0) {
      dom.archiveClearWrap.innerHTML = '';
    } else if (state.pendingArchiveClear) {
      dom.archiveClearWrap.innerHTML = `
        <button type="button" data-archive-clear="confirm" class="px-3 py-1.5 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 text-xs font-medium transition">
          Точно очистить (${allArchived.length})?
        </button>
        <button type="button" data-archive-clear="cancel" class="w-8 h-8 rounded-full bg-[#F5F6F8] text-neutral-500 hover:text-neutral-900 flex items-center justify-center transition" title="Отмена" aria-label="Отменить очистку">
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
      dom.archiveList.innerHTML = `
        <div class="py-12 text-center">
          <p class="text-sm font-medium text-neutral-900">Архив пуст</p>
          <p class="text-xs font-normal text-neutral-500 mt-1">Выполненные за прошлые дни задачи и архивные заметки появятся здесь</p>
        </div>
      `;
    } else if (filtered.length === 0) {
      dom.archiveList.innerHTML = renderFilteredEmptyState();
    } else {
      dom.archiveList.innerHTML = filtered.map((item) => renderArchiveCard(item)).join('');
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
    } catch (err) {
      state.items = snapshot;
      renderActiveView();
      setSyncStatus('error');
      showToast('Не удалось очистить архив');
    }
  }

  // --- Экспорт и Импорт JSON ---

  function handleExportJson() {
    closeAllPopovers();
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
    closeAllPopovers();
    dom.importFileInput.click();
  }

  function isValidDateString(str) {
    if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
    const [y, m, d] = str.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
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
    } catch (err) {
      setSyncStatus('error');
      showToast('Ошибка при импорте в базу');
    }
  }

  function renderActiveView() {
    const isArchive = state.activeTab === 'archive';
    dom.viewWorkspace.classList.toggle('hidden', isArchive);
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

  // --- Подписка на события ---

  function bindEvents() {
    dom.loginForm.addEventListener('submit', handleLoginSubmit);

    dom.dockNavBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
    });

    dom.mobileNavBtns.forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.navTab));
    });

    dom.desktopExportBtn.addEventListener('click', handleExportJson);
    dom.desktopImportBtn.addEventListener('click', triggerImportJson);
    dom.desktopLogoutBtn.addEventListener('click', handleLogout);

    dom.mobileExportBtn.addEventListener('click', handleExportJson);
    dom.mobileImportBtn.addEventListener('click', triggerImportJson);
    dom.mobileLogoutBtn.addEventListener('click', handleLogout);

    dom.importFileInput.addEventListener('change', handleImportFileChange);

    dom.searchInput.addEventListener('input', () => {
      state.searchQuery = dom.searchInput.value;
      updateFilterUI();
      renderActiveView();
    });

    dom.searchClearBtn.addEventListener('click', () => {
      state.searchQuery = '';
      dom.searchInput.value = '';
      updateFilterUI();
      renderActiveView();
      dom.searchInput.focus();
    });

    dom.tagFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedFilterTag = btn.dataset.filterTag || null;
        updateFilterUI();
        renderActiveView();
      });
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

    dom.mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dom.mobileMenuPopover.classList.contains('hidden');
      closeAllPopovers();
      if (willOpen) {
        dom.mobileMenuPopover.classList.remove('hidden');
      }
    });

    dom.refreshBtn.addEventListener('click', () => {
      loadItems({ showSpinner: true });
    });

    // Переключатель типа записи в форме
    dom.formTypeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.formType = btn.dataset.formType;
        if (state.formType === 'note') {
          dom.calendarPopover.classList.add('hidden');
        }
        updateComposerUI();
      });
    });

    dom.itemContentInput.addEventListener('input', () => {
      autoResizeTextarea(dom.itemContentInput);
    });

    dom.itemContentInput.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        dom.itemForm.requestSubmit();
      }
    });

    dom.itemForm.addEventListener('submit', handleFormSubmit);

    dom.formCancelBtn.addEventListener('click', () => {
      resetComposerForm(state.activeTab === 'notes' ? 'note' : 'task');
    });

    // Кастомный календарь дедлайна
    dom.deadlineTriggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openCalendarPopover();
    });

    dom.deadlineClearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.selectedDueDate = null;
      dom.calendarPopover.classList.add('hidden');
      updateComposerUI();
    });

    dom.calendarPopover.addEventListener('click', (e) => {
      e.stopPropagation();
      const quickBtn = e.target.closest('[data-quick-date]');
      if (quickBtn) {
        const mode = quickBtn.dataset.quickDate;
        if (mode === 'today') state.selectedDueDate = getTodayLocalStr();
        else if (mode === 'tomorrow') state.selectedDueDate = getTomorrowLocalStr();
        else state.selectedDueDate = null;
        dom.calendarPopover.classList.add('hidden');
        updateComposerUI();
        return;
      }

      const dayBtn = e.target.closest('[data-cal-date]');
      if (dayBtn) {
        state.selectedDueDate = dayBtn.dataset.calDate;
        dom.calendarPopover.classList.add('hidden');
        updateComposerUI();
      }
    });

    dom.calPrevBtn.addEventListener('click', () => shiftCalendarMonth(-1));
    dom.calNextBtn.addEventListener('click', () => shiftCalendarMonth(1));

    // Кастомный поповер тегов
    dom.tagTriggerBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = dom.tagPopover.classList.contains('hidden');
      closeAllPopovers();
      if (willOpen) {
        dom.tagPopover.classList.remove('hidden');
      }
    });

    dom.tagClearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      state.selectedTag = null;
      dom.tagPopover.classList.add('hidden');
      updateComposerUI();
    });

    dom.tagPopover.addEventListener('click', (e) => {
      e.stopPropagation();
      const optBtn = e.target.closest('[data-select-tag]');
      if (!optBtn) return;
      state.selectedTag = optBtn.dataset.selectTag || null;
      dom.tagPopover.classList.add('hidden');
      updateComposerUI();
    });

    // Сворачиваемый блок "Выполнено сегодня"
    dom.doneTodayToggle.addEventListener('click', () => {
      state.doneTodayExpanded = !state.doneTodayExpanded;
      renderTasksView();
      refreshIcons();
    });

    // Делегирование действий списка задач, заметок и архива
    const handleListClick = (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      const { action, id } = actionBtn.dataset;
      if (action === 'reset-filters') {
        resetAllFilters();
        return;
      }
      if (action && id) {
        handleItemAction(action, id);
      }
    };

    dom.itemsList.addEventListener('click', handleListClick);
    dom.doneTodayList.addEventListener('click', handleListClick);
    dom.archiveList.addEventListener('click', handleListClick);

    // Глобальное закрытие поповеров и подтверждения удаления
    document.addEventListener('click', (e) => {
      if (!dom.deadlinePickerWrap.contains(e.target)) {
        dom.calendarPopover.classList.add('hidden');
      }
      if (!dom.tagPickerWrap.contains(e.target)) {
        dom.tagPopover.classList.add('hidden');
      }
      if (!dom.mobileMenuBtn.contains(e.target) && !dom.mobileMenuPopover.contains(e.target)) {
        dom.mobileMenuPopover.classList.add('hidden');
      }
      if (state.pendingDeleteId && !e.target.closest('[data-action^="delete-"]')) {
        clearPendingDelete();
      }
      if (state.pendingArchiveClear && !e.target.closest('[data-archive-clear]')) {
        clearPendingArchiveClear();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllPopovers();
        clearPendingDelete();
        clearPendingArchiveClear();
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

  // --- Инициализация приложения ---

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
