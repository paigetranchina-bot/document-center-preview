(function () {
  'use strict';

  var DEBOUNCE_MS = 250;

  function toInt(value, fallback) {
    var parsed = parseInt(value, 10);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function normalizeString(value, fallback) {
    if (value === null || value === undefined) return fallback;
    var str = String(value).trim();
    return str === '' ? fallback : str;
  }

  function parseJsonScript(id) {
    var node = document.getElementById(id);
    if (!node) {
      throw new Error('Missing JSON node: ' + id);
    }
    var raw = node.textContent || '';
    try {
      return JSON.parse(raw);
    } catch (err) {
      throw new Error('Failed to parse JSON from ' + id);
    }
  }

  function parseQuery(defaults) {
    var params = new URLSearchParams(window.location.search);
    return {
      category_type: toInt(params.get('category_type'), defaults.category_type),
      document_type: toInt(params.get('document_type'), defaults.document_type),
      language: normalizeString(params.get('language'), defaults.language),
      page_no: Math.max(1, toInt(params.get('page_no'), defaults.page_no)),
      page_size: defaults.page_size,
      q: normalizeString(params.get('q'), defaults.q)
    };
  }

  function setQuery(state, replace) {
    var params = new URLSearchParams();
    params.set('category_type', String(state.category_type));
    params.set('document_type', String(state.document_type));
    params.set('language', String(state.language));
    params.set('page_no', String(state.page_no));
    params.set('page_size', String(state.page_size));
    if (state.q) {
      params.set('q', state.q);
    }

    var newUrl = window.location.pathname + '?' + params.toString();
    var historyMethod = replace ? 'replaceState' : 'pushState';
    window.history[historyMethod]({ documentCenter: state }, '', newUrl);
  }

  function coerceState(state, defaults) {
    return {
      category_type: toInt(state.category_type, defaults.category_type),
      document_type: toInt(state.document_type, defaults.document_type),
      language: normalizeString(state.language, defaults.language),
      page_no: Math.max(1, toInt(state.page_no, defaults.page_no)),
      page_size: defaults.page_size,
      q: normalizeString(state.q, defaults.q)
    };
  }

  function dedupeDocuments(documents) {
    var seen = new Set();
    return documents.filter(function (doc) {
      var key = [
        normalizeString(doc.id, ''),
        normalizeString(doc.title, ''),
        normalizeString(doc.drive_url, '')
      ].join('|');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function sanitizeDocuments(documents) {
    if (!Array.isArray(documents)) return [];

    return dedupeDocuments(
      documents
        .map(function (doc) {
          if (!doc || typeof doc !== 'object') return null;
          return {
            id: normalizeString(doc.id, ''),
            title: normalizeString(doc.title, ''),
            category_type: toInt(doc.category_type, 0),
            document_type: toInt(doc.document_type, 0),
            language: normalizeString(doc.language, '').toLowerCase(),
            updated_at: normalizeString(doc.updated_at, ''),
            drive_url: normalizeString(doc.drive_url, ''),
            keywords: normalizeString(doc.keywords, '')
          };
        })
        .filter(function (doc) {
          return !!doc && !!doc.title && !!doc.drive_url;
        })
    );
  }

  function applyFilters(documents, state) {
    var term = state.q.toLowerCase();
    return documents.filter(function (doc) {
      if (doc.category_type !== state.category_type) return false;
      if (doc.document_type !== state.document_type) return false;
      if (doc.language !== state.language.toLowerCase()) return false;

      if (!term) return true;
      var titleMatch = doc.title.toLowerCase().indexOf(term) !== -1;
      var keywordMatch = doc.keywords.toLowerCase().indexOf(term) !== -1;
      return titleMatch || keywordMatch;
    });
  }

  function paginate(items, state) {
    var pageSize = state.page_size;
    var totalItems = items.length;
    var totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    var pageNo = Math.min(state.page_no, totalPages);
    var start = (pageNo - 1) * pageSize;
    var end = start + pageSize;

    return {
      items: items.slice(start, end),
      pageNo: pageNo,
      totalPages: totalPages,
      totalItems: totalItems
    };
  }

  function clearNode(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function createOption(value, label) {
    var option = document.createElement('option');
    option.value = String(value);
    option.textContent = label;
    return option;
  }

  function renderFilters(context) {
    var cfg = context.config;
    var state = context.state;
    var root = context.root;

    var category = root.querySelector('select[name="category_type"]');
    var docType = root.querySelector('select[name="document_type"]');
    var language = root.querySelector('select[name="language"]');
    var search = root.querySelector('input[name="q"]');

    clearNode(category);
    clearNode(docType);
    clearNode(language);

    cfg.options.category_type.forEach(function (opt) {
      category.appendChild(createOption(opt.value, opt.label));
    });

    cfg.options.document_type.forEach(function (opt) {
      docType.appendChild(createOption(opt.value, opt.label));
    });

    cfg.options.language.forEach(function (opt) {
      language.appendChild(createOption(opt.value, opt.label));
    });

    updateFilterControlValues(context);
  }

  function updateFilterControlValues(context) {
    var state = context.state;
    var root = context.root;
    var category = root.querySelector('select[name="category_type"]');
    var docType = root.querySelector('select[name="document_type"]');
    var language = root.querySelector('select[name="language"]');
    var search = root.querySelector('input[name="q"]');

    if (category) category.value = String(state.category_type);
    if (docType) docType.value = String(state.document_type);
    if (language) language.value = String(state.language);
    if (search) search.value = state.q;
  }

  function renderList(context, pageItems) {
    var list = context.list;
    clearNode(list);

    if (!pageItems.length) {
      var empty = document.createElement('p');
      empty.textContent = 'No documents found.';
      list.appendChild(empty);
      return;
    }

    pageItems.forEach(function (doc) {
      var row = document.createElement('article');
      row.className = 'document-center__row';

      var titleWrap = document.createElement('div');
      var title = document.createElement('h3');
      title.className = 'document-center__title';
      title.textContent = doc.title;
      titleWrap.appendChild(title);

      var meta = document.createElement('p');
      meta.className = 'document-center__meta';
      meta.textContent = doc.updated_at ? 'Updated: ' + doc.updated_at : 'Updated: -';

      var download = document.createElement('a');
      download.className = 'button document-center__download';
      download.href = doc.drive_url;
      download.target = '_blank';
      download.rel = 'noopener';
      download.textContent = 'Download';

      row.appendChild(titleWrap);
      row.appendChild(meta);
      row.appendChild(download);
      list.appendChild(row);
    });
  }

  function renderPagination(context, pageNo, totalPages) {
    var nav = context.pagination;
    clearNode(nav);

    function makeButton(label, targetPage, disabled, isCurrent) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.dataset.page = String(targetPage);
      if (disabled) {
        btn.disabled = true;
        btn.setAttribute('aria-disabled', 'true');
      }
      if (isCurrent) {
        btn.setAttribute('aria-current', 'page');
      }
      return btn;
    }

    nav.appendChild(makeButton('Prev', Math.max(1, pageNo - 1), pageNo <= 1, false));

    for (var i = 1; i <= totalPages; i += 1) {
      nav.appendChild(makeButton(String(i), i, false, i === pageNo));
    }

    nav.appendChild(makeButton('Next', Math.min(totalPages, pageNo + 1), pageNo >= totalPages, false));
  }

  function renderStatus(context, message, isError) {
    context.status.textContent = message;
    context.status.style.color = isError ? '#b00020' : '';
  }

  function bindListeners(context) {
    var root = context.root;
    var searchInput = root.querySelector('input[name="q"]');
    var debounceTimer = null;

    root.querySelector('select[name="category_type"]').addEventListener('change', function (event) {
      context.state.category_type = toInt(event.target.value, context.config.defaults.category_type);
      context.state.page_no = 1;
      updateAndRender(context, false);
    });

    root.querySelector('select[name="document_type"]').addEventListener('change', function (event) {
      context.state.document_type = toInt(event.target.value, context.config.defaults.document_type);
      context.state.page_no = 1;
      updateAndRender(context, false);
    });

    root.querySelector('select[name="language"]').addEventListener('change', function (event) {
      context.state.language = normalizeString(event.target.value, context.config.defaults.language);
      context.state.page_no = 1;
      updateAndRender(context, false);
    });

    if (searchInput) {
      searchInput.addEventListener('input', function (event) {
        window.clearTimeout(debounceTimer);
        debounceTimer = window.setTimeout(function () {
          context.state.q = normalizeString(event.target.value, '');
          context.state.page_no = 1;
          updateAndRender(context, false);
        }, DEBOUNCE_MS);
      });
    }

    context.pagination.addEventListener('click', function (event) {
      var target = event.target;
      if (!(target instanceof HTMLButtonElement)) return;
      var page = toInt(target.dataset.page, context.state.page_no);
      if (page === context.state.page_no) return;
      context.state.page_no = page;
      updateAndRender(context, false);
      target.focus();
    });

    window.addEventListener('popstate', function () {
      context.state = coerceState(parseQuery(context.config.defaults), context.config.defaults);
      updateFilterControlValues(context);
      updateAndRender(context, true);
    });
  }

  function updateAndRender(context, skipPushState) {
    var filtered = applyFilters(context.documents, context.state);
    var page = paginate(filtered, context.state);

    context.state.page_no = page.pageNo;

    if (!skipPushState) {
      setQuery(context.state, false);
    }

    context.list.setAttribute('aria-busy', 'true');
    renderList(context, page.items);
    renderPagination(context, page.pageNo, page.totalPages);
    renderStatus(context, page.totalItems + ' document(s)');
    context.list.setAttribute('aria-busy', 'false');
  }

  function ensureOptions(config, documents) {
    function optionFromDocs(field, cast) {
      var set = new Set();
      documents.forEach(function (doc) {
        set.add(cast(doc[field]));
      });
      return Array.from(set)
        .sort(function (a, b) {
          if (typeof a === 'number' && typeof b === 'number') return a - b;
          return String(a).localeCompare(String(b));
        })
        .map(function (value) {
          return { label: String(value), value: value };
        });
    }

    if (!Array.isArray(config.options.category_type) || !config.options.category_type.length) {
      config.options.category_type = optionFromDocs('category_type', function (v) { return toInt(v, 0); });
    }

    if (!Array.isArray(config.options.document_type) || !config.options.document_type.length) {
      config.options.document_type = optionFromDocs('document_type', function (v) { return toInt(v, 0); });
    }

    if (!Array.isArray(config.options.language) || !config.options.language.length) {
      config.options.language = optionFromDocs('language', function (v) { return normalizeString(v, ''); });
    }

    config.options.category_type = config.options.category_type.map(function (opt) {
      return { label: normalizeString(opt.label, String(opt.value)), value: toInt(opt.value, 0) };
    });

    config.options.document_type = config.options.document_type.map(function (opt) {
      return { label: normalizeString(opt.label, String(opt.value)), value: toInt(opt.value, 0) };
    });

    config.options.language = config.options.language.map(function (opt) {
      return { label: normalizeString(opt.label, String(opt.value)), value: normalizeString(opt.value, '') };
    });
  }

  function initSection(root) {
    var sectionId = root.closest('.document-center').dataset.sectionId;

    var data;
    var config;

    try {
      data = parseJsonScript('DocumentCenterData-' + sectionId);
      config = parseJsonScript('DocumentCenterConfig-' + sectionId);
    } catch (err) {
      var statusNode = root.querySelector('[id^="DocumentCenterStatus-"]');
      if (statusNode) {
        statusNode.textContent = 'Error loading documents.';
      }
      return;
    }

    var documents = sanitizeDocuments(data);

    config.options = config.options || {};
    config.defaults = config.defaults || {};
    config.defaults.page_size = 10;
    config.defaults.page_no = 1;
    config.defaults.category_type = toInt(config.defaults.category_type, 4);
    config.defaults.document_type = toInt(config.defaults.document_type, 20);
    config.defaults.language = normalizeString(config.defaults.language, 'en');
    config.defaults.q = '';

    ensureOptions(config, documents);

    var initialState = coerceState(parseQuery(config.defaults), config.defaults);

    var context = {
      config: config,
      documents: documents,
      state: initialState,
      root: root,
      status: root.querySelector('[id^="DocumentCenterStatus-"]'),
      list: root.querySelector('[id^="DocumentCenterList-"]'),
      pagination: root.querySelector('[id^="DocumentCenterPagination-"]')
    };

    renderFilters(context);
    setQuery(context.state, true);
    updateAndRender(context, true);
    bindListeners(context);
  }

  document.addEventListener('DOMContentLoaded', function () {
    var roots = document.querySelectorAll('[id^="DocumentCenterRoot-"]');
    roots.forEach(initSection);
  });
})();
