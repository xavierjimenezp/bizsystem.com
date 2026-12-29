(() => {
  const SITE_DEMO = {"demo_label": "System telemetry", "demo_preset_only": false, "demo_types": [{"id": "systems", "label": "Core Services"}, {"id": "health", "label": "Health Probes"}, {"id": "incidents", "label": "Incident Log"}], "demo_items": [{"name": "Identity Gateway · Core Mesh Node", "provider": "Tier-0 Control Plane · us-east-1", "detail": "Issues short-lived OAuth2/JWT tokens for ERP Ledger, Order Bus, and Billing Engine.", "price": "14 ms · 99.99%", "meta": "NODE SY-01 · Active", "badge": "Tier-0", "types": ["systems"]}, {"name": "Order Bus · Event Broker", "provider": "Streaming Backbone · Multi-AZ", "detail": "High-throughput partitioned order ingestion bus with idempotent consumer replay.", "price": "22 ms · 99.98%", "meta": "NODE SY-03 · Active", "badge": "Streaming", "types": ["systems"]}, {"name": "ERP Ledger · Financial Authority", "provider": "Core Accounting Cluster · Active/Standby", "detail": "Double-entry ledger service syncing cost centers, purchase orders, and billing journals.", "price": "39 ms · 99.97%", "meta": "NODE SY-02 · Active", "badge": "Primary", "types": ["systems"]}, {"name": "Inventory Sync · Synthetic Probe", "provider": "Health Monitor · 15s interval", "detail": "Multi-warehouse ATP allocation check passing across East, Central, and EU hubs.", "price": "44 ms p95", "meta": "PROBE HE-201 · Nominal", "badge": "Healthy", "types": ["health"]}, {"name": "Billing Engine · Settlement Probe", "provider": "Health Monitor · 30s interval", "detail": "Invoice generation and tax-calculation pipeline verified under nominal concurrency.", "price": "61 ms p95", "meta": "PROBE HE-202 · Nominal", "badge": "Healthy", "types": ["health"]}, {"name": "Webhook Dispatcher · Queue Depth", "provider": "Health Monitor · Edge Relay", "detail": "Outbound partner webhook delivery operating with zero dead-letter backlog.", "price": "19 ms p95", "meta": "PROBE HE-203 · Nominal", "badge": "Nominal", "types": ["health"]}, {"name": "Webhook Dispatcher · Exponential Retry", "provider": "Incident Timeline · Simulated", "detail": "Automated dead-letter replay recovered 142 partner callbacks after downstream 503.", "price": "Resolved · 4m", "meta": "INC-901 · Automated", "badge": "Resolved", "types": ["incidents"]}, {"name": "Inventory Sync · Replica Failover Drill", "provider": "Incident Timeline · Simulated", "detail": "Read replica promoted in 11 seconds with zero dropped order reservations.", "price": "Verified", "meta": "INC-902 · GameDay", "badge": "Passed", "types": ["incidents"]}, {"name": "ERP Ledger · Schema Migration Window", "provider": "Incident Timeline · Simulated", "detail": "Zero-downtime expand-and-contract ledger index rollout completed during low traffic.", "price": "Scheduled", "meta": "INC-903 · Maintenance", "badge": "Planned", "types": ["incidents"]}]};
  const origFetch = window.fetch ? window.fetch.bind(window) : null;
  if (!origFetch) return;

  function buildDemoPayload(urlString) {
    const parsed = new URL(urlString, window.location.origin);
    const validTypes = new Set(SITE_DEMO.demo_types.map((t) => t.id));
    const kind = (parsed.searchParams.get("type") || SITE_DEMO.demo_types[0].id).toLowerCase();
    if (!validTypes.has(kind)) {
      return { status: 400, body: { error: "Choose one of the available demo categories." } };
    }
    const rawQuery = SITE_DEMO.demo_preset_only
      ? ""
      : (parsed.searchParams.get("query") || "").trim().slice(0, 120);
    let items = SITE_DEMO.demo_items.filter((item) => item.types.includes(kind));
    if (rawQuery && !SITE_DEMO.demo_preset_only) {
      const needle = rawQuery.toLowerCase();
      items = [...items].sort((a, b) => {
        const aHit = Object.values(a).join(" ").toLowerCase().includes(needle) ? 0 : 1;
        const bHit = Object.values(b).join(" ").toLowerCase().includes(needle) ? 0 : 1;
        return aHit - bHit;
      });
      items = items.map((item) => ({ ...item, name: `${rawQuery} · ${item.name}` }));
    }
    return {
      status: 200,
      body: {
        demo: true,
        type: kind,
        query: rawQuery,
        label: SITE_DEMO.demo_label,
        results: items.slice(0, 3),
      },
    };
  }

  window.fetch = function staticDemoFetch(input, init) {
    const urlStr = typeof input === "string" ? input : (input && input.url) || "";
    if (/(^|\/)(api\/demo|api\/search)(\?|$)/.test(urlStr)) {
      const res = buildDemoPayload(urlStr);
      return Promise.resolve(
        new Response(JSON.stringify(res.body), {
          status: res.status,
          headers: { "Content-Type": "application/json" },
        })
      );
    }
    return origFetch(input, init);
  };
})();
