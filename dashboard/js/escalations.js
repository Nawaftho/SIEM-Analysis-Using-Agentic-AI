// js/escalations.js
document.addEventListener("supabase:ready", async () => {
  const sb = window._sb;
  let all = [];
  let expandedId = null;
  let perPage    = 25;
  let activeCases = {}; // alert_id -> case info
  const myId   = (await sb.auth.getUser()).data.user.id;
  const myName = localStorage.getItem("wd_user_name") || "Analyst";
  const orgId  = localStorage.getItem("wd_org_id");

  // Load active cases to know which alerts are already taken
  async function loadActiveCases() {
    if (!orgId) return;
    const { data } = await sb
      .from("cases")
      .select("alert_id, analyst_id, analyst_name, status, id")
      .eq("organization_id", orgId)
      .in("status", ["investigating", "referred"]);
    activeCases = {};
    (data || []).forEach(function(c) { activeCases[c.alert_id] = c; });
  }

  async function load() {
    await loadActiveCases();
    const { data, error } = await sb
      .from("alerts")
      .select("alert_id, timestamp, agent_name, agent_ip, rule_id, rule_level, rule_description, priority_level, probability, confidence, raw_alert")
      .eq("is_true_positive", true)
      .order("timestamp", { ascending: false })
      .limit(300);

    if (error) { console.error(error); return; }
    all = data || [];
    applyFilters();
  }

  function applyFilters() {
    const priority = document.getElementById("filter-priority")?.value || "";
    const q        = (document.getElementById("esc-search")?.value || "").toLowerCase();
    let list = all;
    if (priority) list = list.filter(a => a.priority_level === priority);
    if (q) list = list.filter(a =>
      (a.alert_id         || "").toLowerCase().includes(q) ||
      (a.rule_description || "").toLowerCase().includes(q) ||
      (a.agent_name       || "").toLowerCase().includes(q)
    );
    render(list.slice(0, perPage));
  }

  function getMitre(raw) {
    const tactics = raw?.rule?.mitre?.tactic || [];
    if (!tactics.length) return "—";
    return `<span class="badge badge-medium">${tactics[0]}</span>`;
  }

  function render(list) {
    const tbody = document.getElementById("esc-tbody");
    if (!list.length) {
      tbody.innerHTML = `<tr><td colspan="12" class="table-empty">No escalations found.</td></tr>`;
      return;
    }

    tbody.innerHTML = list.map(a => {
      const expanded   = expandedId === a.alert_id;
      const caseInfo   = activeCases[a.alert_id];
      const isTaken    = !!caseInfo;
      const isMyCase   = caseInfo && caseInfo.analyst_id === myId;

      // Stripe color
      let stripeColor = "";
      if (caseInfo) {
        if (caseInfo.status === "investigating") stripeColor = "#16a34a";
        if (caseInfo.status === "referred")      stripeColor = "#1a6fd4";
        if (caseInfo.status === "closed")        stripeColor = "#dc2626";
      }

      // Investigate button
      let investigateBtn = "";
      if (!isTaken) {
        investigateBtn = `<button class="btn-investigate" onclick="takeCharge('${a.alert_id}')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
          Investigate
        </button>`;
      } else {
        investigateBtn = `<span class="analyst-tag">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
          ${caseInfo.analyst_name}
        </span>`;
      }

      return `
        <tr class="${expanded ? "row-expanded" : ""}" style="${stripeColor ? `border-left: 4px solid ${stripeColor}` : ""}">
          <td><span class="cell-id" title="${a.alert_id}">${shortId(a.alert_id)}</span></td>
          <td><span class="cell-ts">${formatTs(a.timestamp)}</span></td>
          <td><span class="cell-agent">${a.agent_name || "—"}</span></td>
          <td><span class="cell-ip">${a.agent_ip || "—"}</span></td>
          <td><span class="cell-rule-id">${a.rule_id || "—"}</span></td>
          <td><span class="cell-level">${a.rule_level ?? "—"}</span></td>
          <td><span class="cell-desc" title="${a.rule_description || ""}">${a.rule_description || "—"}</span></td>
          <td>${priorityBadge(a.priority_level)}</td>
          <td>${mlScoreColor(a.probability)}</td>
          <td>${confBadge(a.confidence)}</td>
          <td>${getMitre(a.raw_alert)}</td>
          <td>
            <div style="display:flex;gap:6px;align-items:center">
              <button class="btn-expand" onclick="toggleExpand('${a.alert_id}')">
                ${expanded ? "▲ Collapse" : "▼ Raw JSON"}
              </button>
              ${investigateBtn}
            </div>
          </td>
        </tr>
        ${expanded ? `
        <tr>
          <td colspan="12" style="padding:0">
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

  document.querySelectorAll(".per-page-btn").forEach(btn => {
    btn.addEventListener("click", function() {
      perPage = parseInt(this.dataset.count);
      document.querySelectorAll(".per-page-btn").forEach(b => b.classList.remove("active"));
      this.classList.add("active");
      applyFilters();
    });
  });

  document.getElementById("filter-priority")?.addEventListener("change", applyFilters);
  document.getElementById("esc-search")?.addEventListener("input", applyFilters);

  // ── Take charge ────────────────────────────────────────────
  window.takeCharge = async function(alertId) {
    if (!orgId) { alert("You are not linked to an organization."); return; }

    const r = await sb.rpc("take_charge", {
      p_alert_id:     alertId,
      p_analyst_name: myName,
      p_org_id:       orgId
    });

    if (r.error) {
      if (r.error.message && r.error.message.includes("ALREADY_TAKEN")) {
        alert("This alert is already being investigated by another analyst.");
      } else {
        alert("Error: " + r.error.message);
      }
      return;
    }

    await loadActiveCases();
    applyFilters();
  };

  sb.channel("esc-rt")
    .on("postgres_changes", { event: "*", schema: "public", table: "alerts" }, () => load())
    .on("postgres_changes", { event: "*", schema: "public", table: "cases" },  () => { loadActiveCases().then(applyFilters); })
    .subscribe();

  load();
});