import { fetchDirectionAnalytics, buildEnvelope, getEntityNames } from './e2en.js';

const CACHE_STORAGE_KEY = 'e2e_analytics_cache_v3';
const PENDING_QUERY_KEY = 'e2e_pending_query_v1';
const HISTORY_STACK_KEY = 'e2e_history_stack_v1';
const MAX_CACHE_ENTRIES = 12;
const MAX_HISTORY_DEPTH = 6;
const MAX_REPLAY_ATTEMPTS = 5;
const DEFAULT_GLOBAL_ID = '1630';

// In-flight request lock (ignore extra clicks while loading)
let isRequestInFlight = false;
let contextTarget = null;

// Elements
const els = {
  token: document.getElementById('aiesec_token'),
  lcSelect: document.getElementById('lc_select'),
  productSelect: document.getElementById('product_select'),
  statusSelect: document.getElementById('status_select'),
  startDate: document.getElementById('start_date'),
  endDate: document.getElementById('end_date'),
  submitBtn: document.getElementById('submitBtn'),
  breadcrumbBar: document.getElementById('breadcrumbBar'),
  sankeyRoot: document.getElementById('sankeyRoot'),
  graphHint: document.getElementById('graphHint'),
  contextMenu: document.getElementById('contextMenu'),
  expandEntityBtn: document.getElementById('expandEntityBtn'),
  errorModal: document.getElementById('errorModal'),
  errorModalMsg: document.getElementById('errorModalMsg'),
  errorCloseBtn: document.getElementById('errorCloseBtn'),
  errorRefreshBtn: document.getElementById('errorRefreshBtn'),
};

// ---------------- Form Gating ----------------

function validateForm() {
  const ready =
    els.token.value.trim() !== '' &&
    els.lcSelect.value !== '' &&
    els.productSelect.value !== '' &&
    els.statusSelect.value !== '' &&
    els.startDate.value !== '' &&
    els.endDate.value !== '';
  els.submitBtn.disabled = !ready;
}

['input', 'change'].forEach((evt) => {
  [els.token, els.lcSelect, els.productSelect, els.statusSelect, els.startDate, els.endDate].forEach((el) =>
    el.addEventListener(evt, validateForm)
  );
});

// Populate LC lookup select when token is entered (with safe fallback)
async function hydrateEntityDropdown(token) {
  if (!token) return;
  try {
    const entities = await getEntityNames(token, DEFAULT_GLOBAL_ID);
    if (!entities.length) return;
    const current = els.lcSelect.value;
    els.lcSelect.innerHTML = '<option value="">Select entity...</option>';
    for (const ent of entities) {
      const opt = document.createElement('option');
      opt.value = ent.id;
      opt.textContent = ent.name;
      els.lcSelect.appendChild(opt);
    }
    if (current) els.lcSelect.value = current;
    validateForm();
  } catch {
    // Keep existing options intact if lookup fails
  }
}

els.token.addEventListener('blur', () => hydrateEntityDropdown(els.token.value.trim()));

// ---------------- LRU Cache in sessionStorage ----------------

function readCache() {
  try {
    return JSON.parse(sessionStorage.getItem(CACHE_STORAGE_KEY) || '{}');
  } catch {
    return {};
  }
}

function writeCache(cache) {
  const entries = Object.entries(cache);
  if (entries.length > MAX_CACHE_ENTRIES) {
    entries.sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
    const keep = entries.slice(entries.length - MAX_CACHE_ENTRIES);
    cache = Object.fromEntries(keep);
  }
  try {
    sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Quota exceeded: drop oldest half and retry once
    const sorted = Object.entries(cache).sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
    const trimmed = Object.fromEntries(sorted.slice(Math.ceil(sorted.length / 2)));
    sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  }
}

function makeDirectionKey(params, direction) {
  return `${direction}|${params.entityId}|${params.programme}|${params.status}|${params.startDate}|${params.endDate}`;
}

function getCached(key) {
  const cache = readCache();
  if (!cache[key]) return null;
  cache[key].lastAccessed = Date.now();
  writeCache(cache);
  return cache[key].data;
}

function setCached(key, data) {
  const cache = readCache();
  cache[key] = { data, lastAccessed: Date.now() };
  writeCache(cache);
}

