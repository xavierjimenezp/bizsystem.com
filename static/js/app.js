(() => {
  const toastEl = document.getElementById('toast');
  let toastTimer = null;

  function showToast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('visible'), 3200);
  }

  // Mobile nav
  const menuToggle = document.querySelector('.bs-menu-toggle');
  const nav = document.getElementById('bs-nav');
  if (menuToggle && nav) {
    menuToggle.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menuToggle.setAttribute('aria-expanded', String(open));
    });
  }

  // Interactive System Dependency & Incident Failover Simulator
  const simRoot = document.getElementById('topology-simulator');
  if (simRoot) {
    const SERVICES = [
      {
        id: 'identity',
        code: 'SYS-01',
        name: 'Identity Gateway',
        tier: 'TIER 0 · CONTROL PLANE',
        role: 'OAuth2 token minting & service-mesh mTLS',
        baseLatency: 14,
        sla: '99.99%',
        baseError: '0.01%',
        upstream: [],
        downstream: ['erp', 'orderbus', 'billing'],
        runbookCode: 'RB-AUTH-01',
        runbook: [
          'Activate cached JWKS token verification across regional gateways.',
          'Shift OAuth token issuance to warm standby cluster in us-west-2.',
          'Throttle non-critical refresh scopes until primary signer recovers.',
        ],
      },
      {
        id: 'erp',
        code: 'SYS-02',
        name: 'ERP Ledger',
        tier: 'TIER 1 · CORE TRANSACTIONAL',
        role: 'General ledger, GL postings & cost-center sync',
        baseLatency: 39,
        sla: '99.97%',
        baseError: '0.02%',
        upstream: ['identity'],
        downstream: ['billing', 'inventory'],
        runbookCode: 'RB-ERP-04',
        runbook: [
          'Enable asynchronous write-behind journal spooling for incoming POs.',
          'Promote synchronous read-replica to serve inventory balance queries.',
          'Replay buffered ledger entries in strict sequence once lock clears.',
        ],
      },
      {
        id: 'orderbus',
        code: 'SYS-03',
        name: 'Order Bus',
        tier: 'TIER 1 · CORE TRANSACTIONAL',
        role: 'Partitioned order ingestion & event broker',
        baseLatency: 22,
        sla: '99.98%',
        baseError: '0.01%',
        upstream: ['identity'],
        downstream: ['inventory', 'billing', 'webhook'],
        runbookCode: 'RB-BUS-07',
        runbook: [
          'Switch order intake to durable edge queue with idempotency keys.',
          'Rebalance Kafka consumer groups onto standby broker partition.',
          'Drain backlog with rate-limited concurrency to protect downstream DBs.',
        ],
      },
      {
        id: 'inventory',
        code: 'SYS-04',
        name: 'Inventory Sync',
        tier: 'TIER 2 · DOWNSTREAM EDGE',
        role: 'Multi-warehouse ATP allocation & stock locks',
        baseLatency: 44,
        sla: '99.95%',
        baseError: '0.03%',
        upstream: ['erp', 'orderbus'],
        downstream: ['webhook'],
        runbookCode: 'RB-INV-11',
        runbook: [
          'Serve soft-reservation safety stock buffers from regional Redis cache.',
          'Pause non-urgent bulk catalog sync jobs during warehouse peak.',
          'Reconcile physical SKU deltas via automated audit sweep post-recovery.',
        ],
      },
      {
        id: 'billing',
        code: 'SYS-05',
        name: 'Billing Engine',
        tier: 'TIER 2 · DOWNSTREAM EDGE',
        role: 'Automated invoicing, tax & settlement engine',
        baseLatency: 61,
        sla: '99.96%',
        baseError: '0.02%',
        upstream: ['identity', 'erp', 'orderbus'],
        downstream: ['webhook'],
        runbookCode: 'RB-BIL-09',
        runbook: [
          'Queue invoice PDF rendering and tax calls into retryable dead-letter pool.',
          'Keep checkout authorization online via provisional billing tokens.',
          'Batch-emit settlement webhooks after ledger parity check succeeds.',
        ],
      },
      {
        id: 'webhook',
        code: 'SYS-06',
        name: 'Webhook Dispatcher',
        tier: 'TIER 2 · DOWNSTREAM EDGE',
        role: 'Outbound partner callbacks & signed event delivery',
        baseLatency: 19,
        sla: '99.94%',
        baseError: '0.04%',
        upstream: ['orderbus', 'inventory', 'billing'],
        downstream: [],
        runbookCode: 'RB-WHK-15',
        runbook: [
          'Engage exponential backoff with jitter on failing partner endpoints.',
          'Isolate slow tenant queues to prevent head-of-line blocking.',
          'Expose replay cursor in partner portal for self-service catch-up.',
        ],
      },
    ];

    const serviceMap = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
    let selectedId = 'identity';
    const faultedIds = new Set();

    const gridEl = document.getElementById('topology-grid');
    const summaryEl = document.getElementById('cascade-summary');
    const restoreBtn = document.getElementById('restore-mesh-btn');
    const toggleFaultBtn = document.getElementById('toggle-fault-btn');

    const inspTier = document.getElementById('insp-tier');
    const inspName = document.getElementById('insp-name');
    const inspStatus = document.getElementById('insp-status');
    const inspDesc = document.getElementById('insp-desc');
    const inspLatency = document.getElementById('insp-latency');
    const inspSla = document.getElementById('insp-sla');
    const inspErrors = document.getElementById('insp-errors');
    const inspUpstream = document.getElementById('insp-upstream');
    const inspDownstream = document.getElementById('insp-downstream');
    const runbookBox = document.getElementById('runbook-box');
    const runbookTitle = document.getElementById('runbook-title');
    const runbookCode = document.getElementById('runbook-code');
    const runbookSteps = document.getElementById('runbook-steps');

    const headerBeacon = document.getElementById('header-status-beacon');
    const headerStatusText = document.getElementById('header-status-text');
    const bentoUptime = document.getElementById('bento-uptime');
    const bentoNodes = document.getElementById('bento-nodes');
    const bentoNodesSub = document.getElementById('bento-nodes-sub');
    const bentoLatency = document.getElementById('bento-latency');
    const bentoMode = document.getElementById('bento-mode');

    function getTransitiveDownstream(startId) {
      const visited = new Set();
      const queue = [...(serviceMap[startId]?.downstream || [])];
      while (queue.length) {
        const next = queue.shift();
        if (!visited.has(next)) {
          visited.add(next);
          (serviceMap[next]?.downstream || []).forEach((child) => queue.push(child));
        }
      }
      return visited;
    }

    function computeStates() {
      const states = {};
      SERVICES.forEach((s) => {
        states[s.id] = 'healthy';
      });
      faultedIds.forEach((id) => {
        states[id] = 'fault';
        getTransitiveDownstream(id).forEach((downId) => {
          if (states[downId] !== 'fault') {
            states[downId] = 'degraded';
          }
        });
      });
      return states;
    }

    function renderTopology() {
      const states = computeStates();
      const faultCount = Object.values(states).filter((v) => v === 'fault').length;
      const degradedCount = Object.values(states).filter((v) => v === 'degraded').length;
      const healthyCount = SERVICES.length - faultCount - degradedCount;

      // Update toolbar & hero bento telemetry
      if (summaryEl) {
        summaryEl.textContent =
          faultCount === 0
            ? `Mesh Status: ${healthyCount} Healthy · 0 Degraded`
            : `Cascade Active: ${faultCount} Fault · ${degradedCount} Downstream Degraded · ${healthyCount} Healthy`;
      }

      if (headerBeacon && headerStatusText) {
        headerBeacon.classList.toggle('is-degraded', faultCount > 0);
        headerStatusText.textContent =
          faultCount > 0 ? `CASCADE SIMULATED (${faultCount + degradedCount} IMPACTED)` : 'ALL 6 NODES NOMINAL';
      }

      if (bentoNodes && bentoNodesSub) {
        bentoNodes.textContent = `0${healthyCount} / 06`;
        bentoNodes.className = faultCount > 0 ? 'bs-val-amber' : '';
        bentoNodesSub.textContent =
          faultCount > 0 ? `${degradedCount} downstream service(s) impacted` : 'Zero active cascades';
      }

      if (bentoUptime) {
        const simUptime = (99.98 - faultCount * 0.42 - degradedCount * 0.11).toFixed(2);
        bentoUptime.textContent = `${simUptime}%`;
        bentoUptime.className = faultCount > 0 ? 'bs-val-rose' : 'bs-val-mint';
      }

      if (bentoLatency) {
        const simLat = 28 + faultCount * 145 + degradedCount * 62;
        bentoLatency.textContent = `${simLat} ms`;
        bentoLatency.className = faultCount > 0 ? 'bs-val-amber' : '';
      }

      if (bentoMode) {
        bentoMode.textContent = faultCount > 0 ? 'RUNBOOK ENGAGED' : 'AUTO-REROUTE';
        bentoMode.className = faultCount > 0 ? 'bs-val-amber' : 'bs-val-mint';
      }

      // Render 6 service cards
      gridEl.innerHTML = '';
      SERVICES.forEach((svc) => {
        const st = states[svc.id];
        const latency =
          st === 'fault' ? svc.baseLatency * 9 + 120 : st === 'degraded' ? svc.baseLatency * 3 + 45 : svc.baseLatency;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `bs-node-card${svc.id === selectedId ? ' is-selected' : ''}${
          st === 'fault' ? ' is-fault' : st === 'degraded' ? ' is-degraded' : ''
        }`;
        btn.setAttribute('aria-pressed', String(svc.id === selectedId));

        const top = document.createElement('div');
        top.className = 'bs-node-top';
        const code = document.createElement('span');
        code.className = 'bs-node-code';
        code.textContent = svc.code;
        const pill = document.createElement('span');
        pill.className = `bs-node-pill bs-node-pill--${st}`;
        pill.textContent = st === 'fault' ? 'Fault' : st === 'degraded' ? 'Degraded' : 'Healthy';
        top.append(code, pill);

        const h4 = document.createElement('h4');
        h4.textContent = svc.name;

        const role = document.createElement('p');
        role.className = 'bs-node-role';
        role.textContent = svc.role;

        const stats = document.createElement('div');
        stats.className = 'bs-node-stats';
        const latSpan = document.createElement('span');
        latSpan.textContent = `${latency} ms`;
        const slaSpan = document.createElement('span');
        slaSpan.textContent = svc.sla;
        stats.append(latSpan, slaSpan);

        btn.append(top, h4, role, stats);
        btn.addEventListener('click', () => {
          selectedId = svc.id;
          renderTopology();
        });
        gridEl.appendChild(btn);
      });

      // Render Inspector for selected service
      const active = serviceMap[selectedId];
      const activeState = states[selectedId];
      const activeLatency =
        activeState === 'fault'
          ? active.baseLatency * 9 + 120
          : activeState === 'degraded'
          ? active.baseLatency * 3 + 45
          : active.baseLatency;

      inspTier.textContent = active.tier;
      inspName.textContent = active.name;
      inspDesc.textContent = active.role;
      inspLatency.textContent = `${activeLatency} ms`;
      inspSla.textContent = active.sla;
      inspErrors.textContent = activeState === 'fault' ? '18.4%' : activeState === 'degraded' ? '3.7%' : active.baseError;

      inspStatus.className = `bs-state-badge bs-state-badge--${activeState}`;
      inspStatus.textContent =
        activeState === 'fault' ? 'FAULT INJECTED' : activeState === 'degraded' ? 'DOWNSTREAM DEGRADED' : 'HEALTHY';

      // Upstream / Downstream chips
      inspUpstream.innerHTML = '';
      if (!active.upstream.length) {
        const chip = document.createElement('span');
        chip.className = 'bs-dep-chip';
        chip.textContent = 'None (Root Authority)';
        inspUpstream.appendChild(chip);
      } else {
        active.upstream.forEach((id) => {
          const chip = document.createElement('span');
          chip.className = 'bs-dep-chip';
          chip.textContent = serviceMap[id].name;
          inspUpstream.appendChild(chip);
        });
      }

      const blastRadius = Array.from(getTransitiveDownstream(active.id));
      inspDownstream.innerHTML = '';
      if (!blastRadius.length) {
        const chip = document.createElement('span');
        chip.className = 'bs-dep-chip';
        chip.textContent = 'Terminal Edge Leaf (0 downstream)';
        inspDownstream.appendChild(chip);
      } else {
        blastRadius.forEach((id) => {
          const chip = document.createElement('span');
          chip.className = 'bs-dep-chip';
          chip.textContent = serviceMap[id].name;
          inspDownstream.appendChild(chip);
        });
      }

      // Fault button label
      const isFaulted = faultedIds.has(active.id);
      toggleFaultBtn.textContent = isFaulted ? `Clear Fault on ${active.name}` : `Simulate Degradation on ${active.name}`;

      // Runbook display
      const anyIncident = activeState !== 'healthy';
      runbookBox.classList.toggle('is-active', anyIncident);
      runbookTitle.textContent = anyIncident
        ? `AUTOMATED REMEDIATION RUNBOOK · ${active.name.toUpperCase()}`
        : `STANDBY RESILIENCE PLAYBOOK · ${active.name.toUpperCase()}`;
      runbookCode.textContent = active.runbookCode;

      runbookSteps.innerHTML = '';
      active.runbook.forEach((step) => {
        const li = document.createElement('li');
        li.textContent = step;
        runbookSteps.appendChild(li);
      });
    }

    toggleFaultBtn.addEventListener('click', () => {
      const active = serviceMap[selectedId];
      if (faultedIds.has(selectedId)) {
        faultedIds.delete(selectedId);
        showToast(`Cleared simulated degradation on ${active.name}`);
      } else {
        faultedIds.add(selectedId);
        const affected = getTransitiveDownstream(selectedId).size;
        showToast(`Injected fault on ${active.name} (${affected} downstream service${affected === 1 ? '' : 's'} impacted)`);
      }
      renderTopology();
    });

    restoreBtn.addEventListener('click', () => {
      faultedIds.clear();
      renderTopology();
      showToast('All 6 core business services restored to healthy state');
    });

    renderTopology();
  }

  // Simulated Telemetry Index (/api/demo)
  const form = document.getElementById('demo-search');
  const typeInput = document.getElementById('search-type');
  const queryInput = document.getElementById('search-query');
  const resultsEl = document.getElementById('search-results');
  const tabs = Array.from(document.querySelectorAll('.bs-tab'));

  function renderResults(payload) {
    if (!resultsEl) return;
    resultsEl.hidden = false;
    resultsEl.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'bs-results-head';
    const left = document.createElement('div');
    const kicker = document.createElement('span');
    kicker.className = 'bs-results-kicker';
    kicker.textContent = 'SIMULATED SEARCH';
    const h4 = document.createElement('h4');
    h4.textContent = `${payload.label} · ${payload.type}${payload.query ? ` — “${payload.query}”` : ''}`;
    left.append(kicker, h4);

    const count = document.createElement('span');
    count.className = 'bs-results-count';
    count.textContent = `${payload.results.length} signals`;
    head.append(left, count);

    const grid = document.createElement('div');
    grid.className = 'bs-results-grid';

    payload.results.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'bs-result-card';

      const top = document.createElement('div');
      top.className = 'bs-result-top';
      const badge = document.createElement('span');
      badge.className = 'bs-result-badge';
      badge.textContent = item.badge;
      const price = document.createElement('strong');
      price.textContent = item.price;
      top.append(badge, price);

      const h5 = document.createElement('h5');
      h5.textContent = item.name;
      const prov = document.createElement('p');
      prov.className = 'bs-result-provider';
      prov.textContent = item.provider;
      const det = document.createElement('p');
      det.className = 'bs-result-detail';
      det.textContent = item.detail;

      const foot = document.createElement('div');
      foot.className = 'bs-result-foot';
      const meta = document.createElement('span');
      meta.textContent = item.meta;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bs-select-btn';
      btn.textContent = 'Trace ↗';
      btn.addEventListener('click', () => showToast(`Loaded simulated trace: ${item.name}`));
      foot.append(meta, btn);

      card.append(top, h5, prov, det, foot);
      grid.appendChild(card);
    });

    resultsEl.append(head, grid);
  }

  async function runQuery() {
    if (!form || !typeInput) return;
    const params = new URLSearchParams({
      type: typeInput.value,
      query: queryInput ? queryInput.value.trim() : '',
    });
    try {
      const res = await fetch(`${form.dataset.apiUrl}?${params.toString()}`);
      if (!res.ok) return;
      renderResults(await res.json());
    } catch (_err) {
      showToast('Unable to refresh simulated telemetry index.');
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (typeInput) typeInput.value = tab.dataset.searchType;
      tabs.forEach((other) => {
        const active = other === tab;
        other.classList.toggle('active', active);
        other.setAttribute('aria-pressed', String(active));
      });
      runQuery();
    });
  });

  if (form) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      runQuery();
    });
  }

  document.querySelectorAll('.bs-select-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      showToast(`Loaded simulated trace: ${btn.dataset.resultName || 'Node'}`);
    });
  });
})();
