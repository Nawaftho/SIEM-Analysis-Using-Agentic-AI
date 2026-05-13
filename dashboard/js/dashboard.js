// js/dashboard.js
document.addEventListener("supabase:ready", async () => {
  const sb = window._sb;

  // ── Fetch counts using Supabase count ────────────────────
  // No limit — get exact counts from the database
  const countTotal = await sb
    .from("alerts")
    .select("*", { count: "exact", head: true });

  const countTP = await sb
    .from("alerts")
    .select("*", { count: "exact", head: true })
    .eq("is_true_positive", true);

  const totalCount = countTotal.count || 0;
  const tpCount    = countTP.count    || 0;

  // ── Fetch data for charts (last 6 months max for bar chart)
  // For donut rings and bar chart we need timestamps + is_true_positive
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  // Fetch ALL alerts in last 6 months using pagination
  let chartData = [];
  let from = 0;
  const batchSize = 1000;
  while (true) {
    const { data: batch, error: batchErr } = await sb
      .from("alerts")
      .select("alert_id, timestamp, is_true_positive, priority_level, rule_description")
      .gte("timestamp", sixMonthsAgo.toISOString())
      .order("timestamp", { ascending: false })
      .range(from, from + batchSize - 1);
    if (batchErr || !batch || batch.length === 0) break;
    chartData = chartData.concat(batch);
    if (batch.length < batchSize) break;
    from += batchSize;
  }
  const error = null;

  if (error) { console.error(error); return; }

  // Debug — check what months are in the data
  const monthCounts = {};
  (chartData || []).forEach(function(a) {
    const d = new Date(a.timestamp);
    const key = d.getFullYear() + "-" + String(d.getMonth()+1).padStart(2,"0");
    monthCounts[key] = (monthCounts[key] || 0) + 1;
  });
  console.log("[WD] Chart data months:", monthCounts, "total rows:", (chartData||[]).length);

  // ── Fetch flagged logs (latest 5 true positives) ──────────
  const { data: flagged } = await sb
    .from("alerts")
    .select("alert_id, timestamp, rule_description, is_true_positive, priority_level")
    .eq("is_true_positive", true)
    .order("timestamp", { ascending: false })
    .limit(5);

  renderHero(totalCount, tpCount);
  renderFlaggedLogs(flagged || []);
  renderDonutRings(chartData, "1 MONTH");
  renderBars(chartData, "3 MONTHS");
  bindCyclers(chartData);

  // ── Realtime — increment counters without full reload ──────
  sb.channel("db-dashboard")
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "alerts" }, async (payload) => {
      // Fetch updated counts only — no page reload
      const newTotal = await sb.from("alerts").select("*", { count: "exact", head: true });
      const newTP    = await sb.from("alerts").select("*", { count: "exact", head: true }).eq("is_true_positive", true);

      const t = newTotal.count || 0;
      const p = newTP.count    || 0;

      // Update counter displays directly without animation restart
      const totalEl = document.getElementById("hero-total");
      const tpEl    = document.getElementById("hero-escalated");
      if (totalEl) totalEl.textContent = fmt(t);
      if (tpEl)    tpEl.textContent    = fmt(p);

      // Refresh flagged logs
      const { data: newFlagged } = await sb
        .from("alerts")
        .select("alert_id, timestamp, rule_description, is_true_positive, priority_level")
        .eq("is_true_positive", true)
        .order("timestamp", { ascending: false })
        .limit(5);
      renderFlaggedLogs(newFlagged || []);
    })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "alerts" }, async () => {
      // On update refresh flagged logs only
      const { data: newFlagged } = await sb
        .from("alerts")
        .select("alert_id, timestamp, rule_description, is_true_positive, priority_level")
        .eq("is_true_positive", true)
        .order("timestamp", { ascending: false })
        .limit(5);
      renderFlaggedLogs(newFlagged || []);
    })
    .subscribe();
});

