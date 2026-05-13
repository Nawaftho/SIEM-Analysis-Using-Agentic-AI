// js/reports.js
document.addEventListener("supabase:ready", () => {
  const sb = window._sb;
  let allReports = [];

  // ── Load ─────────────────────────────────────────────────
  async function load() {
    const { data, error } = await sb
      .from("alerts")
      .select("alert_id, timestamp, agent_name, rule_description, priority_level, probability, confidence, llm_report, report_generated_at")
      .not("llm_report", "is", null)
      .order("report_generated_at", { ascending: false })
      .limit(200);

    if (error) { console.error(error); return; }
    allReports = data || [];
    render(allReports);
  }

  // ── Render list ───────────────────────────────────────────
  function render(list) {
    const container = document.getElementById("reports-list");
    if (!list.length) {
      container.innerHTML = '<p class="table-empty">No reports generated yet.</p>';
      return;
    }

    container.innerHTML = list.map(r => `
      <div class="report-card" onclick="openReport('${r.alert_id}')">
        <div class="report-card__left">
          <div class="report-card__icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M7 3.8h7l4 4V20a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4.8a1 1 0 0 1 1-1Z" stroke-linejoin="round"/>
              <path d="M14 3.8V8h4" stroke-linejoin="round"/>
              <path d="M9 12.2h6M9 15.8h6" stroke-linecap="round"/>
            </svg>
          </div>
          <div>
            <div class="report-card__title">
              ${(r.rule_description || "Incident Report").substring(0, 60)}${(r.rule_description || "").length > 60 ? "…" : ""}
            </div>
            <div class="report-card__meta">
              <span>ID: ${shortId(r.alert_id)}</span>
              <span>Agent: ${r.agent_name || "—"}</span>
              <span>${r.report_generated_at ? timeAgo(r.report_generated_at) : "—"}</span>
              <span>ML: ${r.probability ? (r.probability * 100).toFixed(1) + "%" : "—"}</span>
            </div>
          </div>
        </div>
        <div class="report-card__right">
          ${priorityBadge(r.priority_level)}
          <button class="btn-view">View Report</button>
        </div>
      </div>
    `).join("");
  }

  // ── Parse report sections ─────────────────────────────────
  function parseReport(text) {
    const sections = [];
    const lines = text.split("\n");
    let current = null;
    let headerBlock = [];
    let inHeader = true;

    lines.forEach(line => {
      // Detect markdown headers ## Section Name
      if (line.startsWith("## ")) {
        inHeader = false;
        if (current) sections.push(current);
        current = { title: line.replace(/^## /, "").trim(), lines: [] };
      } else if (inHeader) {
        headerBlock.push(line);
      } else if (current) {
        current.lines.push(line);
      }
    });

    if (current) sections.push(current);
    return { header: headerBlock.join("\n"), sections };
  }

  // ── Priority color ────────────────────────────────────────
  function priorityColor(level) {
    return { CRITICAL: "#dc2626", HIGH: "#ea580c", MEDIUM: "#ca8a04", LOW: "#16a34a" }[level] || "#6b7280";
  }

  function priorityBg(level) {
    return { CRITICAL: "#fee2e2", HIGH: "#ffedd5", MEDIUM: "#fef9c3", LOW: "#dcfce7" }[level] || "#f3f4f6";
  }

  // ── Section icon ──────────────────────────────────────────
  function sectionIcon(title) {
    const t = title.toLowerCase();
    if (t.includes("summary"))    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>`;
    if (t.includes("technical"))  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>`;
    if (t.includes("severity"))   return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`;
    if (t.includes("action"))     return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>`;
    if (t.includes("analyst"))    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`;
    return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`;
  }

  // ── Format section content ────────────────────────────────
  function formatContent(lines) {
    return lines
      .filter(l => l.trim())
      .map(l => {
        l = l.trim();
        // Numbered list items
        if (/^\d+\.\s/.test(l)) {
          return `<div class="rpt-list-item"><span class="rpt-list-num">${l.match(/^(\d+)\./)[1]}</span><span>${l.replace(/^\d+\.\s/, "")}</span></div>`;
        }
        // Bullet points
        if (/^[-•*]\s/.test(l)) {
          return `<div class="rpt-bullet"><span class="rpt-bullet-dot">•</span><span>${l.replace(/^[-•*]\s/, "")}</span></div>`;
        }
        // Bold text **text**
        l = l.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
        return `<p class="rpt-para">${l}</p>`;
      })
      .join("");
  }

  // ── Build PDF-style HTML ──────────────────────────────────
  function buildReportHTML(r) {
    // Absolute path so it works in both iframe and print window
    var logoUrl = window.location.href.replace(/[^/]*$/, '') + 'assets/logo.png';
    const parsed = parseReport(r.llm_report || "");
    const pColor = priorityColor(r.priority_level);
    const pBg    = priorityBg(r.priority_level);
    const date   = r.report_generated_at ? new Date(r.report_generated_at).toLocaleDateString("en-GB", { day:"2-digit", month:"long", year:"numeric" }) : "—";
    const time   = r.report_generated_at ? new Date(r.report_generated_at).toLocaleTimeString("en-GB", { hour:"2-digit", minute:"2-digit" }) : "";

    const sectionsHTML = parsed.sections.map(s => `
      <div class="rpt-section">
        <div class="rpt-section-header">
          <div class="rpt-section-icon" style="color:${pColor}">${sectionIcon(s.title)}</div>
          <h3 class="rpt-section-title">${s.title}</h3>
        </div>
        <div class="rpt-section-body">
          ${formatContent(s.lines)}
        </div>
      </div>
    `).join("");

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8"/>
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet"/>
        <style>
          * { box-sizing: border-box; margin: 0; padding: 0; }
          body { font-family: 'DM Sans', sans-serif; background: #f0f4f8; color: #1a2236; }

          .page {
            max-width: 860px;
            margin: 0 auto;
            background: #fff;
            min-height: 100vh;
            box-shadow: 0 0 60px rgba(0,0,0,0.12);
          }

          /* ── Header ── */
          .rpt-header {
            background: linear-gradient(135deg, #1a6fd4 0%, #0f4a9e 100%);
            padding: 0;
            position: relative;
            overflow: hidden;
          }

          .rpt-header::before {
            content: '';
            position: absolute;
            top: -60px; right: -60px;
            width: 300px; height: 300px;
            border-radius: 50%;
            background: rgba(255,255,255,0.06);
          }

          .rpt-header::after {
            content: '';
            position: absolute;
            bottom: -80px; left: -40px;
            width: 260px; height: 260px;
            border-radius: 50%;
            background: rgba(255,255,255,0.04);
          }

          /* Blue stripes */
          .rpt-stripes {
            position: absolute;
            top: 0; right: 120px;
            height: 100%;
            display: flex;
            gap: 12px;
            opacity: 0.08;
          }
          .rpt-stripe {
            width: 8px;
            height: 100%;
            background: #fff;
            border-radius: 4px;
          }

          .rpt-header-inner {
            position: relative;
            z-index: 2;
            padding: 40px 48px 36px;
          }

          .rpt-brand {
            display: flex;
            align-items: center;
            gap: 12px;
            margin-bottom: 32px;
          }

          .rpt-brand-logo {
            width: 52px; height: 52px;
            background: #ffffff;
            border-radius: 14px;
            display: flex;
            align-items: center;
            justify-content: center;
            box-shadow: 0 4px 16px rgba(0,0,0,0.15), 0 0 0 1px rgba(255,255,255,0.3);
            padding: 6px;
          }
          .rpt-brand-logo img {
            width: 100%;
            height: 100%;
            object-fit: contain;
          }

          .rpt-brand-name {
            font-size: 22px;
            font-weight: 700;
            color: #fff;
            letter-spacing: -0.02em;
          }

          .rpt-brand-sub {
            font-size: 12px;
            color: rgba(255,255,255,0.6);
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }

          .rpt-title {
            font-size: 28px;
            font-weight: 700;
            color: #fff;
            letter-spacing: -0.02em;
            line-height: 1.2;
            margin-bottom: 8px;
          }

          .rpt-subtitle {
            font-size: 14px;
            color: rgba(255,255,255,0.65);
            line-height: 1.5;
            max-width: 500px;
          }

          /* ── Meta strip ── */
          .rpt-meta-strip {
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;
            padding: 20px 48px;
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 16px;
          }

          .rpt-meta-item { }
          .rpt-meta-label {
            font-size: 10px;
            font-weight: 700;
            letter-spacing: 0.1em;
            text-transform: uppercase;
            color: #94a3b8;
            margin-bottom: 4px;
          }
          .rpt-meta-value {
            font-size: 14px;
            font-weight: 600;
            color: #1a2236;
          }

          .rpt-priority-badge {
            display: inline-block;
            padding: 3px 10px;
            border-radius: 999px;
            font-size: 12px;
            font-weight: 700;
            background: ${pBg};
            color: ${pColor};
          }

          /* ── Body ── */
          .rpt-body { padding: 40px 48px 48px; }

          .rpt-section {
            margin-bottom: 36px;
            border-left: 3px solid ${pColor};
            padding-left: 20px;
          }

          .rpt-section-header {
            display: flex;
            align-items: center;
            gap: 10px;
            margin-bottom: 14px;
          }

          .rpt-section-icon {
            width: 32px; height: 32px;
            background: ${pBg};
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          }

          .rpt-section-title {
            font-size: 15px;
            font-weight: 700;
            color: #1a2236;
            letter-spacing: 0.01em;
            text-transform: uppercase;
            font-size: 13px;
          }

          .rpt-section-body { }

          .rpt-para {
            font-size: 14px;
            line-height: 1.75;
            color: #374151;
            margin-bottom: 10px;
          }

          .rpt-list-item {
            display: flex;
            gap: 12px;
            margin-bottom: 10px;
            align-items: flex-start;
          }

          .rpt-list-num {
            width: 24px; height: 24px;
            background: ${pColor};
            color: #fff;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-size: 12px;
            font-weight: 700;
            flex-shrink: 0;
            margin-top: 1px;
          }

          .rpt-list-item span:last-child {
            font-size: 14px;
            line-height: 1.7;
            color: #374151;
          }

          .rpt-bullet {
            display: flex;
            gap: 10px;
            margin-bottom: 8px;
          }

          .rpt-bullet-dot {
            color: ${pColor};
            font-size: 18px;
            line-height: 1.4;
            flex-shrink: 0;
          }

          .rpt-bullet span:last-child {
            font-size: 14px;
            line-height: 1.7;
            color: #374151;
          }

          strong { color: #1a2236; }

          /* ── Footer ── */
          .rpt-footer {
            background: #f8fafc;
            border-top: 1px solid #e2e8f0;
            padding: 20px 48px;
            display: flex;
            justify-content: space-between;
            align-items: center;
          }

          .rpt-footer-left {
            font-size: 12px;
            color: #94a3b8;
          }

          .rpt-footer-right {
            font-size: 11px;
            color: #cbd5e1;
            font-family: 'DM Mono', monospace;
          }

          /* ── Divider ── */
          .rpt-divider {
            height: 1px;
            background: #e2e8f0;
            margin: 8px 0 28px;
          }
        </style>
      </head>
      <body>
      <div class="page">

        <!-- Header -->
        <div class="rpt-header">
          <div class="rpt-stripes">
            <div class="rpt-stripe"></div>
            <div class="rpt-stripe"></div>
            <div class="rpt-stripe"></div>
            <div class="rpt-stripe"></div>
            <div class="rpt-stripe"></div>
          </div>
          <div class="rpt-header-inner">
            <div class="rpt-brand">
              <div class="rpt-brand-logo"><img src="${logoUrl}" alt="WatchDog"/></div>
              <div>
                <div class="rpt-brand-name">WatchDog</div>
                <div class="rpt-brand-sub">Security Operations Center</div>
              </div>
            </div>
            <div class="rpt-title">Incident Report</div>
            <div class="rpt-subtitle">${(r.rule_description || "Security Incident").substring(0, 80)}</div>
          </div>
        </div>

        <!-- Meta strip -->
        <div class="rpt-meta-strip">
          <div class="rpt-meta-item">
            <div class="rpt-meta-label">Alert ID</div>
            <div class="rpt-meta-value" style="font-family:'DM Mono',monospace;font-size:13px">${shortId(r.alert_id)}</div>
          </div>
          <div class="rpt-meta-item">
            <div class="rpt-meta-label">Agent</div>
            <div class="rpt-meta-value">${r.agent_name || "—"}</div>
          </div>
          <div class="rpt-meta-item">
            <div class="rpt-meta-label">Priority</div>
            <div class="rpt-meta-value"><span class="rpt-priority-badge">${r.priority_level || "—"}</span></div>
          </div>
          <div class="rpt-meta-item">
            <div class="rpt-meta-label">Generated</div>
            <div class="rpt-meta-value" style="font-size:13px">${date}</div>
          </div>
        </div>

        <!-- Report body -->
        <div class="rpt-body">
          ${sectionsHTML || `<p style="color:#94a3b8;font-size:14px">${r.llm_report || "No content."}</p>`}
        </div>

        <!-- Footer -->
        <div class="rpt-footer">
          <div class="rpt-footer-left">Generated by WatchDog AI — ${date} at ${time}</div>
          <div class="rpt-footer-right">ALERT/${shortId(r.alert_id)} · CONFIDENTIAL</div>
        </div>

      </div>
      </body>
      </html>
    `;
  }

  // ── Open report viewer ────────────────────────────────────
  window.openReport = function(id) {
    const r = allReports.find(x => x.alert_id === id);
    if (!r) return;

    // Build HTML
    const html = buildReportHTML(r);

    // Show viewer overlay
    showViewer(html, r);
  };

  function showViewer(html, r) {
    // Remove existing viewer if any
    const existing = document.getElementById("rpt-viewer-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "rpt-viewer-overlay";
    overlay.style.cssText = `
      position:fixed;inset:0;z-index:2000;
      background:rgba(10,20,40,0.6);
      display:flex;flex-direction:column;
      align-items:center;
      padding:20px;
      overflow:hidden;
    `;

    // Toolbar
    const toolbar = document.createElement("div");
    toolbar.style.cssText = `
      width:100%;max-width:900px;
      display:flex;align-items:center;justify-content:space-between;
      margin-bottom:12px;flex-shrink:0;
    `;
    toolbar.innerHTML = `
      <div style="font-family:'DM Sans',sans-serif;font-size:14px;font-weight:600;color:#fff">
        Incident Report — ${shortId(r.alert_id)}
      </div>
      <div style="display:flex;gap:10px;align-items:center">
        <button id="rpt-download-btn" style="
          display:flex;align-items:center;gap:8px;
          background:#1a6fd4;color:#fff;border:none;
          border-radius:10px;padding:9px 18px;
          font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;
          cursor:pointer;transition:background 0.2s;
        ">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Download PDF
        </button>
        <button id="rpt-close-btn" style="
          background:rgba(255,255,255,0.12);color:#fff;border:none;
          border-radius:10px;padding:9px 14px;
          font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;
          cursor:pointer;
        ">✕ Close</button>
      </div>
    `;

    // iFrame for the report
    const frame = document.createElement("iframe");
    frame.style.cssText = `
      width:100%;max-width:900px;flex:1;
      border:none;border-radius:16px;
      box-shadow:0 20px 60px rgba(0,0,0,0.3);
      background:#fff;
    `;

    overlay.appendChild(toolbar);
    overlay.appendChild(frame);
    document.body.appendChild(overlay);

    // Write HTML into iframe
    frame.contentDocument.open();
    frame.contentDocument.write(html);
    frame.contentDocument.close();

    // Close button
    document.getElementById("rpt-close-btn").onclick = function() {
      overlay.remove();
    };

    // Close on backdrop click
    overlay.addEventListener("click", function(e) {
      if (e.target === overlay) overlay.remove();
    });

    // Download PDF button — uses browser print dialog
    document.getElementById("rpt-download-btn").onclick = function() {
      const printWindow = window.open("", "_blank", "width=900,height=700");
      printWindow.document.write(html);
      printWindow.document.close();
      printWindow.focus();
      setTimeout(function() {
        printWindow.print();
        // printWindow.close(); // optional: close after print dialog
      }, 600);
    };
  }

  // ── Search ────────────────────────────────────────────────
  document.getElementById("report-search")?.addEventListener("input", e => {
    const q = e.target.value.toLowerCase();
    render(allReports.filter(r =>
      (r.alert_id         || "").toLowerCase().includes(q) ||
      (r.rule_description || "").toLowerCase().includes(q) ||
      (r.agent_name       || "").toLowerCase().includes(q)
    ));
  });

  // ── Realtime ──────────────────────────────────────────────
  sb.channel("reports-rt")
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "alerts" }, p => {
      if (p.new.llm_report) load();
    })
    .subscribe();

  load();
});