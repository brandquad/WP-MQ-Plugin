(function () {
  const config = window.mqWordPressDam || {};
  const root = document.getElementById('mq-dam-root');
  const LOCALES = window.MQ_LOCALES || {};
  const STRINGS = LOCALES.ru || LOCALES.en || {
    actions: { search: 'Search', add: 'Add', insert: 'Import into WordPress', adding: 'Importing...' },
    labels: { imageDetails: 'Asset details', noPreview: 'No preview', createdDate: 'Created date', allFiles: 'All files' },
    searchByTab: { files: 'Search files', folders: 'Search folders', collections: 'Search collections' },
    emptyByTab: { files: 'No files found.', folders: 'No folders found.', collections: 'No collections found.' },
  };
  const UiUtils = window.MediaquadUiUtils || {};

  if (!root || !config.restUrl) {
    return;
  }

  const state = {
    isOpen: false,
    tab: 'files',
    view: 'list',
    folderStack: [],
    collectionId: null,
    collectionName: '',
    pageByTab: { files: 1, folders: 1, collections: 1 },
    selectedItem: null,
    state: null,
    items: { files: [], folders: [], collections: [], folderDetail: [], collectionDetail: [] },
    fileFilters: { ext: 'all', status: 'all', order: '-created' },
    statusOptions: [],
    hasMore: { files: true, folders: true, collections: true, folderDetail: true, collectionDetail: true },
    isLoading: false,
    detailRequestId: 0,
    selectedFiles: new Map(),
    collectionImageCountById: {},
    activeCollectionImageCount: 0,
    activeFolderTotalFiles: 0,
    activeFolderTotalSize: 0,
  };
  let availableExtensions = [];
  let hasBackendExtensionOptions = false;
  const SORT_OPTIONS = [
    { key: 'created', value: '-created' },
    { key: 'updated', value: '-updated' },
    { key: 'name', value: 'name' },
    { key: 'size', value: '-filesize' },
  ];
  const FILE_EXTRA_FIELDS = ['tags', 'description', 'versions_count', 'status', 'created', 'updated', 'license'];
  const FILE_DETAIL_EXTRA_FIELDS = [...FILE_EXTRA_FIELDS, 'additional', 'linked', 'comments_count'];

  const els = {
    loginScreen: document.getElementById('mq-dam-login-screen'),
    appScreen: document.getElementById('mq-dam-app-screen'),
    domain: document.getElementById('mq-dam-domain'),
    email: document.getElementById('mq-dam-email'),
    password: document.getElementById('mq-dam-password'),
    passwordToggle: document.getElementById('mq-dam-password-toggle'),
    code: document.getElementById('mq-dam-code'),
    codeWrap: document.getElementById('mq-dam-code-wrap'),
    loginSubmit: document.getElementById('mq-dam-login-submit'),
    loginError: document.getElementById('mq-dam-login-error'),
    logout: document.getElementById('mq-dam-logout'),
    accountBtn: document.getElementById('mq-dam-account-btn'),
    accountDropdown: document.getElementById('mq-dam-account-dropdown'),
    tabs: Array.from(document.querySelectorAll('.mq-dam-tab')),
    back: document.getElementById('mq-dam-back'),
    breadcrumb: document.querySelector('.mq-dam-breadcrumb'),
    breadcrumbLabel: document.getElementById('mq-dam-breadcrumb-label'),
    search: document.getElementById('mq-dam-search'),
    searchClear: document.getElementById('mq-dam-search-clear'),
    searchSubmit: document.getElementById('mq-dam-search-submit'),
    extFilter: document.getElementById('mq-dam-ext-filter'),
    statusFilter: document.getElementById('mq-dam-status-filter'),
    sortFilter: document.getElementById('mq-dam-sort-filter'),
    extFilterBtn: document.getElementById('mq-dam-ext-filter-btn'),
    extFilterMenu: document.getElementById('mq-dam-ext-filter-menu'),
    statusFilterBtn: document.getElementById('mq-dam-status-filter-btn'),
    statusFilterMenu: document.getElementById('mq-dam-status-filter-menu'),
    sortFilterBtn: document.getElementById('mq-dam-sort-filter-btn'),
    sortFilterMenu: document.getElementById('mq-dam-sort-filter-menu'),
    main: document.querySelector('.mq-dam-main'),
    status: document.getElementById('mq-dam-status'),
    grid: document.getElementById('mq-dam-grid'),
    scrollTop: document.getElementById('mq-dam-scroll-top'),
    bulkActions: document.getElementById('mq-dam-bulk-actions'),
    bulkClear: document.getElementById('mq-dam-bulk-clear'),
    bulkAdd: document.getElementById('mq-dam-bulk-add'),
    detail: document.getElementById('mq-dam-detail'),
    detailTitle: document.getElementById('mq-dam-detail-title'),
    detailPreview: document.getElementById('mq-dam-detail-preview'),
    detailMeta: document.getElementById('mq-dam-detail-meta'),
    accountMeta: document.getElementById('mq-dam-account-meta'),
  };

  async function request(path, options = {}) {
    const response = await window.fetch(
      window.MQDamHelpers.buildApiUrl(config.restUrl, path),
      {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          'X-WP-Nonce': config.nonce,
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        credentials: 'same-origin',
      }
    );

    const data = await response.json();
    if (!response.ok || data.error) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  async function apiFetch(path, { method = 'GET', query = null, body = null } = {}) {
    return request('proxy', {
      method: 'POST',
      body: { path, method, query: query || {}, body: body || {} },
    });
  }

  function isInsertableFile(item) {
    if (!item || (UiUtils.isFolderItem && UiUtils.isFolderItem(item))) return false;
    const ext = UiUtils.fileExtension ? UiUtils.fileExtension(item) : '';
    return !!ext;
  }

  function filterInsertableFiles(items, { keepFolders = false } = {}) {
    return (items || []).filter((item) => {
      if (keepFolders && UiUtils.isFolderItem && UiUtils.isFolderItem(item)) return true;
      return isInsertableFile(item);
    });
  }

  function filterByActiveExtension(items) {
    if (state.tab !== 'files' || state.view !== 'list') return [...(items || [])];
    const selected = String(state.fileFilters.ext || 'all').toLowerCase();
    if (selected === 'all') return [...(items || [])];
    const allowed = UiUtils.extensionGroup ? UiUtils.extensionGroup(selected) : [selected];
    const allowedSet = new Set((allowed || []).map((value) => String(value || '').toLowerCase()).filter(Boolean));
    return (items || []).filter((item) => {
      const ext = UiUtils.fileExtension ? UiUtils.fileExtension(item) : '';
      return allowedSet.has(String(ext || '').toLowerCase());
    });
  }

  function resolveItemStatusId(item) {
    const candidates = [
      item?.status_id,
      item?.file_status_id,
      item?.status?.id,
      item?.file_status?.id,
      item?.workflow_status?.id,
      item?.extra?.status?.id,
      item?.self?.status?.id,
    ];
    for (const candidate of candidates) {
      const parsed = Number.parseInt(String(candidate ?? ''), 10);
      if (Number.isFinite(parsed)) return parsed;
    }
    return null;
  }

  function activeStatusLabel() {
    if (state.fileFilters.status === 'all') return '';
    const matched = (state.statusOptions || []).find((option) => String(option.value) === String(state.fileFilters.status));
    return String(matched?.label || '').trim().toLowerCase();
  }

  function filterByActiveStatus(items) {
    if (state.tab !== 'files' || state.view !== 'list') return [...(items || [])];
    if (state.fileFilters.status === 'all') return [...(items || [])];
    const selectedId = Number.parseInt(String(state.fileFilters.status), 10);
    const selectedLabel = activeStatusLabel();
    return (items || []).filter((item) => {
      if (Number.isFinite(selectedId)) {
        const itemStatusId = resolveItemStatusId(item);
        if (itemStatusId != null) return itemStatusId === selectedId;
      }
      if (selectedLabel) {
        const statusName = resolveStatusData(item).name.toLowerCase();
        if (statusName) return statusName === selectedLabel;
      }
      return true;
    });
  }

  function sortByActiveOrder(items) {
    if (state.tab !== 'files' || state.view !== 'list') return [...(items || [])];
    return window.MQDamHelpers.sortFilesClientSide(items, state.fileFilters.order, 'ru');
  }

  function closeFilterMenus() {
    if (els.extFilterMenu) els.extFilterMenu.hidden = true;
    if (els.statusFilterMenu) els.statusFilterMenu.hidden = true;
    if (els.sortFilterMenu) els.sortFilterMenu.hidden = true;
    if (els.extFilter) els.extFilter.classList.remove('open');
    if (els.statusFilter) els.statusFilter.classList.remove('open');
    if (els.sortFilter) els.sortFilter.classList.remove('open');
    if (els.extFilterBtn) els.extFilterBtn.setAttribute('aria-expanded', 'false');
    if (els.statusFilterBtn) els.statusFilterBtn.setAttribute('aria-expanded', 'false');
    if (els.sortFilterBtn) els.sortFilterBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleFilterMenu(type) {
    const wrappers = { ext: els.extFilter, status: els.statusFilter, sort: els.sortFilter };
    const buttons = { ext: els.extFilterBtn, status: els.statusFilterBtn, sort: els.sortFilterBtn };
    const menus = { ext: els.extFilterMenu, status: els.statusFilterMenu, sort: els.sortFilterMenu };
    const wrapper = wrappers[type];
    const button = buttons[type];
    const menu = menus[type];
    if (!menu) return;
    const nextOpen = !!menu.hidden;

    Object.keys(menus).forEach((key) => {
      if (key === type) return;
      const otherMenu = menus[key];
      const otherWrapper = wrappers[key];
      const otherButton = buttons[key];
      if (otherMenu) otherMenu.hidden = true;
      if (otherWrapper) otherWrapper.classList.remove('open');
      if (otherButton) otherButton.setAttribute('aria-expanded', 'false');
    });

    menu.hidden = !nextOpen;
    if (wrapper) wrapper.classList.toggle('open', nextOpen);
    if (button) button.setAttribute('aria-expanded', String(nextOpen));
  }

  function renderExtensionOptions() {
    if (!els.extFilterMenu || !els.extFilterBtn) return;

    const options = [{ value: 'all', label: STRINGS.labels?.allFiles || STRINGS.labels?.allImageTypes || 'All files' }];
    availableExtensions.forEach((ext) => {
      const label = UiUtils.buildExtLabel ? UiUtils.buildExtLabel(ext) : String(ext || '').toUpperCase();
      options.push({ value: ext, label });
    });

    if (state.fileFilters.ext !== 'all' && !options.some((option) => option.value === state.fileFilters.ext)) {
      state.fileFilters.ext = 'all';
    }

    const current = options.find((option) => option.value === state.fileFilters.ext) || options[0];
    els.extFilterBtn.textContent = current.label;
    els.extFilterMenu.innerHTML = '';

    options.forEach((option) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mq-dam-filter-option${option.value === state.fileFilters.ext ? ' active' : ''}`;
      btn.textContent = option.label;
      btn.addEventListener('click', () => {
        state.fileFilters.ext = option.value;
        renderExtensionOptions();
        closeFilterMenus();
        loadTab(true);
      });
      els.extFilterMenu.appendChild(btn);
    });
  }

  async function loadExtensionOptions() {
    const extensionPaths = [
      '/api/common/extensions/',
      '/api/common/file_types/',
      '/api/files/extensions/',
    ];

    for (const path of extensionPaths) {
      try {
        const payload = await apiFetch(path, { method: 'GET' });
        const extracted = UiUtils.extractExtensionsArray ? UiUtils.extractExtensionsArray(payload) : [];
        const normalized = UiUtils.normalizeExtensions ? UiUtils.normalizeExtensions(extracted) : [];
        if (normalized.length) {
          availableExtensions = normalized;
          hasBackendExtensionOptions = true;
          renderExtensionOptions();
          return;
        }
      } catch (_error) {}
    }

    // Fallback to locally discovered extensions when the backend endpoint is unavailable.
    hasBackendExtensionOptions = false;
    renderExtensionOptions();
  }

  function updateAvailableExtensions(items, { reset = false } = {}) {
    if (hasBackendExtensionOptions) return;
    const extracted = (items || [])
      .map((item) => (UiUtils.fileExtension ? UiUtils.fileExtension(item) : ''))
      .map((ext) => String(ext || '').trim().toLowerCase())
      .filter(Boolean);
    const normalized = UiUtils.normalizeExtensions ? UiUtils.normalizeExtensions(extracted) : Array.from(new Set(extracted)).sort();
    if (reset) {
      availableExtensions = normalized;
      return;
    }
    availableExtensions = UiUtils.normalizeExtensions
      ? UiUtils.normalizeExtensions([...(availableExtensions || []), ...normalized])
      : Array.from(new Set([...(availableExtensions || []), ...normalized])).sort();
  }

  function renderSortOptions() {
    if (!els.sortFilterMenu || !els.sortFilterBtn) return;

    const sortLabel = (option) => STRINGS.sort?.[option.key] || option.key;
    const current = SORT_OPTIONS.find((option) => option.value === state.fileFilters.order) || SORT_OPTIONS[0];
    els.sortFilterBtn.textContent = sortLabel(current);
    els.sortFilterMenu.innerHTML = '';

    SORT_OPTIONS.forEach((option) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mq-dam-filter-option${option.value === state.fileFilters.order ? ' active' : ''}`;
      btn.textContent = sortLabel(option);
      btn.addEventListener('click', () => {
        state.fileFilters.order = option.value;
        renderSortOptions();
        closeFilterMenus();
        loadTab(true);
      });
      els.sortFilterMenu.appendChild(btn);
    });
  }

  function normalizeStatusOption(status) {
    if (!status || typeof status !== 'object') return null;
    const id = status.id ?? status.value ?? status.pk ?? null;
    if (id == null || id === '') return null;
    const label = status.name || status.title || status.value_name || `#${id}`;
    return { value: String(id), label: String(label) };
  }

  async function loadStatusOptions() {
    try {
      const payload = await apiFetch('/api/common/statuses/', { method: 'GET' });
      const items = window.MQDamHelpers.extractItemsFromPayload(payload);
      const mapped = (items || []).map(normalizeStatusOption).filter(Boolean);
      const unique = [];
      const seen = new Set();
      mapped.forEach((option) => {
        if (seen.has(option.value)) return;
        seen.add(option.value);
        unique.push(option);
      });
      state.statusOptions = unique;
    } catch (_error) {
      state.statusOptions = [];
    }
    renderStatusOptions();
  }

  function renderStatusOptions() {
    if (!els.statusFilterMenu || !els.statusFilterBtn) return;
    const options = [{ value: 'all', label: STRINGS.labels?.allStatuses || 'Все статусы' }, ...state.statusOptions];
    const current = options.find((option) => option.value === state.fileFilters.status) || options[0];
    els.statusFilterBtn.textContent = current.label;
    els.statusFilterMenu.innerHTML = '';

    options.forEach((option) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mq-dam-filter-option${option.value === state.fileFilters.status ? ' active' : ''}`;
      btn.textContent = option.label;
      btn.addEventListener('click', () => {
        state.fileFilters.status = option.value;
        renderStatusOptions();
        closeFilterMenus();
        loadTab(true);
      });
      els.statusFilterMenu.appendChild(btn);
    });
  }

  async function fetchFileInfo(item) {
    const fileId = item?.id || item?.file_id || item?.pk || item?.uuid;
    if (!fileId) return null;
    const attempts = [
      { path: `/api/files/${fileId}/info/`, method: 'GET' },
      { path: `/api/files/${fileId}/info/`, method: 'POST', body: { extra_fields: FILE_DETAIL_EXTRA_FIELDS, filters: [], use_semantic_search: false } },
      { path: `/api/files/${fileId}/`, method: 'GET' },
      { path: `/api/files/${fileId}/`, method: 'POST', body: { extra_fields: FILE_DETAIL_EXTRA_FIELDS, filters: [], use_semantic_search: false } },
    ];
    for (const attempt of attempts) {
      try {
        const payload = await apiFetch(attempt.path, { method: attempt.method, body: attempt.body || null });
        if (payload && typeof payload === 'object') {
          if (payload.result && typeof payload.result === 'object') return payload.result;
          return payload;
        }
      } catch (_error) {}
    }
    return null;
  }

  async function fetchFileVersions(item) {
    const fileId = item?.id || item?.file_id || item?.pk || item?.uuid;
    if (!fileId) return [];
    try {
      const payload = await apiFetch(`/api/files/${fileId}/versions/`, { method: 'GET' });
      return window.MQDamHelpers.extractItemsFromPayload(payload);
    } catch (_error) {
      return [];
    }
  }

  function resolveInsertUrl(item, info = null) {
    const source = info && typeof info === 'object' ? { ...item, ...info } : item;
    const candidates = [source?.original_url, source?.url, source?.file_url, source?.download_url, source?.thumb];
    for (const candidate of candidates) {
      if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
    }
    return null;
  }

  function resolveVersionInsertUrl(versions) {
    if (!Array.isArray(versions) || !versions.length) return null;
    const currentVersion = versions.find((version) => version && version.is_current);
    return resolveInsertUrl(currentVersion || versions[0]);
  }

  function setStatus(message, isError = false) {
    els.status.textContent = message || '';
    els.status.dataset.state = isError ? 'error' : 'info';
    els.status.hidden = !message;
  }

  function applyStaticUiStrings() {
    const setText = (selector, value) => {
      const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
      if (el && typeof value === 'string') el.textContent = value;
    };

    setText('#mq-dam-title', 'Mediaquad DAM');
    setText('label[for="mq-dam-domain"]', STRINGS.labels?.domain || 'Domain');
    setText('label[for="mq-dam-email"]', STRINGS.labels?.email || 'Email');
    setText('label[for="mq-dam-password"]', STRINGS.labels?.password || 'Password');
    setText('.mq-dam-tab[data-tab="files"]', STRINGS.tabs?.files || 'Files');
    setText('.mq-dam-tab[data-tab="folders"]', STRINGS.tabs?.folders || 'Folders');
    setText('.mq-dam-tab[data-tab="collections"]', STRINGS.tabs?.collections || 'Collections');
    setText('#mq-dam-login-submit', STRINGS.actions?.login || 'Sign In');
    setText('#mq-dam-search-submit', STRINGS.actions?.search || 'Search');
    setText('#mq-dam-account-btn', STRINGS.actions?.account || 'Account');
    setText('#mq-dam-logout', STRINGS.actions?.logout || 'Logout');
    setText('#mq-dam-account-dropdown [data-mq-close="1"]', STRINGS.actions?.close || 'Close');
    setText('#mq-dam-detail-title', STRINGS.labels?.imageDetails || 'Детали изображения');
    setText('#mq-dam-back', STRINGS.tabs?.back || 'Назад');
    if (els.scrollTop) {
      const scrollTopLabel = STRINGS.labels?.scrollTop || 'Прокрутить вверх';
      els.scrollTop.setAttribute('aria-label', scrollTopLabel);
      els.scrollTop.setAttribute('title', scrollTopLabel);
    }

    const extButton = els.extFilter?.querySelector('.mq-dam-filter-btn');
    const statusButton = els.statusFilter?.querySelector('.mq-dam-filter-btn');
    const sortButton = els.sortFilter?.querySelector('.mq-dam-filter-btn');
    if (extButton) extButton.textContent = STRINGS.labels?.allFiles || STRINGS.labels?.allImageTypes || 'All files';
    if (statusButton) statusButton.textContent = STRINGS.labels?.allStatuses || 'Все статусы';
    if (sortButton) sortButton.textContent = STRINGS.sort?.created || STRINGS.labels?.createdDate || 'Created date';

    if (els.search) {
      els.search.placeholder = STRINGS.searchByTab?.files || 'Search files';
    }

    updateBulkAddButton();
  }

  function updateToolbarUi() {
    const showFileFilters = state.tab === 'files' && state.view === 'list';
    els.extFilter.hidden = !showFileFilters;
    els.statusFilter.hidden = !showFileFilters;
    els.sortFilter.hidden = !showFileFilters;
    els.search.placeholder =
      state.view === 'folder'
        ? (STRINGS.searchByTab?.files || 'Search files')
        : state.view === 'collection'
          ? (STRINGS.searchByTab?.files || 'Search files')
          : (STRINGS.searchByTab && STRINGS.searchByTab[state.tab]) ||
            (state.tab === 'folders' ? 'Search folders' : state.tab === 'collections' ? 'Search collections' : 'Search files');
    els.searchClear.hidden = !els.search.value.trim();
    if (!showFileFilters) closeFilterMenus();
  }

  function showScreen(name) {
    els.loginScreen.classList.toggle('active', name === 'login');
    els.appScreen.classList.toggle('active', name === 'app');
  }

  function domainDisplayValue(value) {
    const normalized = window.MQDamHelpers.normalizeDomain(value);
    return String(normalized || '').replace(/^https?:\/\//i, '');
  }

  function resetAppState() {
    state.tab = 'files';
    state.view = 'list';
    state.folderStack = [];
    state.collectionId = null;
    state.collectionName = '';
    state.activeCollectionImageCount = 0;
    state.activeFolderTotalFiles = 0;
    state.activeFolderTotalSize = 0;
    state.collectionImageCountById = {};
    state.fileFilters = { ext: 'all', status: 'all', order: '-created' };
    state.statusOptions = [];
    availableExtensions = [];
    hasBackendExtensionOptions = false;
    state.pageByTab = { files: 1, folders: 1, collections: 1 };
    state.hasMore = { files: true, folders: true, collections: true, folderDetail: true, collectionDetail: true };
    state.items = { files: [], folders: [], collections: [], folderDetail: [], collectionDetail: [] };
    if (els.search) {
      els.search.value = '';
    }
    if (els.tabs?.length) {
      els.tabs.forEach((item) => item.classList.toggle('active', item.dataset.tab === 'files'));
    }
    closeFilterMenus();
    renderExtensionOptions();
    renderStatusOptions();
    renderSortOptions();
    updateToolbarUi();
    resetDetail();
    clearSelectedFiles();
    renderBreadcrumb();
    renderGrid();
  }

  function openModal() {
    root.hidden = false;
    state.isOpen = true;
    loadState();
  }

  function closeModal() {
    root.hidden = true;
    state.isOpen = false;
    clearSelectedFiles();
  }

  function renderAccountMeta() {
    if (!state.state) return;
    els.accountMeta.textContent = `${state.state.email || ''}\n${state.state.domain || ''}`.trim();
  }

  function renderBreadcrumb() {
    if (state.view === 'folder') {
      if (els.breadcrumb) els.breadcrumb.hidden = false;
      els.back.hidden = false;
      els.breadcrumbLabel.textContent = state.folderStack.map((item) => item.name).join(' / ');
      return;
    }

    if (state.view === 'collection') {
      if (els.breadcrumb) els.breadcrumb.hidden = false;
      els.back.hidden = false;
      els.breadcrumbLabel.textContent = state.collectionName || 'Collection';
      return;
    }

    if (els.breadcrumb) els.breadcrumb.hidden = true;
    els.back.hidden = true;
    els.breadcrumbLabel.textContent = '';
    updateToolbarUi();
  }

  function currentItemsKey() {
    if (state.view === 'folder') return 'folderDetail';
    if (state.view === 'collection') return 'collectionDetail';
    return state.tab;
  }

  function canLoadMoreCurrentView() {
    return !!state.hasMore[currentItemsKey()];
  }

  function computeHasMore(proxyRequest, payload, items) {
    if (proxyRequest?.path?.includes('/search/')) return false;
    if (state.tab === 'folders' && state.view === 'list') return false;

    const pagination = payload?.pagination || null;
    if (pagination) {
      const page = Number(pagination.page ?? proxyRequest?.query?.page ?? 1);
      const perPage = Number(pagination.per_page ?? proxyRequest?.query?.per_page ?? 24);
      const total = Number(pagination.count ?? pagination.total_count ?? pagination.total ?? NaN);
      if (Number.isFinite(total)) {
        return page * perPage < total;
      }
    }

    const perPage = Number(proxyRequest?.query?.per_page ?? 24);
    return Array.isArray(items) && items.length >= perPage;
  }

  function updateScrollTopButton() {
    if (!els.scrollTop) return;
    const mainTop = els.main ? els.main.scrollTop : 0;
    const detailTop = els.detail ? els.detail.scrollTop : 0;
    els.scrollTop.hidden = Math.max(mainTop, detailTop) < 320;
  }

  function getFileKey(item) {
    const value = item?.id ?? item?.file_id ?? item?.pk ?? item?.uuid ?? null;
    if (value == null) return '';
    return String(value);
  }

  function isSelectedFile(item) {
    const key = getFileKey(item);
    return !!key && state.selectedFiles.has(key);
  }

  function clearSelectedFiles() {
    state.selectedFiles.clear();
    updateBulkAddButton();
  }

  function toggleSelectedFile(item) {
    const key = getFileKey(item);
    if (!key) return;
    if (state.selectedFiles.has(key)) {
      state.selectedFiles.delete(key);
    } else {
      state.selectedFiles.set(key, item);
    }
    updateBulkAddButton();
  }

  function updateBulkAddButton() {
    if (!els.bulkAdd || !els.bulkActions) return;
    const count = state.selectedFiles.size;
    if (count <= 0) {
      els.bulkActions.hidden = true;
      return;
    }
    const label = STRINGS.actions?.add || 'Добавить';
    els.bulkAdd.textContent = `${label} ${count}`;
    if (els.bulkClear) {
      els.bulkClear.textContent = STRINGS.actions?.clearSelection || 'Сбросить';
    }
    els.bulkActions.hidden = false;
  }

  async function maybeAutoLoadMore() {
    if (!state.state?.authenticated) return;
    if (!els.appScreen?.classList.contains('active')) return;
    if (!els.main || state.isLoading || !canLoadMoreCurrentView()) return;
    const remaining = els.main.scrollHeight - els.main.scrollTop - els.main.clientHeight;
    if (remaining > 320) return;

    if (state.view === 'folder') {
      state.pageByTab.folders += 1;
    } else if (state.view === 'collection') {
      state.pageByTab.collections += 1;
    } else {
      state.pageByTab[state.tab] += 1;
    }
    await loadTab(false);
  }

  function resetDetail() {
    state.selectedItem = null;
    state.detailRequestId += 1;
    els.detailTitle.textContent = STRINGS.labels?.imageDetails || 'Детали изображения';
    els.detailPreview.innerHTML = `<span>${(STRINGS.labels && STRINGS.labels.noPreview) || 'No preview'}</span>`;
    els.detailMeta.innerHTML = '';
  }

  function resolveStatusData(item) {
    const rawStatus =
      item?.status_name ||
      item?.file_status ||
      item?.status ||
      item?.workflow_status ||
      item?.extra?.status ||
      item?.self?.status ||
      item?.meta?.status ||
      '';
    const name = typeof rawStatus === 'object'
      ? (rawStatus?.name || rawStatus?.title || rawStatus?.label || '')
      : (rawStatus || '');
    const color =
      (typeof rawStatus === 'object' ? rawStatus?.color : '') ||
      item?.status_color ||
      item?.file_status_color ||
      item?.extra?.status?.color ||
      item?.self?.status?.color ||
      '';
    return { name: String(name || '').trim(), color: String(color || '').trim() };
  }

  function applyStatusBadgeStyles(statusBadge, color) {
    statusBadge.style.borderColor = '#e5e7eb';
    statusBadge.style.background = 'rgba(248, 250, 252, 0.96)';
    statusBadge.style.color = '#334155';
    if (typeof color !== 'string') return;
    const safe = color.trim();
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(safe)) return;
    let hex = safe.slice(1);
    if (hex.length === 3) hex = hex.split('').map((ch) => ch + ch).join('');
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    statusBadge.style.borderColor = safe;
    statusBadge.style.background = `rgba(${r}, ${g}, ${b}, 0.75)`;
    statusBadge.style.color = '#1f2937';
  }

  function buildDetailMeta(item, fullInfo = null) {
    const source = fullInfo && typeof fullInfo === 'object' ? { ...item, ...fullInfo } : item;
    const statusData = resolveStatusData(source);
    const rows = [
      ['ID', source.id || source.file_id || source.pk || '-'],
      ['Type', (UiUtils.fileExtension ? UiUtils.fileExtension(source).toUpperCase() : '') || source.ext || source.mime || source.type || 'FILE'],
      [STRINGS.labels?.status || 'Статус', statusData.name || '-'],
      ['Info', (UiUtils.fileSubtitle ? UiUtils.fileSubtitle(source) : '') || '-'],
    ];

    const attrsById = new Map();
    const typeGroups = source.type && Array.isArray(source.type.groups) ? source.type.groups : [];
    typeGroups.forEach((group) => {
      (group.attributes || []).forEach((attr) => {
        attrsById.set(String(attr.id), attr.name || `Attribute ${attr.id}`);
      });
    });

    const attrRows = [];
    if (Array.isArray(source.metadata)) {
      source.metadata.forEach((entry) => {
        const key = attrsById.get(String(entry.id)) || entry.attribute?.name || entry.name || entry.key || `Attribute ${entry.id ?? ''}`.trim();
        if (!key) return;
        attrRows.push([key, entry.value]);
      });
    }
    if (!attrRows.length && source.additional && typeof source.additional === 'object' && !Array.isArray(source.additional)) {
      Object.entries(source.additional).forEach(([key, value]) => {
        if (!key) return;
        attrRows.push([key, value]);
      });
    }

    return { rows, attrRows };
  }

  function renderDetailMeta(meta) {
    els.detailMeta.innerHTML = '';

    meta.rows.forEach(([key, value]) => {
      const row = document.createElement('div');
      row.className = 'mq-dam-detail-meta-row';
      const k = document.createElement('div');
      k.className = 'mq-dam-detail-meta-key';
      k.textContent = String(key);
      const v = document.createElement('div');
      v.className = 'mq-dam-detail-meta-value';
      v.textContent = UiUtils.metaValue ? UiUtils.metaValue(value) : String(value ?? '-');
      row.appendChild(k);
      row.appendChild(v);
      els.detailMeta.appendChild(row);
    });

    if (meta.attrRows.length) {
      const section = document.createElement('div');
      section.className = 'mq-dam-meta-section';
      const title = document.createElement('div');
      title.className = 'mq-dam-meta-section-title';
      title.textContent = STRINGS.labels?.attributes || 'Attributes';
      section.appendChild(title);

      meta.attrRows.forEach(([key, value]) => {
        const row = document.createElement('div');
        row.className = 'mq-dam-detail-meta-row is-attr';
        const k = document.createElement('div');
        k.className = 'mq-dam-detail-meta-key';
        k.textContent = String(key);
        const v = document.createElement('div');
        v.className = 'mq-dam-detail-meta-value';
        v.textContent = UiUtils.attributeValue ? UiUtils.attributeValue(value) : String(value ?? '-');
        row.appendChild(k);
        row.appendChild(v);
        section.appendChild(row);
      });

      els.detailMeta.appendChild(section);
    }
  }

  function resolveFilesOrderForApi() {
    return state.fileFilters.order === '-size' ? '-filesize' : state.fileFilters.order;
  }

  function buildFileFiltersForApi() {
    if (state.tab !== 'files' || state.view !== 'list') return [];
    const filters = [];

    if (state.fileFilters.ext !== 'all') {
      const values = UiUtils.extensionGroup ? UiUtils.extensionGroup(state.fileFilters.ext) : [state.fileFilters.ext];
      const cleanValues = (values || []).map((value) => String(value || '').trim().toUpperCase()).filter(Boolean);
      if (cleanValues.length) {
        filters.push({
          field: -9,
          id: -9,
          exp: 'in',
          license_attribute: false,
          value: cleanValues,
        });
      }
    }

    if (state.fileFilters.status !== 'all') {
      const statusId = Number.parseInt(String(state.fileFilters.status), 10);
      if (Number.isFinite(statusId)) {
        filters.push({
          field: -5,
          id: -5,
          exp: 'in',
          license_attribute: false,
          value: [statusId],
        });
      }
    }

    return filters;
  }

  function resolveFolderStats(item) {
    const countRaw = item?.files_count ?? item?.filesCount ?? item?.count ?? item?.items_count ?? 0;
    const sizeRaw = item?.files_size ?? item?.filesSize ?? item?.size ?? item?.bytes ?? 0;
    const count = Number.isFinite(Number(countRaw)) ? Number(countRaw) : 0;
    const sizeLabel = UiUtils.formatFileSize ? UiUtils.formatFileSize(sizeRaw) : '';
    const childCountRaw = item?.children_count ?? item?.child_count ?? item?.folders_count ?? item?.subfolders_count ?? item?.subfolder_count ?? 0;
    const hasChildren = Boolean(item?.has_children) || Number(childCountRaw) > 0 || (Array.isArray(item?.children) && item.children.length > 0);
    if (count <= 0 && (!sizeLabel || sizeLabel === '-' || sizeLabel === '0 B') && hasChildren) {
      return 'файлы в подпапках';
    }
    return `всего файлов: ${count}${sizeLabel && sizeLabel !== '-' ? ` / ${sizeLabel}` : ''}`;
  }

  function resolveCollectionSubtitle(item, knownImageCount, collectionId) {
    const totalFromState = Number(state.collectionImageCountById[`total:${collectionId}`] ?? NaN);
    const totalFromItem = Number(item?.files_count ?? item?.count ?? NaN);
    const totalFiles = Number.isFinite(totalFromState) ? totalFromState : totalFromItem;

    if (knownImageCount != null && Number.isFinite(totalFiles) && totalFiles > 0) {
      return `${knownImageCount} изображений из ${totalFiles} файлов`;
    }

    if (knownImageCount != null) {
      return `${knownImageCount} изображений`;
    }

    if (Number.isFinite(totalFiles)) {
      return `всего файлов: ${totalFiles}`;
    }

    return 'всего файлов: 0';
  }

  function renderGrid() {
    const items = state.items[currentItemsKey()] || [];
    els.grid.innerHTML = '';
    els.main?.classList.toggle('is-empty', !items.length);

    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'mq-dam-empty';
      const emptyKey = state.view === 'folder' ? 'folderDetail' : state.view === 'collection' ? 'collectionDetail' : state.tab;
      const collectionTotal = state.view === 'collection' ? Number(state.collectionImageCountById[`total:${state.collectionId}`] || 0) : 0;
      const folderTotal = state.view === 'folder' ? Number(state.activeFolderTotalFiles || 0) : 0;
      if (state.view === 'collection' && collectionTotal > 0 && !state.hasMore.collectionDetail) {
        empty.textContent = `В коллекции нет изображений. Всего файлов: ${collectionTotal}.`;
      } else if (state.view === 'folder' && folderTotal > 0 && !state.hasMore.folderDetail) {
        empty.textContent = `В папке нет изображений для добавления. Всего файлов: ${folderTotal}.`;
      } else {
        empty.textContent = (STRINGS.emptyByTab && STRINGS.emptyByTab[emptyKey]) || 'No assets found.';
      }
      els.grid.appendChild(empty);
      return;
    }

    items.forEach((item) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'mq-dam-card-item';

      const title = (UiUtils.fileTitle ? UiUtils.fileTitle(item) : null) || item.name || item.title || item.perfect_name || item.filename || item.file_name || `#${item.id}`;
      const preview = (UiUtils.getItemPreviewUrl ? UiUtils.getItemPreviewUrl(item) : null) || item.preview_url || item.preview || item.thumbnail || '';
      const isFolder = !!(UiUtils.isFolderItem && UiUtils.isFolderItem(item));
      const isCollectionByTab = state.tab === 'collections' && state.view === 'list';
      const isCollection = isCollectionByTab || !!(UiUtils.isCollectionItem && UiUtils.isCollectionItem(item));
      const collectionId = item?.id || item?.collection_id || item?.pk || '';
      const knownImageCount = collectionId ? state.collectionImageCountById[String(collectionId)] : null;
      const subtitle = isFolder
        ? resolveFolderStats(item)
        : isCollection
          ? resolveCollectionSubtitle(item, knownImageCount, collectionId)
          : (UiUtils.fileSubtitle ? UiUtils.fileSubtitle(item) : [item.ext || item.mime || item.type || '', item.filesize || item.file_size || ''].filter(Boolean).join(' '));
      const ext = UiUtils.fileExtension ? UiUtils.fileExtension(item) : '';
      const size = UiUtils.formatFileSize ? UiUtils.formatFileSize(item.filesize || item.file_size || item.size || item.bytes) : '';
      const resolution = UiUtils.resolveResolution ? UiUtils.resolveResolution(item) : '';
      const badges = !isFolder && !isCollection
        ? [ext ? ext.toUpperCase() : '', size && size !== '-' ? size : '', resolution && resolution !== '-' ? resolution : ''].filter(Boolean)
        : [];

      card.addEventListener('click', () => {
        if (isFolder) {
          openFolder(item);
          return;
        }

        if (isCollection) {
          openCollection(item);
          return;
        }

        selectItem(item);
      });

      const thumbClass = isFolder ? 'folder-thumb' : isCollection ? 'collection-thumb' : '';
      const thumbContent = preview
        ? `<img src="${preview}" alt="">`
        : isCollection
          ? '<span class="mq-dam-collection-placeholder" aria-hidden="true"><span class="mq-dam-collection-doc mq-dam-collection-doc-back"></span><span class="mq-dam-collection-doc mq-dam-collection-doc-front"><span class="mq-dam-collection-play"></span></span></span>'
          : `<span>${isFolder ? ' ' : 'MQ'}</span>`;
      const statusData = !isFolder && !isCollection ? resolveStatusData(item) : { name: '', color: '' };
      const selected = !isFolder && !isCollection && isSelectedFile(item);
      const addLabel = STRINGS.actions?.add || 'Добавить';
      card.innerHTML = `
        <div class="mq-dam-thumb ${thumbClass}">
          ${thumbContent}
          ${statusData.name ? `<span class="mq-dam-file-status-badge">${statusData.name}</span>` : ''}
          ${!isFolder && !isCollection ? `<button type="button" class="mq-dam-card-select${selected ? ' active' : ''}" aria-label="${addLabel}" aria-pressed="${selected ? 'true' : 'false'}"></button>` : ''}
        </div>
        <div class="mq-dam-card-meta">
          ${badges.length ? `<div class="mq-dam-thumb-badges">${badges.map((badge) => `<span class="mq-dam-thumb-badge">${badge}</span>`).join('')}</div><div class="mq-dam-card-divider"></div>` : ''}
          <div class="mq-dam-card-title">${title}</div>
          <div class="mq-dam-card-subtitle">${subtitle}</div>
          ${!isFolder && !isCollection ? `<div class="mq-dam-card-actions"><button type="button" class="mq-dam-card-insert">${addLabel}</button></div>` : ''}
        </div>
      `;
      if (selected) card.classList.add('is-selected');

      const insertBtn = card.querySelector('.mq-dam-card-insert');
      if (insertBtn) {
        insertBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          state.selectedItem = item;
          importSelected();
        });
      }
      const selectBtn = card.querySelector('.mq-dam-card-select');
      if (selectBtn) {
        selectBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          toggleSelectedFile(item);
          renderGrid();
        });
      }
      const statusBadge = card.querySelector('.mq-dam-file-status-badge');
      if (statusBadge) {
        applyStatusBadgeStyles(statusBadge, statusData.color);
      }

      els.grid.appendChild(card);
    });
  }

  function selectItem(item) {
    state.selectedItem = item;
    const requestId = state.detailRequestId + 1;
    state.detailRequestId = requestId;
    const title = (UiUtils.fileTitle ? UiUtils.fileTitle(item) : null) || item.name || item.title || item.perfect_name || item.filename || item.file_name || `#${item.id}`;
    const preview = (UiUtils.getItemPreviewUrl ? UiUtils.getItemPreviewUrl(item) : null) || item.preview_url || item.preview || item.thumbnail || '';
    els.detailTitle.textContent = title;
    els.detailPreview.innerHTML = preview ? `<img src="${preview}" alt="">` : `<span>${(STRINGS.labels && STRINGS.labels.noPreview) || 'No preview'}</span>`;
    renderDetailMeta(buildDetailMeta(item));

    fetchFileInfo(item)
      .then((info) => {
        if (!info || requestId !== state.detailRequestId) return;
        const source = { ...item, ...info };
        const nextTitle = (UiUtils.fileTitle ? UiUtils.fileTitle(source) : null) || source.name || source.title || source.perfect_name || source.filename || source.file_name || `#${source.id}`;
        const nextPreview = (UiUtils.getItemPreviewUrl ? UiUtils.getItemPreviewUrl(source) : null) || source.preview_url || source.preview || source.thumbnail || '';
        els.detailTitle.textContent = nextTitle;
        els.detailPreview.innerHTML = nextPreview ? `<img src="${nextPreview}" alt="">` : `<span>${(STRINGS.labels && STRINGS.labels.noPreview) || 'No preview'}</span>`;
        renderDetailMeta(buildDetailMeta(item, info));
      })
      .catch(() => {});
  }

  function resolveProxyRequest() {
    const query = els.search.value.trim();
    const page = state.pageByTab[state.tab];

    if (state.view === 'folder') {
      const currentFolder = state.folderStack[state.folderStack.length - 1];
      return {
        path: `/api/folders/${currentFolder.id}/files/`,
        method: 'POST',
        body: {
          extra_fields: FILE_DETAIL_EXTRA_FIELDS,
          with_folders: true,
          filters: [],
          use_semantic_search: false,
        },
        query: { page, per_page: 24, q: query, order: '-created' },
      };
    }

    if (state.view === 'collection') {
      return {
        path: `/api/collections/${state.collectionId}/files/`,
        method: 'POST',
        body: {
          extra_fields: FILE_DETAIL_EXTRA_FIELDS,
          filters: [],
          use_semantic_search: false,
        },
        query: { page, per_page: 24, q: query, order: '-created' },
      };
    }

    if (state.tab === 'files') {
      if (query && state.view === 'list') {
        return {
          path: '/api/search/files/',
          method: 'GET',
          query: { q: query },
        };
      }
      return {
        path: '/api/files/',
        method: 'POST',
        body: {
          extra_fields: FILE_DETAIL_EXTRA_FIELDS,
          with_folders: false,
          filters: buildFileFiltersForApi(),
          use_semantic_search: false,
        },
        query: { page, per_page: 24, q: query, order: resolveFilesOrderForApi() },
      };
    }

    if (state.tab === 'folders') {
      if (query) {
        return {
          path: '/api/search/folders/',
          method: 'GET',
          query: { q: query },
        };
      }
      return {
        path: '/api/common/folders-tree/root/',
        method: 'POST',
        body: {},
      };
    }

    if (query) {
      return {
        path: '/api/search/collections/',
        method: 'GET',
        query: { q: query },
      };
    }

    return {
      path: '/api/collections/list/',
      method: 'POST',
      body: {
        extra_fields: FILE_DETAIL_EXTRA_FIELDS,
        filters: [],
        use_semantic_search: false,
      },
      query: { page, per_page: 24 },
    };
  }

  async function loadTab(reset = false) {
    if (!state.state?.authenticated) return;
    if (!els.appScreen?.classList.contains('active')) return;

    if (reset) {
      state.pageByTab[state.tab] = 1;
      if (state.view === 'folder') state.hasMore.folderDetail = true;
      if (state.view === 'collection') state.hasMore.collectionDetail = true;
      if (state.view === 'list') state.hasMore[state.tab] = true;
    }

    const proxyRequest = resolveProxyRequest();
    const itemsKey = currentItemsKey();
    if (reset) {
      state.items[itemsKey] = [];
      renderGrid();
    }
    state.isLoading = true;
    setStatus((STRINGS.loadingByTab && STRINGS.loadingByTab[state.view === 'list' ? state.tab : state.view === 'folder' ? 'folderDetail' : 'collectionDetail']) || 'Loading assets...');
    try {
      const data = await request('proxy', { method: 'POST', body: proxyRequest });
      const rawItems = window.MQDamHelpers.extractItemsFromPayload(data);
      let items = [...rawItems];

      if (state.tab === 'folders' && state.view === 'list' && !els.search.value.trim()) {
        if (UiUtils.resolveRootFolders) {
          items = UiUtils.resolveRootFolders(items);
        }
      }

      if (state.tab === 'files' && state.view === 'list') {
        items = filterInsertableFiles(items);
        updateAvailableExtensions(items, { reset: !!reset });
        renderExtensionOptions();
        items = sortByActiveOrder(items);
      } else if (state.view === 'folder') {
        items = filterInsertableFiles(items, { keepFolders: true });
        const totalFiles = Number(data?.pagination?.total_files_count ?? data?.pagination?.count ?? data?.pagination?.total_count ?? data?.pagination?.total ?? NaN);
        const totalSize = Number(data?.pagination?.total_files_size ?? NaN);
        if (Number.isFinite(totalFiles)) state.activeFolderTotalFiles = totalFiles;
        else if (reset) state.activeFolderTotalFiles = 0;
        if (Number.isFinite(totalSize)) state.activeFolderTotalSize = totalSize;
        else if (reset) state.activeFolderTotalSize = 0;
      } else if (state.view === 'collection') {
        items = filterInsertableFiles(items);
        const totalFromPagination = Number(data?.pagination?.total_files_count ?? data?.pagination?.count ?? data?.pagination?.total_count ?? data?.pagination?.total ?? NaN);
        const totalFromCollection = Number(state.collectionImageCountById[`total:${state.collectionId}`] ?? NaN);
        if (Number.isFinite(totalFromPagination)) {
          state.collectionImageCountById[`total:${state.collectionId}`] = totalFromPagination;
        } else if (!Number.isFinite(totalFromCollection)) {
          state.collectionImageCountById[`total:${state.collectionId}`] = Number(state.collectionImageCountById[`total:${state.collectionId}`] || 0);
        }
        state.activeCollectionImageCount = reset ? items.length : state.activeCollectionImageCount + items.length;
      }

      const mergedItems = reset ? items : [...state.items[itemsKey], ...items];
      state.items[itemsKey] =
        state.tab === 'files' && state.view === 'list'
          ? sortByActiveOrder(filterByActiveExtension(filterByActiveStatus(mergedItems)))
          : mergedItems;
      state.hasMore[itemsKey] = computeHasMore(proxyRequest, data, rawItems);
      if (state.view === 'collection' && state.collectionId && !state.hasMore.collectionDetail) {
        state.collectionImageCountById[String(state.collectionId)] = state.activeCollectionImageCount;
      }
      renderBreadcrumb();
      renderGrid();
      if (state.view === 'folder' && !state.hasMore.folderDetail && Number(state.activeFolderTotalFiles) > 0) {
        const shownImages = state.items.folderDetail.filter((entry) => !(UiUtils.isFolderItem && UiUtils.isFolderItem(entry))).length;
        if (shownImages < state.activeFolderTotalFiles) {
          setStatus(`Показаны изображения: ${shownImages} из ${state.activeFolderTotalFiles} файлов в папке.`);
        } else {
          setStatus('');
        }
      } else if (state.view === 'collection' && !state.hasMore.collectionDetail) {
        const totalFiles = Number(state.collectionImageCountById[`total:${state.collectionId}`] ?? NaN);
        const shownImages = Number(state.activeCollectionImageCount || 0);
        if (Number.isFinite(totalFiles) && totalFiles > shownImages) {
          setStatus(`Показаны изображения: ${shownImages} из ${totalFiles} файлов в коллекции.`);
        } else {
          setStatus('');
        }
      } else {
        setStatus('');
      }
    } catch (error) {
      setStatus(error.message, true);
      const message = String(error?.message || '').toLowerCase();
      if (message.includes('session is not configured')) {
        state.state = null;
        resetAppState();
        showScreen('login');
      }
    } finally {
      state.isLoading = false;
      updateScrollTopButton();
      maybeAutoLoadMore();
    }
  }

  async function loadState() {
    try {
      const payload = await request('state');
      state.state = payload.state || {};
      els.domain.value = domainDisplayValue(state.state.domain || '');
      els.email.value = state.state.email || '';
      els.codeWrap.hidden = true;
      els.code.value = '';
      renderAccountMeta();
      if (state.state.authenticated) {
        resetAppState();
        showScreen('app');
        await loadExtensionOptions();
        renderStatusOptions();
        renderSortOptions();
        await loadStatusOptions();
        await loadTab(true);
      } else {
        resetAppState();
        showScreen('login');
      }
    } catch (error) {
      showScreen('login');
      setStatus(error.message, true);
    }
  }

  async function login() {
    els.loginError.hidden = true;
    try {
      const normalizedDomain = window.MQDamHelpers.normalizeDomain(els.domain.value);
      els.domain.value = domainDisplayValue(normalizedDomain);
      const loginPayload = await request('login', {
        method: 'POST',
        body: {
          domain: normalizedDomain,
          email: els.email.value.trim(),
          password: els.password.value,
          code: els.code.value.trim(),
        },
      });

      if (loginPayload && loginPayload.tfa_code_required) {
        els.codeWrap.hidden = false;
        els.loginError.hidden = false;
        els.loginError.textContent = (STRINGS.labels && STRINGS.labels.tfaHelper) || 'Enter the verification code sent by Mediaquad.';
        els.code.focus();
        return;
      }

      if (loginPayload && loginPayload.password_change_required) {
        throw new Error('Для этого аккаунта требуется смена пароля в Mediaquad DAM. Смените пароль и повторите вход.');
      }

      const statePayload = await request('state');
      if (!statePayload?.state?.authenticated) {
        throw new Error('Вход выполнен, но сессия не создана. Проверьте домен/учётные данные и политику безопасности аккаунта.');
      }

      state.state = {
        domain: normalizedDomain,
        email: els.email.value.trim(),
        authenticated: true,
      };
      renderAccountMeta();
      resetAppState();
      showScreen('app');
      await loadExtensionOptions();
      renderStatusOptions();
      renderSortOptions();
      await loadStatusOptions();
      await loadTab(true);
    } catch (error) {
      const rawMessage = String(error?.message || '');
      const mappedMessage = rawMessage.includes('session cookie is missing')
        ? 'Сессия не создана. Проверьте email/пароль и обязательные действия в аккаунте DAM (смена пароля, 2FA).'
        : rawMessage;
      els.loginError.hidden = false;
      els.loginError.textContent = mappedMessage;
    }
  }

  async function logout() {
    try {
      await request('logout', { method: 'POST' });
    } catch (_error) {}
    state.state = null;
    resetAppState();
    setStatus('');
    showScreen('login');
  }

  function resolveDownloadUrl(item) {
    const fileId = item.id || item.file_id || item.pk;
    if (state.view === 'collection' && state.collectionId && fileId) {
      return `/api/collections/${state.collectionId}/files/${fileId}/download/`;
    }
    if (fileId) {
      return `/api/files/${fileId}/actions/download/`;
    }
    return item.download_url || item.download || item.original_url || item.url || '';
  }

  function getCurrentPostId() {
    if (config.currentPostId) {
      const localizedId = Number.parseInt(String(config.currentPostId), 10);
      if (Number.isFinite(localizedId) && localizedId > 0) return localizedId;
    }

    if (window.wp?.data?.select) {
      try {
        const editor = window.wp.data.select('core/editor');
        const selectedId = editor?.getCurrentPostId?.();
        const currentId = Number.parseInt(String(selectedId || ''), 10);
        if (Number.isFinite(currentId) && currentId > 0) return currentId;
      } catch (_error) {}
    }

    return window.MQDamHelpers.detectCurrentPostId(window.location.href);
  }

  function insertIntoEditor(attachment) {
    const plan = window.MQDamHelpers.buildEditorInsertPlan(attachment);
    if (!plan) {
      throw new Error('WordPress returned an invalid attachment payload.');
    }

    if (window.wp?.data?.dispatch && window.wp?.data?.select) {
      try {
        const editorDispatch = window.wp.data.dispatch('core/editor');
        const editorSelect = window.wp.data.select('core/editor');
        if (editorDispatch?.editPost && editorSelect?.getEditedPostContent) {
          const currentContent = String(editorSelect.getEditedPostContent?.() || '');
          const nextContent = currentContent.trim() ? `${currentContent}\n\n${plan.html}` : plan.html;
          editorDispatch.editPost({ content: nextContent });
          return true;
        }
      } catch (_error) {}
    }

    if (window.wp?.data?.dispatch && window.wp?.blocks?.createBlock) {
      try {
        const blockEditor = window.wp.data.dispatch('core/block-editor');
        if (blockEditor) {
          const block = window.wp.blocks.createBlock(plan.blockName, plan.attributes);
          if (blockEditor.insertBlock) {
            blockEditor.insertBlock(block);
            return true;
          }
          if (blockEditor.insertBlocks) {
            blockEditor.insertBlocks([block]);
            return true;
          }
        }
      } catch (_error) {}
    }

    if (window.wp?.media?.editor?.insert) {
      window.wp.media.editor.insert(plan.html);
      return true;
    }

    if (typeof window.send_to_editor === 'function') {
      window.send_to_editor(plan.html);
      return true;
    }

    throw new Error('Не удалось вставить изображение в текущий редактор WordPress.');
  }

  async function importItemToEditor(item, { closeOnSuccess = false, setProgress = null } = {}) {
    if (!item) throw new Error('Файл не выбран.');
    if (!isInsertableFile(item)) {
      throw new Error('Можно добавлять только файлы.');
    }

    if (typeof setProgress === 'function') {
      setProgress();
    }

    const filename = item.filename || item.name || item.perfect_name || '';
    const title = item.title || item.name || item.perfect_name || filename;
    let downloadUrl = resolveInsertUrl(item);
    let info = null;
    if (!downloadUrl) {
      info = await fetchFileInfo(item);
      downloadUrl = resolveInsertUrl(item, info);
    }
    if (!downloadUrl) {
      const versions = await fetchFileVersions(item);
      downloadUrl = resolveVersionInsertUrl(versions);
    }
    if (!downloadUrl) {
      throw new Error('Не удалось получить оригинальный URL файла.');
    }

    const data = await request('import', {
      method: 'POST',
      body: {
        title,
        filename,
        download_url: downloadUrl,
        mq_download_path: resolveDownloadUrl(item),
        source_id: item.id,
        post_id: getCurrentPostId(),
      },
    });

    if (!data.attachment) {
      throw new Error('WordPress не вернул attachment для вставки.');
    }

    insertIntoEditor(data.attachment);
    if (closeOnSuccess) {
      closeModal();
    }
  }

  async function importSelected() {
    if (!state.selectedItem) return;
    setStatus((STRINGS.actions && STRINGS.actions.adding) || 'Добавление...');
    try {
      await importItemToEditor(state.selectedItem, { closeOnSuccess: true });
      setStatus('Добавлено.');
    } catch (error) {
      setStatus(error.message, true);
    }
  }

  async function importSelectedBatch() {
    if (!state.selectedFiles.size) return;
    const items = Array.from(state.selectedFiles.values());
    let success = 0;
    setStatus((STRINGS.actions && STRINGS.actions.adding) || 'Добавление...');

    for (const item of items) {
      try {
        await importItemToEditor(item, {
          closeOnSuccess: false,
          setProgress: () => setStatus(`Добавление ${success + 1} из ${items.length}...`),
        });
        success += 1;
      } catch (_error) {}
    }

    if (!success) {
      setStatus('Не удалось добавить выбранные файлы.', true);
      return;
    }

    clearSelectedFiles();
    setStatus(`Добавлено: ${success}.`);
    closeModal();
  }

  function bindEvents() {
    document.addEventListener('click', (event) => {
      const trigger = event.target.closest('.mq-dam-open-trigger');
      if (trigger) {
        event.preventDefault();
        openModal();
      }

      if (event.target.matches('[data-mq-close]')) {
        closeModal();
      }

      if (els.accountDropdown && els.accountBtn && !els.accountDropdown.hidden) {
        const insideAccount = event.target.closest('#mq-dam-account-btn, #mq-dam-account-dropdown');
        if (!insideAccount) {
          els.accountDropdown.hidden = true;
          els.accountBtn.setAttribute('aria-expanded', 'false');
        }
      }

      if (els.extFilter && !els.extFilter.hidden && !els.extFilter.contains(event.target) && els.extFilterMenu && !els.extFilterMenu.hidden) {
        closeFilterMenus();
      }

      if (els.statusFilter && !els.statusFilter.hidden && !els.statusFilter.contains(event.target) && els.statusFilterMenu && !els.statusFilterMenu.hidden) {
        closeFilterMenus();
      }

      if (els.sortFilter && !els.sortFilter.hidden && !els.sortFilter.contains(event.target) && els.sortFilterMenu && !els.sortFilterMenu.hidden) {
        closeFilterMenus();
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !state.isOpen) return;

      if (els.accountDropdown && !els.accountDropdown.hidden) {
        els.accountDropdown.hidden = true;
        els.accountBtn?.setAttribute('aria-expanded', 'false');
        return;
      }

      if (
        (els.extFilterMenu && !els.extFilterMenu.hidden) ||
        (els.statusFilterMenu && !els.statusFilterMenu.hidden) ||
        (els.sortFilterMenu && !els.sortFilterMenu.hidden)
      ) {
        closeFilterMenus();
        return;
      }

      closeModal();
    });

    els.loginSubmit.addEventListener('click', login);
    els.logout.addEventListener('click', logout);
    els.domain?.addEventListener('blur', () => {
      els.domain.value = domainDisplayValue(els.domain.value);
    });
    els.passwordToggle.addEventListener('click', () => {
      const visible = els.password.type === 'text';
      els.password.type = visible ? 'password' : 'text';
      els.passwordToggle.setAttribute('aria-pressed', String(!visible));
      els.passwordToggle.setAttribute('aria-label', visible ? 'Show password' : 'Hide password');
    });
    els.accountBtn.addEventListener('click', () => {
      const expanded = els.accountBtn.getAttribute('aria-expanded') === 'true';
      els.accountBtn.setAttribute('aria-expanded', String(!expanded));
      els.accountDropdown.hidden = expanded;
    });
    els.extFilterBtn?.addEventListener('click', () => toggleFilterMenu('ext'));
    els.statusFilterBtn?.addEventListener('click', () => toggleFilterMenu('status'));
    els.sortFilterBtn?.addEventListener('click', () => toggleFilterMenu('sort'));
    els.search.addEventListener('input', updateToolbarUi);
    els.search.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      loadTab(true);
    });
    els.searchClear.addEventListener('click', () => {
      els.search.value = '';
      updateToolbarUi();
      loadTab(true);
    });
    els.searchSubmit.addEventListener('click', () => loadTab(true));
    els.bulkClear?.addEventListener('click', () => {
      clearSelectedFiles();
      renderGrid();
    });
    els.bulkAdd?.addEventListener('click', () => {
      importSelectedBatch();
    });
    els.back.addEventListener('click', () => {
      if (state.view === 'folder') {
        state.folderStack.pop();
        resetDetail();
        clearSelectedFiles();
        setStatus('');
        if (state.folderStack.length) {
          loadTab(true);
        } else {
          state.view = 'list';
          state.items.folderDetail = [];
          loadTab(true);
        }
        return;
      }

      if (state.view === 'collection') {
        state.view = 'list';
        state.collectionId = null;
        state.collectionName = '';
        state.activeCollectionImageCount = 0;
        state.items.collectionDetail = [];
        resetDetail();
        clearSelectedFiles();
        setStatus('');
        loadTab(true);
      }
    });
    els.main?.addEventListener('scroll', () => {
      updateScrollTopButton();
      maybeAutoLoadMore();
    });
    els.detail?.addEventListener('scroll', updateScrollTopButton);

    els.scrollTop?.addEventListener('click', () => {
      els.main?.scrollTo({ top: 0, behavior: 'smooth' });
      els.detail?.scrollTo({ top: 0, behavior: 'smooth' });
    });

    els.tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        els.tabs.forEach((item) => item.classList.remove('active'));
        tab.classList.add('active');
        state.tab = tab.dataset.tab;
        state.view = 'list';
        state.folderStack = [];
        state.collectionId = null;
        state.collectionName = '';
        state.activeCollectionImageCount = 0;
        resetDetail();
        clearSelectedFiles();
        state.items.folderDetail = [];
        state.items.collectionDetail = [];
        closeFilterMenus();
        setStatus('');
        loadTab(true);
      });
    });
  }

  function openFolder(item) {
    state.view = 'folder';
    state.folderStack.push({
      id: item.id || item.folder_id || item.pk,
      name: item.name || item.title || item.perfect_name || `#${item.id}`,
    });
    state.activeFolderTotalFiles = 0;
    state.activeFolderTotalSize = 0;
    state.items.folderDetail = [];
    resetDetail();
    clearSelectedFiles();
    setStatus('');
    loadTab(true);
  }

  function openCollection(item) {
    state.view = 'collection';
    state.collectionId = item.id || item.collection_id || item.pk;
    state.collectionName = item.name || item.title || item.perfect_name || `#${state.collectionId}`;
    state.activeCollectionImageCount = 0;
    state.items.collectionDetail = [];
    resetDetail();
    clearSelectedFiles();
    setStatus('');
    loadTab(true);
  }

  function mountButtons() {
    const addTrigger = (container, className = '') => {
      if (!container || container.querySelector('.mq-dam-open-trigger')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `button mq-dam-open-trigger ${className}`.trim();
      button.textContent = config.pluginLabel || 'Mediaquad DAM';
      container.appendChild(button);
    };

    const classicToolbar = document.querySelector('.wp-media-buttons');
    addTrigger(classicToolbar);

    const pageActions = document.querySelector('.page-title-action')?.parentElement;
    addTrigger(pageActions);

    const editorSettings = document.querySelector('.editor-header__settings');
    if (editorSettings) {
      addTrigger(editorSettings, 'is-secondary');
    }

    const mediaToolbar = document.querySelector('.media-toolbar-secondary');
    addTrigger(mediaToolbar);
  }

  window.MQDamHelpers = window.MQDamHelpers || {};
  Object.assign(window.MQDamHelpers, window.mqDamHelpersModule || {});

  bindEvents();
  applyStaticUiStrings();
  renderExtensionOptions();
  renderStatusOptions();
  renderSortOptions();
  mountButtons();
  updateToolbarUi();
  updateScrollTopButton();
  setInterval(mountButtons, 1500);
})();