// ── Hero ──────────────────────────────────────────
function renderHero(total, escalated) {
  total     = total     || 0;
  escalated = escalated || 0;
  animateCount(document.getElementById("total-alerts"),    total);
  animateCount(document.getElementById("total-escalated"), escalated);
}

function animateCount(node, end, duration = 1000) {
  if (!node) return;
  const start = performance.now();
  (function step(now) {
    const p = Math.min((now - start) / duration, 1);
    const e = 1 - Math.pow(1 - p, 3);
    node.textContent = fmt(Math.round(end * e));
    if (p < 1) requestAnimationFrame(step);
  })(performance.now());
}

// ── Flagged logs ──────────────────────────────────
function renderFlaggedLogs(data) {
  const tp = data.filter(a => a.is_true_positive).slice(0, 5);
  const el = document.getElementById("flagged-logs");
  if (!el) return;

  if (!tp.length) {
    el.innerHTML = '<div class="log-time" style="padding:12px 0;text-align:center">No flagged alerts yet.</div>';
    return;
  }

  el.innerHTML = tp.map(a => `
    <div class="log-item" onclick="window.location='alerts.html'">
      <div class="log-icon">
        <svg viewBox="0 0 24 24" fill="none" width="26" height="26">
          <circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.9"/>
          <path d="M12 7.5v6" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
          <circle cx="12" cy="16.8" r="1.1" fill="currentColor"/>
        </svg>
      </div>
      <div>
        <div class="log-title">${(a.rule_description || "Unknown").substring(0, 36)}${(a.rule_description || "").length > 36 ? "…" : ""}</div>
        <div class="log-time">${timeAgo(a.timestamp)}</div>
      </div>
    </div>
  `).join("");
}

// ── Donut rings ───────────────────────────────────
function filterByPeriod(data, period) {
  const now  = new Date();
  const days = period === "1 WEEK" ? 7 : period === "2 WEEKS" ? 14 : 30;
  const cutoff = new Date(now - days * 86400000);
  return data.filter(a => new Date(a.timestamp) >= cutoff);
}

function renderDonutRings(data, period) {
  const filtered = filterByPeriod(data, period || "1 WEEK");
  const total = filtered.length || 1;
  const tp    = filtered.filter(a => a.is_true_positive).length;
  const fp    = total - tp;
  const tpPct = Math.round((tp / total) * 100);
  const fpPct = Math.round((fp / total) * 100);

  document.getElementById("cat-tp").textContent = fmt(tp);
  document.getElementById("cat-fp").textContent = fmt(fp);

  animateRing(document.getElementById("ring-tp"), tpPct, document.getElementById("ring-tp-label"));
  animateRing(document.getElementById("ring-fp"), fpPct, document.getElementById("ring-fp-label"));
}

function animateRing(ring, target, label, duration = 1100) {
  if (!ring) return;
  ring.style.setProperty("--start", ring.dataset.start + "deg");
  const start = performance.now();
  (function frame(now) {
    const p   = Math.min((now - start) / duration, 1);
    const e   = 1 - Math.pow(1 - p, 3);
    const val = target * e;
    ring.style.setProperty("--value", val.toFixed(2));
    if (label) label.textContent = Math.round(val) + "%";
    if (p < 1) requestAnimationFrame(frame);
  })(performance.now());
}

