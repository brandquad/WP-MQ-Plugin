(function (global) {
  function normalizeDomain(value) {
    const trimmed = String(value || '').trim();
    if (!trimmed) return '';
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return withProtocol.replace(/\/+$/, '');
  }

  function buildApiUrl(base, path) {
    return `${String(base || '').replace(/\/+$/, '')}/${String(path || '').replace(/^\/+/, '')}`;
  }

  function formatAttachmentForWpMedia(attachment) {
    if (!attachment || typeof attachment !== 'object') return null;
    return {
      id: attachment.id,
      title: attachment.title,
      filename: attachment.filename,
      url: attachment.url,
      mime: attachment.mime,
      type: attachment.type,
      subtype: attachment.subtype,
      sizes: attachment.sizes || {},
    };
  }

  function createFileMarkup(attachment) {
    if (!attachment) return '';
    if (attachment.type === 'image') {
      const className = attachment.id ? `wp-image-${attachment.id}` : '';
      const alt = String(attachment.title || '').replace(/"/g, '&quot;');
      return `<figure class="wp-block-image size-full"><img src="${attachment.url}" alt="${alt}" class="${className}"></figure>`;
    }
    const label = attachment.title || attachment.filename || attachment.url;
    return `<a href="${attachment.url}">${label}</a>`;
  }

  function detectCurrentPostId(value) {
    const raw = String(value || '');
    if (!raw) return 0;

    try {
      const url = new URL(raw, 'https://example.com');
      const params = url.searchParams;
      const candidates = [
        params.get('post'),
        params.get('post_ID'),
        params.get('attachment_id'),
      ];

      for (const candidate of candidates) {
        const id = Number.parseInt(String(candidate || ''), 10);
        if (Number.isFinite(id) && id > 0) return id;
      }
    } catch (_error) {}

    return 0;
  }

  function buildEditorInsertPlan(attachment) {
    const payload = formatAttachmentForWpMedia(attachment);
    if (!payload || !payload.url) return null;

    if (payload.type === 'image') {
      return {
        kind: 'block',
        blockName: 'core/image',
        attributes: {
          id: payload.id,
          url: payload.url,
          alt: payload.title || '',
          mediaId: payload.id,
          sizeSlug: 'full',
          linkDestination: 'none',
        },
        html: createFileMarkup(payload),
      };
    }

    return {
      kind: 'block',
      blockName: 'core/file',
      attributes: {
        id: payload.id,
        href: payload.url,
        fileName: payload.title || payload.filename || payload.url,
      },
      html: createFileMarkup(payload),
    };
  }

  function extractItemsFromPayload(data) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
      const keys = ['result', 'items', 'data', 'list', 'rows', 'objects', 'nodes', 'files', 'folders', 'collections'];
      for (const key of keys) {
        if (Array.isArray(data[key])) return data[key];
      }
      if (data.data && typeof data.data === 'object') return extractItemsFromPayload(data.data);
      if (data.result && typeof data.result === 'object') return extractItemsFromPayload(data.result);
    }
    return [];
  }

  function fileExtension(item) {
    const raw = item?.ext || item?.extension || item?.file_ext || item?.file_type || item?.mime || '';
    return String(raw).toLowerCase().replace(/^image\//, '').trim();
  }

  function filterFilesByExtension(items, ext) {
    const mode = String(ext || 'all').toLowerCase();
    if (mode === 'all') return Array.isArray(items) ? [...items] : [];
    return (items || []).filter((item) => fileExtension(item) === mode);
  }

  function sortFilesClientSide(items, order, locale = 'ru') {
    const mode = String(order || '-created');
    const desc = mode.startsWith('-');
    const key = desc ? mode.slice(1) : mode;
    const toTime = (value) => {
      if (!value) return 0;
      const ms = Date.parse(String(value));
      return Number.isFinite(ms) ? ms : 0;
    };
    const toNumber = (value) => {
      const num = Number(value);
      return Number.isFinite(num) ? num : 0;
    };
    const titleOf = (item) => String(item?.name || item?.title || item?.perfect_name || item?.filename || '').trim();
    const collator = new Intl.Collator(locale === 'ru' ? 'ru' : 'en', { sensitivity: 'base', numeric: true });

    const sorted = [...(items || [])].sort((a, b) => {
      if (key === 'name') {
        return collator.compare(titleOf(a), titleOf(b));
      }
      if (key === 'updated') {
        const av = toTime(a?.updated || a?.modified || a?.updated_at || a?.date_updated);
        const bv = toTime(b?.updated || b?.modified || b?.updated_at || b?.date_updated);
        return av - bv;
      }
      if (key === 'size' || key === 'filesize') {
        const av = toNumber(a?.filesize || a?.file_size || a?.size || a?.bytes);
        const bv = toNumber(b?.filesize || b?.file_size || b?.size || b?.bytes);
        return av - bv;
      }
      const av = toTime(a?.created || a?.created_at || a?.date_created);
      const bv = toTime(b?.created || b?.created_at || b?.date_created);
      return av - bv;
    });

    return desc ? sorted.reverse() : sorted;
  }

  const api = {
    normalizeDomain,
    buildApiUrl,
    formatAttachmentForWpMedia,
    createFileMarkup,
    detectCurrentPostId,
    buildEditorInsertPlan,
    fileExtension,
    filterFilesByExtension,
    sortFilesClientSide,
    extractItemsFromPayload,
  };

  global.MQDamHelpers = Object.assign(global.MQDamHelpers || {}, api);

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
