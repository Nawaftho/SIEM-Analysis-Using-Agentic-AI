// js/alerts.js
document.addEventListener("supabase:ready", () => {
  const sb = window._sb;
  let allAlerts  = [];
  let expandedId = null;
  let perPage    = 25;

  async function load() {
    const { data, error } = await sb
      .from("alerts")
      .select("alert_id, timestamp, agent_name, agent_ip, rule_id, rule_level, rule_description, priority_level, is_true_positive, confidence, probability, event_context, raw_alert")
      .order("timestamp", { ascending: false })
      .limit(500);

    if (error) { console.error(error); return; }
    allAlerts = data || [];
    applyFilters();
  }

  function applyFilters() {
    const priority   = document.getElementById("filter-priority")?.value   || "";
    const result     = document.getElementById("filter-result")?.value     || "";
    const confidence = document.getElementById("filter-confidence")?.value || "";
    const q          = (document.getElementById("alert-search")?.value || "").toLowerCase();

    let list = allAlerts;
    if (priority)      list = list.filter(a => a.priority_level === priority);
    if (result !== "") list = list.filter(a => String(a.is_true_positive) === result);
    if (confidence)    list = list.filter(a => a.confidence === confidence);
    if (q) list = list.filter(a =>
      (a.alert_id         || "").toLowerCase().includes(q) ||
      (a.rule_description || "").toLowerCase().includes(q) ||
      (a.agent_name       || "").toLowerCase().includes(q) ||
      (a.agent_ip         || "").toLowerCase().includes(q)
    );
    // Apply per-page limit
    render(list.slice(0, perPage));
  }

  function render(list) {
    const tbody = document.getElementById("alerts-tbody");
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="13" class="table-empty">No alerts match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(a => {
      const expanded = expandedId === a.alert_id;
      return `
        <tr class="${expanded ? "row-expanded" : ""}">
          <td><span class="cell-id" title="${a.alert_id}">${shortId(a.alert_id)}</span></td>
          <td><span class="cell-ts">${formatTs(a.timestamp)}</span></td>
          <td><span class="cell-agent">${a.agent_name || "—"}</span></td>
          <td><span class="cell-ip">${a.agent_ip || "—"}</span></td>
          <td><span class="cell-rule-id">${a.rule_id || "—"}</span></td>
          <td><span class="cell-level">${a.rule_level ?? "—"}</span></td>
          <td><span class="cell-desc" title="${a.rule_description || ""}">${a.rule_description || "—"}</span></td>
          <td>${priorityBadge(a.priority_level)}</td>
          <td>${resultBadge(a.is_true_positive)}</td>
          <td>${mlScoreColor(a.probability)}</td>
          <td>${confBadge(a.confidence)}</td>
          <td><span class="cell-event" title="${a.event_context || ""}">${a.event_context || "—"}</span></td>
          <td>
            <button class="btn-expand" onclick="toggleExpand('${a.alert_id}')">
              ${expanded ? "▲ Collapse" : "▼ Raw JSON"}
            </button>
          </td>
        </tr>
        ${expanded ? `
        <tr>
          <td colspan="13" style="padding:0">
            <div class="json-expand">${JSON.stringify(a.raw_alert, null, 2)}</div>
          </td>
        </tr>` : ""}
      `;
    }).join("");
  }

  window.toggleExpand = id => {
    expandedId = expandedId === id ? null : id;
    applyFilters();
  };

  ["filter-priority", "filter-result", "filter-confidence"].forEach(id => {
    document.getElementById(id)?.addEventListener("change", applyFilters);
  });
  document.getElementById("alert-search")?.addEventListener("input", applyFilters);

  // Per-page buttons
  document.querySelectorAll(".per-page-btn").forEach(btn => {
    btn.addEventListener("click", function() {
      perPage = parseInt(this.dataset.count);
      document.querySelectorAll(".per-page-btn").forEach(b => b.classList.remove("active"));
      this.classList.add("active");
      applyFilters();
    });
  });

  // Realtime
  sb.channel("alerts-rt")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts" }, p => {
      allAlerts.unshift(p.new);
      applyFilters();
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "alerts" }, p => {
      const i = allAlerts.findIndex(a => a.alert_id === p.new.alert_id);
      if (i !== -1) allAlerts[i] = { ...allAlerts[i], ...p.new };
      applyFilters();
    })
    .subscribe();

  load();
});