// ── Bar chart ─────────────────────────────────────
// period: "1 MONTH" | "3 MONTHS" | "6 MONTHS"
function renderBars(data, period) {
  const barsRoot = document.getElementById("analyticsBars");
  if (!barsRoot) return;

  period = period || "1 MONTH";

  let buckets, labels;

  if (period === "1 MONTH") {
    // 4 weekly buckets over last 28 days
    buckets = [0, 0, 0, 0];
    labels  = ["Week 1", "Week 2", "Week 3", "Week 4"];
    const now = new Date();
    data.forEach(a => {
      const days = Math.floor((now - new Date(a.timestamp)) / 86400000);
      if      (days < 7)  buckets[3]++;
      else if (days < 14) buckets[2]++;
      else if (days < 21) buckets[1]++;
      else if (days < 28) buckets[0]++;
    });

  } else if (period === "3 MONTHS") {
    // 3 monthly buckets (Month 1, Month 2, Month 3)
    buckets = [0, 0, 0];
    const now = new Date();
    labels = [];
    for (let i = 2; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(d.toLocaleString("en-GB", { month: "short" }));
    }
    data.forEach(a => {
      const d    = new Date(a.timestamp);
      const now  = new Date();
      const diff = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
      if      (diff === 0) buckets[2]++;
      else if (diff === 1) buckets[1]++;
      else if (diff === 2) buckets[0]++;
    });

  } else if (period === "6 MONTHS") {
    // 6 monthly buckets
    buckets = [0, 0, 0, 0, 0, 0];
    const now = new Date();
    labels = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      labels.push(d.toLocaleString("en-GB", { month: "short" }));
    }
    data.forEach(a => {
      const d    = new Date(a.timestamp);
      const now  = new Date();
      const diff = (now.getFullYear() - d.getFullYear()) * 12 + (now.getMonth() - d.getMonth());
      if (diff >= 0 && diff < 6) buckets[5 - diff]++;
    });
  }

  const chartMax = Math.max(...buckets, 10);

  const yAxis = document.getElementById("y-axis");
  if (yAxis) {
    const top = Math.ceil(chartMax / 10) * 10 || 10;
    yAxis.innerHTML = `<span>${fmt(top)}</span><span>${fmt(Math.round(top/2))}</span><span>0</span>`;
  }

  barsRoot.innerHTML = "";
  const frag = document.createDocumentFragment();

  buckets.forEach((val, i) => {
    const col   = document.createElement("div"); col.className = "bar-column";
    const stage = document.createElement("div"); stage.className = "bar-stage";
    const track = document.createElement("div"); track.className = "bar-track";
    const fill  = document.createElement("div"); fill.className  = "bar-fill";
    fill.dataset.height = (val > 0 ? Math.max((val / chartMax) * 100, 3) : 0).toFixed(2);
    fill.dataset.empty = val === 0 ? "1" : "0";
    fill.style.transitionDelay = `${i * 100}ms`;
    track.appendChild(fill);
    stage.appendChild(track);
    const lbl = document.createElement("div"); lbl.className = "bar-label";
    lbl.textContent = labels[i];
    col.appendChild(stage);
    col.appendChild(lbl);
    frag.appendChild(col);
  });

  barsRoot.appendChild(frag);

  requestAnimationFrame(() => {
    barsRoot.querySelectorAll(".bar-fill").forEach(fill => {
      fill.style.background    = "var(--blue)";
      fill.style.borderRadius  = "999px";
      fill.style.transition    = "height 900ms cubic-bezier(.22,1,.36,1)";
      fill.style.height        = fill.dataset.height + "%";
      fill.style.opacity       = "1";
    });
  });
}

// ── Cyclers ───────────────────────────────────────
function bindCyclers(data) {
  document.querySelectorAll(".js-cycle").forEach(btn => {
    const opts = (btn.dataset.cycle || "").split("|").map(s => s.trim()).filter(Boolean);
    if (!opts.length) return;
    let idx = 0;
    const lbl = btn.querySelector(".cycle-label");
    btn.addEventListener("click", () => {
      idx = (idx + 1) % opts.length;
      if (lbl) lbl.textContent = opts[idx];
      // If this is the analytics chart cycler, re-render the bars
      if (btn.closest(".analytics-panel")) {
        renderBars(data, opts[idx]);
      }
      // If this is the categorizing cycler, re-render the donut rings
      if (btn.closest(".categorizing-panel")) {
        renderDonutRings(data, opts[idx]);
      }
    });
  });
}