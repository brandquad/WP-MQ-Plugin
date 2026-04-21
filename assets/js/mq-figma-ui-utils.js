(function (root, factory) {
  const api = factory();
  root.MediaquadUiUtils = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const FIGMA_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'];
  const EXT_LABELS = {
    jpg: 'JPG/JPEG',
    jpeg: 'JPG/JPEG',
    tif: 'TIF/TIFF',
    tiff: 'TIF/TIFF',
  };

  function normalizeErrorMessage(message) {
    let source = message;
    if (source && typeof source === 'object') {
      source =
        source.message ||
        source.error ||
        source.detail ||
        (() => {
          try {
            return JSON.stringify(source);
          } catch {
            return '[unknown error object]';
          }
        })();
    }
    const raw = String(source || '').trim();
    if (!raw) return '';
    const withoutPrefix = raw.replace(/^Request failed with \d{3}:\s*/i, '');
    return withoutPrefix.replace(/<br\s*\/?>/gi, '\n').replace(/\s*\n\s*/g, '\n').trim();
  }

  function normalizeDomain(value) {
    let normalized = String(value || '').trim();
    normalized = normalized.replace(/^https?:\/\//i, '');
    normalized = normalized.replace(/\/+$/, '');
    return normalized;
  }

  function isValidDomain(value) {
    const labels = String(value || '').split('.').filter(Boolean);
    if (labels.length < 3) return false;
    return labels.every((label) => {
      if (!label.length || label.length > 63) return false;
      if (label.startsWith('-') || label.endsWith('-')) return false;
      return /^[a-z0-9-]+$/i.test(label);
    });
  }

  function extractList(data) {
    if (Array.isArray(data)) return data;
    if (data && typeof data === 'object') {
      const keys = ['result', 'items', 'data', 'list', 'rows', 'objects', 'nodes', 'folders', 'collections'];
      for (const key of keys) {
        if (Array.isArray(data[key])) return data[key];
      }
    }
    return [];
  }

  function computeHasMore(payload, itemsLength, page, perPage) {
    let hasMore = itemsLength >= perPage;
    if (payload) {
      if (typeof payload.has_more === 'boolean') {
        hasMore = payload.has_more;
      } else if (payload.next !== undefined) {
        hasMore = Boolean(payload.next);
      } else if (payload.pagination) {
        const pagination = payload.pagination;
        const count = Number(pagination.count ?? pagination.total_count);
        if (Number.isFinite(count)) {
          hasMore = page * perPage < count;
        }
      }
    }
    return hasMore;
  }

  function fileTitle(item) {
    return item.name || item.title || item.perfect_name || item.file_name || 'Untitled';
  }

  function fileExtension(item) {
    const raw = (item.extension || item.ext || item.file_ext || item.mime || '').toString().toLowerCase().trim();
    if (!raw) return '';
    if (raw.includes('/')) {
      return raw.split('/').pop().replace(/\+xml$/, '').replace('.', '');
    }
    return raw.replace('.', '');
  }

  function normalizeExtensionValue(value) {
    return String(value || '').trim().toLowerCase().replace('.', '');
  }

  function extensionGroup(value) {
    if (value === 'jpg' || value === 'jpeg') return ['jpg', 'jpeg'];
    if (value === 'tif' || value === 'tiff') return ['tif', 'tiff'];
    return [value];
  }

  function buildExtLabel(value) {
    const normalized = normalizeExtensionValue(value);
    if (!normalized) return '';
    return EXT_LABELS[normalized] || normalized.toUpperCase();
  }

  function extractExtensionsArray(payload) {
    if (!payload) return [];
    if (Array.isArray(payload)) return payload;
    if (payload.result !== undefined) return extractExtensionsArray(payload.result);
    if (payload.data && typeof payload.data === 'object') return extractExtensionsArray(payload.data);
    const collected = [];
    Object.values(payload).forEach((value) => {
      if (Array.isArray(value)) {
        collected.push(...value);
        return;
      }
      if (value && typeof value === 'object') {
        collected.push(...extractExtensionsArray(value));
      }
    });
    if (collected.length) return collected;
    return [];
  }

  function normalizeExtensions(values) {
    const set = new Set();
    values.forEach((value) => {
      const ext = normalizeExtensionValue(value);
      if (!ext) return;
      if (!/^[a-z0-9]{2,10}$/i.test(ext)) return;
      set.add(ext);
    });
    return Array.from(set).sort();
  }

  function extractNamedValue(value) {
    if (!value || typeof value !== 'object') return '';
    return (
      value.value ||
      value.name ||
      value.title ||
      value.label ||
      value.email ||
      value.filename ||
      value.file_name ||
      value.perfect_name ||
      ''
    );
  }

  function attributeValue(value) {
    if (value == null || value === '') return '-';
    if (typeof value === 'boolean') return value ? 'Да' : 'Нет';
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string') {
      const cleaned = value
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .trim();
      return cleaned || '-';
    }
    if (Array.isArray(value)) {
      const flat = value
        .map((item) => {
          if (item == null) return '';
          if (typeof item === 'string' || typeof item === 'number') return String(item);
          if (typeof item === 'boolean') return item ? 'Да' : 'Нет';
          const named = extractNamedValue(item);
          return named ? String(named) : '';
        })
        .filter(Boolean);
      return flat.length ? flat.join(', ') : '-';
    }
    if (typeof value === 'object') {
      const named = extractNamedValue(value);
      if (named) return String(named);
      if (value.url || value.original_url || value.preview_url) {
        return value.filename || value.file_name || value.perfect_name || 'Файл';
      }
      return '-';
    }
    return String(value);
  }

  function metaValue(value) {
    if (value == null || value === '') return '-';
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    if (typeof value === 'string') {
      return value
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<[^>]+>/g, '')
        .trim() || '-';
    }
    if (Array.isArray(value)) {
      const simple = value.every((item) => item == null || ['string', 'number', 'boolean'].includes(typeof item));
      return simple ? value.map((item) => String(item)).join(', ') : JSON.stringify(value, null, 2);
    }
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    return String(value);
  }

  function resolveAuthor(source) {
    if (source.author_name) return source.author_name;
    if (typeof source.author === 'string') return source.author;
    if (source.author && typeof source.author === 'object') {
      return source.author.name || source.author.email || '-';
    }
    if (source.owner && typeof source.owner === 'object') {
      return source.owner.name || source.owner.email || '-';
    }
    return source.user_full_name || '-';
  }

  function resolveResolution(source) {
    if (source.image_resolution) return source.image_resolution;
    if (source.resolution) return source.resolution;
    if (source.width && source.height) return `${source.width}x${source.height}`;
    return source.dimensions || '-';
  }

  function resolvePixelSize(source) {
    const width = Number(source?.width);
    const height = Number(source?.height);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height };
    }
    const resolution = resolveResolution(source);
    const match = typeof resolution === 'string' ? resolution.match(/^(\d+)\s*x\s*(\d+)$/i) : null;
    if (!match) return null;
    return {
      width: Number(match[1]),
      height: Number(match[2]),
    };
  }

  function filesLabel(count) {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return 'file';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'files';
    return 'files';
  }

  function formatFileSize(value) {
    const size = Number(value);
    if (!Number.isFinite(size) || size <= 0) return '-';
    const units = ['B', 'KB', 'MB', 'GB'];
    let idx = 0;
    let num = size;
    while (num >= 1024 && idx < units.length - 1) {
      num /= 1024;
      idx += 1;
    }
    return `${num.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
  }

  function isFolderItem(item) {
    if (item.type && item.type.toString().toLowerCase() === 'folder') return true;
    if (typeof item.is_folder === 'boolean') return item.is_folder;
    return false;
  }

  function isCollectionItem(item) {
    if (!item || typeof item !== 'object') return false;
    const typeValue = typeof item.type === 'string'
      ? item.type
      : typeof item.object_type === 'string'
        ? item.object_type
        : '';
    if (typeValue && typeValue.toLowerCase() === 'collection') return true;
    return Boolean(item.collection_id || item.cover_file || item.files_count || item.objects_count);
  }

  function getItemPreviewUrl(item) {
    if (isFolderItem(item)) return '';
    if (isCollectionItem(item)) {
      return item.cover_file || item.cover || item.preview || item.preview_url || '';
    }
    return item.user_cover_url || item.cover_url || item.cover || item.preview_url || item.thumb || item.custom_cover_url || '';
  }

  function fileSubtitle(item) {
    const ext = (item.extension || item.ext || '').toString().toLowerCase();
    const size = formatFileSize(item.filesize);
    const resolution = resolveResolution(item);
    const base = ext || '-';
    const segments = [base];
    if (size !== '-') segments.push(size);
    if (resolution && resolution !== '-') segments.push(resolution);
    return segments.join(' · ');
  }

  function resolveRootFolders(items) {
    const roots = items.filter((item) => item.parent_id == null || item.parent_id === 0 || item.parentId === 0);
    if (roots.length === 1) {
      const rootId = Number(roots[0].id);
      if (Number.isFinite(rootId)) {
        return items.filter((item) => Number(item.parent_id ?? item.parentId) === rootId && Number(item.id) !== rootId);
      }
    }
    return roots.length ? roots : items;
  }

  return {
    FIGMA_IMAGE_EXTENSIONS,
    normalizeErrorMessage,
    normalizeDomain,
    isValidDomain,
    extractList,
    computeHasMore,
    fileTitle,
    fileSubtitle,
    isCollectionItem,
    getItemPreviewUrl,
    fileExtension,
    normalizeExtensionValue,
    extensionGroup,
    buildExtLabel,
    extractExtensionsArray,
    normalizeExtensions,
    metaValue,
    extractNamedValue,
    attributeValue,
    resolveAuthor,
    resolveResolution,
    resolvePixelSize,
    filesLabel,
    formatFileSize,
    isFolderItem,
    resolveRootFolders,
  };
});