function evictCached(key) {
  const cache = readCache();
  if (key in cache) {
    delete cache[key];
    writeCache(cache);
  }
}

// ---------------- Pending Query Replay (no token stored) ----------------

function savePendingQuery(params, attempts = 0) {
  sessionStorage.setItem(PENDING_QUERY_KEY, JSON.stringify({ params, attempts }));
}

function clearPendingQuery() {
  sessionStorage.removeItem(PENDING_QUERY_KEY);
}

function readPendingQuery() {
  try {
    return JSON.parse(sessionStorage.getItem(PENDING_QUERY_KEY) || 'null');
  } catch {
    return null;
  }
}

// ---------------- Bounded Breadcrumb History Stack ----------------

function readHistory() {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_STACK_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeHistory(stack) {
  const bounded = stack.slice(-MAX_HISTORY_DEPTH);
  sessionStorage.setItem(HISTORY_STACK_KEY, JSON.stringify(bounded));
  renderBreadcrumbs(bounded);
}

function pushHistory(entry) {
  const stack = readHistory();
  const last = stack[stack.length - 1];
  if (last && last.entityId === entry.entityId && last.filterSig === entry.filterSig) return;
  stack.push(entry);
  writeHistory(stack);
}

function renderBreadcrumbs(stack) {
  els.breadcrumbBar.innerHTML = '';
  if (!stack.length) return;
  stack.forEach((item, idx) => {
    const btn = document.createElement('button');
    btn.textContent = item.entityName;
    if (idx === stack.length - 1) btn.classList.add('active');
    btn.onclick = () => {
      if (isRequestInFlight) return;
      const sliced = stack.slice(0, idx + 1);
      writeHistory(sliced);
      runQuery({ ...item.params }, { isHistoryJump: true });
    };
    els.breadcrumbBar.appendChild(btn);
    if (idx < stack.length - 1) {
      const sep = document.createElement('span');
      sep.textContent = '›';
      els.breadcrumbBar.appendChild(sep);
    }
  });
}

// ---------------- Loading Lock & Error Modal ----------------

function setLoading(loading) {
  isRequestInFlight = loading;
  document.body.classList.toggle('is-loading', loading);
}

function showError(message, params) {
  els.sankeyRoot.innerHTML = '<div class="empty-state">Unable to render chart due to an incomplete response. Refresh or retry.</div>';
  els.errorModalMsg.textContent = message;
  els.errorModal.style.display = 'flex';
  const pending = readPendingQuery();
  const nextAttempts = (pending?.attempts || 0) + 1;
  if (nextAttempts <= MAX_REPLAY_ATTEMPTS) {
    savePendingQuery(params, nextAttempts);
  } else {
    clearPendingQuery();
  }
}

els.errorCloseBtn.onclick = () => (els.errorModal.style.display = 'none');
els.errorRefreshBtn.onclick = () => location.reload();

// ---------------- Query Runner ----------------

async function runQuery(params, { isHistoryJump = false } = {}) {
  if (isRequestInFlight) {
    console.warn('[app] Ignored query: another query is still in progress.');
    return;
  }
  const token = els.token.value.trim();
  if (!token) {
    console.error('[app] Query stopped: access token is missing.', {
      entityId: params.entityId,
      programme: params.programme,
    });
    showError('Please re-enter your access token to run or replay this query.', params);
    return;
  }

  console.info('[app] Query started.', {
    entityId: params.entityId,
    entityName: params.entityName,
    programme: params.programme,
    status: params.status,
    startDate: params.startDate,
    endDate: params.endDate,
    isHistoryJump,
  });
  setLoading(true);
  const outKey = makeDirectionKey(params, 'outgoing');
  const inKey = makeDirectionKey(params, 'incoming');

  let outgoing = getCached(outKey);
  let incoming = getCached(inKey);
  let failedDirection = null;
  console.info('[app] Direction cache status.', {
    outgoing: outgoing ? 'hit' : 'miss',
    incoming: incoming ? 'hit' : 'miss',
  });

  try {
    const outPromise = outgoing
      ? Promise.resolve(outgoing)
      : fetchDirectionAnalytics({
          token,
          homeEntityId: params.entityId,
          hostEntityId: DEFAULT_GLOBAL_ID,
          status: params.status,
          programme: params.programme,
          startDate: params.startDate,
          endDate: params.endDate,
          direction: 'outgoing',
        }).then((data) => {
          setCached(outKey, data);
          return data;
        }).catch((err) => {
          evictCached(outKey);
          failedDirection = failedDirection || 'outgoing';
          throw err;
        });

    const inPromise = incoming
      ? Promise.resolve(incoming)
      : fetchDirectionAnalytics({
          token,
          homeEntityId: DEFAULT_GLOBAL_ID,
          hostEntityId: params.entityId,
          status: params.status,
          programme: params.programme,
          startDate: params.startDate,
          endDate: params.endDate,
          direction: 'incoming',
        }).then((data) => {
          setCached(inKey, data);
          return data;
        }).catch((err) => {
          evictCached(inKey);
          failedDirection = failedDirection || 'incoming';
          throw err;
        });

    [outgoing, incoming] = await Promise.all([outPromise, inPromise]);
    console.info('[app] Both analytics directions completed.', {
      outgoingCount: outgoing.length,
      incomingCount: incoming.length,
    });

    const payload = buildEnvelope({
      programme: params.programme,
      startDate: params.startDate,
      endDate: params.endDate,
      status: params.status,
      rootEntity: params.entityName,
      outgoing,
      incoming,
    });

    clearPendingQuery();
    if (!isHistoryJump) {
      pushHistory({
        entityId: params.entityId,
        entityName: params.entityName,
        filterSig: `${params.programme}|${params.status}|${params.startDate}|${params.endDate}`,
        params,
      });
    }
    renderSankey(payload, params);
  } catch (err) {
    console.error('[app] Query failed.', {
      failedDirection,
      message: err.message,
      error: err,
    });
    // Fail-closed: suppress chart on incomplete data, keep the successful direction cached
    showError(err.message || `Failed loading ${failedDirection || 'analytics'} data.`, params);
  } finally {
    setLoading(false);
    console.info('[app] Query finished; loading state cleared.');
  }
}

// ---------------- D3 Sankey Adapter (Namespaced Keys) ----------------

function renderSankey(payload, params) {
  els.sankeyRoot.innerHTML = '';
  els.sankeyRoot.className = '';
  els.graphHint.textContent = `${payload.root_entity} ${payload.status} (${payload.start_date} to ${payload.end_date}) · Right-click a partner node to expand`;

  const width = Math.max(760, els.sankeyRoot.clientWidth || 960);
  const height = 460;

  const nodes = [];
  const links = [];
  const nodeIndex = new Map();

  const addNode = (nsKey, label, rawId, role) => {
    if (!nodeIndex.has(nsKey)) {
      nodeIndex.set(nsKey, nodes.length);
      nodes.push({ id: nsKey, label, rawId, role });
    }
    return nodeIndex.get(nsKey);
  };

  const hubIdx = addNode(`hub:${params.entityId}`, payload.root_entity, params.entityId, 'hub');

  payload.incoming.forEach((row) => {
    if (row.applicant <= 0) return;
    const srcIdx = addNode(`in:${row.home_id}`, row.home_name, row.home_id, 'incoming');
    links.push({ source: srcIdx, target: hubIdx, value: row.applicant, role: 'incoming' });
  });

  payload.outgoing.forEach((row) => {
    if (row.applicant <= 0) return;
    const tgtIdx = addNode(`out:${row.host_id}`, row.host_name, row.host_id, 'outgoing');
    links.push({ source: hubIdx, target: tgtIdx, value: row.applicant, role: 'outgoing' });
  });

  console.info('[app] Sankey data prepared.', {
    nodeCount: nodes.length,
    linkCount: links.length,
  });
  if (!links.length) {
    console.warn('[app] No chart links to render for these filters.');
    els.sankeyRoot.className = 'empty-state';
    els.sankeyRoot.textContent = 'No exchange flows returned for this filter set.';
    return;
  }

  const sankey = d3.sankey()
    .nodeWidth(16)
    .nodePadding(14)
    .extent([[140, 20], [width - 140, height - 20]]);

  const graph = sankey({
    nodes: nodes.map((d) => ({ ...d })),
    links: links.map((d) => ({ ...d })),
  });

  const svg = d3.select(els.sankeyRoot)
    .append('svg')
    .attr('viewBox', `0 0 ${width} ${height}`)
    .style('width', '100%')
    .style('height', `${height}px`);

  // Links
  svg.append('g')
    .selectAll('path')
    .data(graph.links)
    .join('path')
    .attr('d', d3.sankeyLinkHorizontal())
    .attr('fill', 'none')
    .attr('stroke', (d) => (d.role === 'incoming' ? '#F89254' : '#38bdf8'))
    .attr('stroke-opacity', 0.45)
    .attr('stroke-width', (d) => Math.max(2, d.width));

  // Nodes
  const node = svg.append('g')
    .selectAll('g')
    .data(graph.nodes)
    .join('g')
    .on('contextmenu', (event, d) => {
      if (d.role === 'hub' || isRequestInFlight) return;
      event.preventDefault();
      contextTarget = { entityId: d.rawId, entityName: d.label };
      els.contextMenu.style.left = `${event.clientX}px`;
      els.contextMenu.style.top = `${event.clientY}px`;
      els.contextMenu.style.display = 'block';
    });

  node.append('rect')
    .attr('x', (d) => d.x0)
    .attr('y', (d) => d.y0)
    .attr('height', (d) => Math.max(6, d.y1 - d.y0))
    .attr('width', (d) => d.x1 - d.x0)
    .attr('rx', 3)
    .attr('fill', (d) =>
      d.role === 'incoming' ? '#F89254' : d.role === 'outgoing' ? '#38bdf8' : '#1e293b'
    )
    .attr('stroke', '#0f172a');

  node.append('text')
    .attr('x', (d) => (d.role === 'incoming' ? d.x0 - 8 : d.role === 'outgoing' ? d.x1 + 8 : (d.x0 + d.x1) / 2))
    .attr('y', (d) => (d.role === 'hub' ? d.y1 + 16 : (d.y0 + d.y1) / 2))
    .attr('dy', '0.35em')
    .attr('text-anchor', (d) => (d.role === 'incoming' ? 'end' : d.role === 'outgoing' ? 'start' : 'middle'))
    .attr('fill', '#e6edf3')
    .attr('font-size', 12)
    .text((d) => `${d.label} (${d.value})`);
}

// ---------------- Event Handlers ----------------

els.submitBtn.onclick = () => {
  const selectedOpt = els.lcSelect.options[els.lcSelect.selectedIndex];
  const params = {
    entityId: els.lcSelect.value,
    entityName: selectedOpt?.textContent || `Entity ${els.lcSelect.value}`,
    programme: els.productSelect.value,
    status: els.statusSelect.value,
    startDate: els.startDate.value,
    endDate: els.endDate.value,
  };
  console.info('[app] Submit clicked.', {
    entityId: params.entityId,
    programme: params.programme,
    status: params.status,
    startDate: params.startDate,
    endDate: params.endDate,
  });
  savePendingQuery(params, 0);
  runQuery(params);
};

els.expandEntityBtn.onclick = () => {
  els.contextMenu.style.display = 'none';
  if (!contextTarget) return;
  const params = {
    entityId: contextTarget.entityId,
    entityName: contextTarget.entityName,
    programme: els.productSelect.value,
    status: els.statusSelect.value,
    startDate: els.startDate.value,
    endDate: els.endDate.value,
  };
  savePendingQuery(params, 0);
  runQuery(params);
};

document.addEventListener('click', () => {
  els.contextMenu.style.display = 'none';
});

// Restore form filters and history breadcrumbs on load
(function init() {
  renderBreadcrumbs(readHistory());
  const pending = readPendingQuery();
  if (pending?.params) {
    const p = pending.params;
    els.productSelect.value = p.programme || '';
    els.statusSelect.value = p.status || '';
    els.startDate.value = p.startDate || '';
    els.endDate.value = p.endDate || '';
    if (p.entityId && !els.lcSelect.querySelector(`option[value="${p.entityId}"]`)) {
      const opt = document.createElement('option');
      opt.value = p.entityId;
      opt.textContent = p.entityName || p.entityId;
      els.lcSelect.appendChild(opt);
    }
    els.lcSelect.value = p.entityId || '';
    validateForm();
  }
})();