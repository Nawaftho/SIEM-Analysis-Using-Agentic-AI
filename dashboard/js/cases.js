// js/cases.js
document.addEventListener("supabase:ready", async function() {
  const sb    = window._sb;
  const myId  = (await sb.auth.getUser()).data.user.id;
  const myName = localStorage.getItem("wd_user_name") || "Analyst";
  let orgId = localStorage.getItem("wd_org_id");

  // If orgId not cached, fetch from profile
  if (!orgId) {
    const { data: myProfile } = await sb
      .from("profiles")
      .select("organization_id")
      .eq("id", (await sb.auth.getUser()).data.user.id)
      .maybeSingle();
    if (myProfile && myProfile.organization_id) {
      orgId = myProfile.organization_id;
      localStorage.setItem("wd_org_id", orgId);
    }
  }

  let allCases  = [];
  let activeTab = "my";

  const CLOSE_REASONS = [
    "False Positive — No threat detected",
    "True Positive — Threat contained",
    "Duplicate — Already investigated",
    "Resolved — Patch or fix applied",
    "Escalated — Handed to management",
    "Inconclusive — Insufficient data",
    "Known Benign — Whitelisted activity",
    "Other"
  ];

  const REFER_REASONS = [
    "Outside my expertise",
    "Requires senior analyst",
    "Workload — too many active cases",
    "Shift handover",
    "Specialist knowledge needed",
    "Manager request",
    "Other"
  ];

  // ── Load ──────────────────────────────────────────────────────
  async function load() {
    const { data, error } = await sb
      .from("cases")
      .select(`
        id, status, close_reason, referral_reason,
        analyst_id, analyst_name,
        referred_to_id, referred_to_name,
        referred_by_id, referred_by_name,
        created_at, updated_at,
        alerts (
          alert_id, rule_description, priority_level,
          agent_name, timestamp, llm_report, raw_alert, report_generated_at
        )
      `)
      .eq("organization_id", orgId)
      .order("updated_at", { ascending: false });

    if (error) { console.error(error); return; }
    allCases = data || [];
    updateCounts();
    render(activeTab);
  }

  // ── Counts ────────────────────────────────────────────────────
  function updateCounts() {
    document.getElementById("count-my").textContent =
      allCases.filter(c => c.analyst_id === myId && c.status === "investigating").length;
    document.getElementById("count-referred").textContent =
      allCases.filter(c => c.referred_to_id === myId && c.status === "referred").length;
    document.getElementById("count-closed").textContent =
      allCases.filter(c => c.status === "closed").length;
    document.getElementById("count-all").textContent = allCases.length;
  }

  // ── Tab switch ────────────────────────────────────────────────
  window.switchCasesTab = function(tab) {
    activeTab = tab;
    document.querySelectorAll(".cases-tab").forEach(function(b) {
      b.classList.toggle("active", b.id === "tab-" + tab);
    });
    render(tab);
  };

  // ── Filter ────────────────────────────────────────────────────
  function filtered(tab) {
    if (tab === "my")       return allCases.filter(c => c.analyst_id === myId && c.status === "investigating");
    if (tab === "referred") return allCases.filter(c => c.referred_to_id === myId && c.status === "referred");
    if (tab === "closed")   return allCases.filter(c => c.status === "closed");
    return allCases;
  }

  // ── Render ────────────────────────────────────────────────────
  function render(tab) {
    const list = filtered(tab);
    const container = document.getElementById("cases-list");

    if (!list.length) {
      container.innerHTML = `
        <div class="empty-state">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
            <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>
          </svg>
          <div>No cases here yet.</div>
        </div>`;
      return;
    }

    container.innerHTML = list.map(function(c) {
      const a       = c.alerts || {};
      const stripe  = "stripe-" + c.status;
      const title   = (a.rule_description || "Unknown Alert").substring(0, 70);
      const canAct  = c.analyst_id === myId || c.referred_to_id === myId;

      let statusTag = "";
      if (c.status === "investigating") statusTag = `<span class="investigating-tag">● Investigating</span>`;
      if (c.status === "referred")      statusTag = `<span class="referred-tag">↪ Referred to ${c.referred_to_name || "?"}</span>`;
      if (c.status === "closed")        statusTag = `<span class="closed-tag">✓ Closed</span>`;

      let referredBy = c.referred_by_name
        ? `<span class="case-meta-item">↩ Referred by ${c.referred_by_name}</span>` : "";

      let closeReason = c.close_reason
        ? `<span class="case-meta-item">Reason: ${c.close_reason}</span>` : "";

      let actionBtns = "";
      if (canAct && c.status !== "closed") {
        actionBtns = `
          <button class="btn-sm btn-view" onclick="openCaseDetail('${c.id}')">View Case</button>
          <button class="btn-sm btn-refer" onclick="openReferModal('${c.id}')">Refer</button>
          <button class="btn-sm btn-close" onclick="openCloseModal('${c.id}')">Close</button>
        `;
      } else if (c.status === "closed" && a.llm_report) {
        actionBtns = `<button class="btn-sm btn-view" onclick="openCaseDetail('${c.id}')">View Case</button>`;
      }

      return `
        <div class="case-row" id="case-${c.id}">
          <div class="case-stripe ${stripe}"></div>
          <div class="case-main">
            <div class="case-title">${title}</div>
            <div class="case-meta">
              ${priorityBadge(a.priority_level)}
              <span class="case-meta-item">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
                ${c.analyst_name || "Unknown"}
              </span>
              <span class="case-meta-item">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 8v4l3 3"/></svg>
                ${timeAgo(c.updated_at)}
              </span>
              ${statusTag}
              ${referredBy}
              ${closeReason}
            </div>
          </div>
          <div class="case-actions">${actionBtns}</div>
        </div>
      `;
    }).join("");
  }

  // ── View Case detail (raw JSON + View Report) ─────────────────
  window.openCaseDetail = function(caseId) {
    const cas = allCases.find(x => x.id === caseId);
    if (!cas || !cas.alerts) return;
    const a = cas.alerts;

    // Remove existing detail modal
    var existing = document.getElementById("case-detail-overlay");
    if (existing) { existing.remove(); return; }

    var overlay = document.createElement("div");
    overlay.id = "case-detail-overlay";
    overlay.className = "confirm-overlay";
    overlay.style.cssText = "align-items:flex-start;padding:40px 20px;overflow-y:auto";

    overlay.innerHTML = `
      <div style="
        background:#fff; border-radius:20px; width:100%; max-width:720px;
        margin:auto; box-shadow:0 24px 80px rgba(0,0,0,0.18);
        overflow:hidden; animation:popIn 0.2s cubic-bezier(.34,1.56,.64,1) both;
      ">
        <!-- Header -->
        <div style="background:linear-gradient(135deg,#0a1e3d 0%,#1a6fd4 100%);padding:24px 28px;position:relative">
          <div style="font-family:'Syne',sans-serif;font-size:18px;font-weight:800;color:#fff;margin-bottom:4px">Case Detail</div>
          <div style="font-size:13px;color:rgba(255,255,255,0.6);max-width:90%">${(a.rule_description||"Alert").substring(0,80)}</div>
          <button onclick="document.getElementById('case-detail-overlay').remove()" style="
            position:absolute;top:16px;right:16px;background:rgba(255,255,255,0.15);
            border:none;border-radius:8px;width:30px;height:30px;color:#fff;
            font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center
          ">✕</button>
        </div>

        <!-- Meta strip -->
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#e5e7eb;border-bottom:1px solid #e5e7eb">
          ${[
            ["Alert ID",  shortId(a.alert_id)],
            ["Agent",     a.agent_name||"—"],
            ["Priority",  a.priority_level||"—"],
            ["Analyst",   cas.analyst_name||"—"]
          ].map(([label,val]) => `
            <div style="background:#f8fafc;padding:12px 16px">
              <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;margin-bottom:3px">${label}</div>
              <div style="font-size:13px;font-weight:600;color:#1a2236">${val}</div>
            </div>
          `).join("")}
        </div>

        <!-- Raw JSON -->
        <div style="padding:20px 28px">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;margin-bottom:10px">Raw Alert JSON</div>
          <pre style="
            background:#0f172a;color:#4ade80;border-radius:12px;padding:16px;
            font-family:'DM Mono','Courier New',monospace;font-size:12px;
            line-height:1.7;max-height:320px;overflow-y:auto;white-space:pre-wrap;
            word-break:break-all;margin:0;
            scrollbar-width:thin;scrollbar-color:rgba(31,127,216,0.2) transparent;
          ">${JSON.stringify(a.raw_alert||{}, null, 2)}</pre>
        </div>

        <!-- Actions -->
        <div style="padding:0 28px 24px;display:flex;gap:10px;justify-content:flex-end;border-top:1px solid #f1f5f9;padding-top:16px">
          <button onclick="document.getElementById('case-detail-overlay').remove()" style="
            height:40px;padding:0 18px;background:#f3f4f6;color:#374151;border:none;
            border-radius:10px;font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;cursor:pointer
          ">Close</button>
          ${a.llm_report ? `
          <button onclick="document.getElementById('case-detail-overlay').remove();viewCaseReport('${caseId}')" style="
            height:40px;padding:0 18px;background:#1a6fd4;color:#fff;border:none;
            border-radius:10px;font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;cursor:pointer;
            box-shadow:0 4px 12px rgba(26,111,212,0.3);display:flex;align-items:center;gap:8px
          ">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
              <polyline points="14 2 14 8 20 8"/>
            </svg>
            View Report
          </button>` : ""}
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    overlay.addEventListener("click", function(e) {
      if (e.target === overlay) overlay.remove();
    });
  };

  // ── View report in PDF viewer ──────────────────────────────
  window.viewCaseReport = function(caseId) {
    const cas = allCases.find(x => x.id === caseId);
    if (!cas || !cas.alerts || !cas.alerts.llm_report) return;

    // Build and show the PDF viewer directly (same as reports.js)
    showReportViewer(cas.alerts);
  };

  function showReportViewer(a) {
    // Build the same PDF-style HTML as reports.js
    const pColor = { CRITICAL:"#dc2626", HIGH:"#ea580c", MEDIUM:"#ca8a04", LOW:"#16a34a" }[a.priority_level] || "#6b7280";
    const pBg    = { CRITICAL:"#fee2e2", HIGH:"#ffedd5", MEDIUM:"#fef9c3", LOW:"#dcfce7" }[a.priority_level] || "#f3f4f6";
    const date   = a.report_generated_at ? new Date(a.report_generated_at).toLocaleDateString("en-GB",{day:"2-digit",month:"long",year:"numeric"}) : new Date().toLocaleDateString("en-GB",{day:"2-digit",month:"long",year:"numeric"});
    const logoUrl = window.location.href.replace(/[^/]*$/, "") + "assets/logo.png";

    // Parse sections
    const sections = [];
    let current = null;
    (a.llm_report || "").split("\n").forEach(function(line) {
      if (line.startsWith("## ")) {
        if (current) sections.push(current);
        current = { title: line.replace(/^## /,"").trim(), lines: [] };
      } else if (current) {
        current.lines.push(line);
      }
    });
    if (current) sections.push(current);

    function formatContent(lines) {
      return lines.filter(l=>l.trim()).map(function(l) {
        l = l.trim();
        if (/^\d+\.\s/.test(l)) return `<div style="display:flex;gap:10px;margin-bottom:8px;align-items:flex-start"><span style="width:22px;height:22px;background:${pColor};color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;flex-shrink:0">${l.match(/^(\d+)\./ )[1]}</span><span style="font-size:14px;line-height:1.7;color:#374151">${l.replace(/^\d+\.\s/,"")}</span></div>`;
        if (/^[-•*]\s/.test(l)) return `<div style="display:flex;gap:8px;margin-bottom:6px"><span style="color:${pColor};font-size:16px;line-height:1.4">•</span><span style="font-size:14px;line-height:1.7;color:#374151">${l.replace(/^[-•*]\s/,"")}</span></div>`;
        l = l.replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>");
        return `<p style="font-size:14px;line-height:1.75;color:#374151;margin-bottom:10px">${l}</p>`;
      }).join("");
    }

    const sectionsHTML = sections.map(function(s) {
      return `<div style="margin-bottom:32px;border-left:3px solid ${pColor};padding-left:18px">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px">
          <div style="width:28px;height:28px;background:${pBg};border-radius:8px;display:flex;align-items:center;justify-content:center;color:${pColor};flex-shrink:0">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
          </div>
          <div style="font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#1a2236">${s.title}</div>
        </div>
        <div>${formatContent(s.lines)}</div>
      </div>`;
    }).join("");

    const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
      <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400&display=swap" rel="stylesheet"/>
      <style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'DM Sans',sans-serif;background:#f0f4f8}</style>
      </head><body>
      <div style="max-width:860px;margin:0 auto;background:#fff;min-height:100vh;box-shadow:0 0 60px rgba(0,0,0,0.12)">
        <div style="background:linear-gradient(135deg,#1a6fd4 0%,#0f4a9e 100%);padding:40px 48px 36px;position:relative;overflow:hidden">
          <div style="position:absolute;top:0;right:120px;height:100%;display:flex;gap:12px;opacity:0.06">
            ${[1,2,3,4,5].map(()=>'<div style="width:8px;height:100%;background:#fff;border-radius:4px"></div>').join("")}
          </div>
          <div style="position:relative;z-index:2">
            <div style="display:flex;align-items:center;gap:12px;margin-bottom:28px">
              <div style="width:52px;height:52px;background:#fff;border-radius:14px;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 16px rgba(0,0,0,0.15);padding:6px">
                <img src="${logoUrl}" style="width:100%;height:100%;object-fit:contain"/>
              </div>
              <div>
                <div style="font-size:20px;font-weight:700;color:#fff">WatchDog</div>
                <div style="font-size:11px;color:rgba(255,255,255,0.6);letter-spacing:0.08em;text-transform:uppercase">Security Operations Center</div>
              </div>
            </div>
            <div style="font-size:26px;font-weight:700;color:#fff;letter-spacing:-0.02em;margin-bottom:6px">Incident Report</div>
            <div style="font-size:14px;color:rgba(255,255,255,0.65)">${(a.rule_description||"Security Incident").substring(0,80)}</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:1px;background:#e2e8f0;border-bottom:1px solid #e2e8f0">
          ${[["Alert ID",a.alert_id?a.alert_id.substring(0,8).toUpperCase():"—"],["Agent",a.agent_name||"—"],["Priority",a.priority_level||"—"],["Date",date]].map(([l,v])=>`
            <div style="background:#f8fafc;padding:16px 20px">
              <div style="font-size:10px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;margin-bottom:4px">${l}</div>
              <div style="font-size:13px;font-weight:600;color:#1a2236">${v}</div>
            </div>`).join("")}
        </div>
        <div style="padding:36px 48px 48px">${sectionsHTML||`<p style="color:#94a3b8;font-size:14px">${a.llm_report||"No content."}</p>`}</div>
        <div style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:16px 48px;display:flex;justify-content:space-between;align-items:center">
          <div style="font-size:12px;color:#94a3b8">Generated by WatchDog AI — ${date}</div>
          <div style="font-size:11px;color:#cbd5e1;font-family:'DM Mono',monospace">CONFIDENTIAL</div>
        </div>
      </div></body></html>`;

    // Show in overlay iframe
    const existing = document.getElementById("rpt-viewer-overlay");
    if (existing) existing.remove();

    const overlay = document.createElement("div");
    overlay.id = "rpt-viewer-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:2000;background:rgba(10,20,40,0.6);display:flex;flex-direction:column;align-items:center;padding:20px;overflow:hidden";

    const toolbar = document.createElement("div");
    toolbar.style.cssText = "width:100%;max-width:900px;display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;flex-shrink:0";
    toolbar.innerHTML = `
      <div style="font-family:'DM Sans',sans-serif;font-size:14px;font-weight:600;color:#fff">Incident Report — ${a.alert_id?a.alert_id.substring(0,8).toUpperCase():""}</div>
      <div style="display:flex;gap:10px">
        <button id="rpt-dl-btn" style="display:flex;align-items:center;gap:8px;background:#1a6fd4;color:#fff;border:none;border-radius:10px;padding:9px 18px;font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;cursor:pointer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          Download PDF
        </button>
        <button onclick="document.getElementById('rpt-viewer-overlay').remove()" style="background:rgba(255,255,255,0.12);color:#fff;border:none;border-radius:10px;padding:9px 14px;font-family:'DM Sans',sans-serif;font-size:13px;font-weight:600;cursor:pointer">✕ Close</button>
      </div>`;

    const frame = document.createElement("iframe");
    frame.style.cssText = "width:100%;max-width:900px;flex:1;border:none;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.3);background:#fff";

    overlay.appendChild(toolbar);
    overlay.appendChild(frame);
    document.body.appendChild(overlay);

    frame.contentDocument.open();
    frame.contentDocument.write(html);
    frame.contentDocument.close();

    document.getElementById("rpt-dl-btn").onclick = function() {
      const w = window.open("","_blank","width=900,height=700");
      w.document.write(html);
      w.document.close();
      setTimeout(function(){ w.print(); }, 600);
    };

    overlay.addEventListener("click", function(e){ if(e.target===overlay) overlay.remove(); });
  }

  // ── Close modal ───────────────────────────────────────────────
  window.openCloseModal = function(caseId) {
    removeModal();
    const overlay = document.createElement("div");
    overlay.id = "case-modal-overlay";
    overlay.className = "confirm-overlay";
    overlay.innerHTML = `
      <div class="confirm-box" style="max-width:440px;text-align:left">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
          <div class="confirm-icon" style="flex-shrink:0">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/></svg>
          </div>
          <div>
            <div class="confirm-title" style="text-align:left">Close Case</div>
            <div style="font-size:13px;color:#6b7280">Select a reason to close this case</div>
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:20px" id="close-reasons">
          ${CLOSE_REASONS.map(function(r, i) {
            return `<label style="display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;cursor:pointer;border:1.5px solid #e5e7eb;font-size:13.5px;font-weight:500;transition:all 0.15s" class="reason-label">
              <input type="radio" name="close-reason" value="${r}" style="accent-color:#1a6fd4"/> ${r}
            </label>`;
          }).join("")}
        </div>
        <div id="close-other-wrap" style="display:none;margin-bottom:16px">
          <textarea id="close-other-text" placeholder="Describe the reason…" style="width:100%;border:1.5px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-family:'DM Sans',sans-serif;font-size:13.5px;resize:vertical;min-height:70px;outline:none"></textarea>
        </div>
        <div class="confirm-btns">
          <button class="confirm-btn-cancel" onclick="removeModal()">Cancel</button>
          <button class="confirm-btn-confirm" style="background:#16a34a;box-shadow:0 4px 12px rgba(22,163,74,0.3)" onclick="submitClose('${caseId}')">Close Case</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    // Show textarea for "Other"
    overlay.querySelectorAll("input[name='close-reason']").forEach(function(r) {
      r.addEventListener("change", function() {
        document.getElementById("close-other-wrap").style.display =
          this.value === "Other" ? "block" : "none";
        // Highlight selected
        overlay.querySelectorAll(".reason-label").forEach(function(l) {
          l.style.borderColor = "#e5e7eb"; l.style.background = "";
        });
        this.closest(".reason-label").style.borderColor = "#1a6fd4";
        this.closest(".reason-label").style.background = "rgba(26,111,212,0.05)";
      });
    });

    overlay.addEventListener("click", function(e) { if (e.target === overlay) removeModal(); });
  };

  window.submitClose = async function(caseId) {
    const selected = document.querySelector("input[name='close-reason']:checked");
    if (!selected) { alert("Please select a reason."); return; }
    let reason = selected.value;
    if (reason === "Other") {
      const txt = document.getElementById("close-other-text").value.trim();
      if (!txt) { alert("Please describe the reason."); return; }
      reason = txt;
    }
    removeModal();
    const r = await sb.rpc("close_case", { p_case_id: caseId, p_reason: reason });
    if (r.error) { alert("Failed to close: " + r.error.message); return; }
    load();
  };

  // ── Refer modal ───────────────────────────────────────────────
  window.openReferModal = async function(caseId) {
    removeModal();

    // Load org members
    const { data: members } = await sb
      .from("profiles")
      .select("id, full_name")
      .eq("organization_id", orgId)
      .neq("id", myId);

    const overlay = document.createElement("div");
    overlay.id = "case-modal-overlay";
    overlay.className = "confirm-overlay";
    overlay.innerHTML = `
      <div class="confirm-box" style="max-width:440px;text-align:left">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">
          <div class="confirm-icon" style="flex-shrink:0;background:rgba(26,111,212,0.1);color:#1a6fd4">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 014-4h14"/></svg>
          </div>
          <div>
            <div class="confirm-title" style="text-align:left">Refer Case</div>
            <div style="font-size:13px;color:#6b7280">Choose an analyst and reason</div>
          </div>
        </div>

        <label style="font-size:12px;font-weight:700;color:#374151;letter-spacing:0.06em;text-transform:uppercase;display:block;margin-bottom:8px">Refer To</label>
        <select id="refer-to-select" style="width:100%;height:44px;border:1.5px solid #e5e7eb;border-radius:10px;padding:0 12px;font-family:'DM Sans',sans-serif;font-size:14px;margin-bottom:18px;outline:none">
          <option value="">Select analyst…</option>
          ${(members || []).map(function(m) {
            return `<option value="${m.id}|${m.full_name}">${m.full_name}</option>`;
          }).join("")}
        </select>

        <label style="font-size:12px;font-weight:700;color:#374151;letter-spacing:0.06em;text-transform:uppercase;display:block;margin-bottom:8px">Reason</label>
        <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:16px" id="refer-reasons">
          ${REFER_REASONS.map(function(r) {
            return `<label style="display:flex;align-items:center;gap:10px;padding:9px 12px;border-radius:10px;cursor:pointer;border:1.5px solid #e5e7eb;font-size:13.5px;font-weight:500;transition:all 0.15s" class="reason-label">
              <input type="radio" name="refer-reason" value="${r}" style="accent-color:#1a6fd4"/> ${r}
            </label>`;
          }).join("")}
        </div>
        <div id="refer-other-wrap" style="display:none;margin-bottom:16px">
          <textarea id="refer-other-text" placeholder="Describe the reason…" style="width:100%;border:1.5px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-family:'DM Sans',sans-serif;font-size:13.5px;resize:vertical;min-height:70px;outline:none"></textarea>
        </div>
        <div class="confirm-btns">
          <button class="confirm-btn-cancel" onclick="removeModal()">Cancel</button>
          <button class="confirm-btn-confirm" style="background:#1a6fd4;box-shadow:0 4px 12px rgba(26,111,212,0.3)" onclick="submitRefer('${caseId}')">Refer Case</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.querySelectorAll("input[name='refer-reason']").forEach(function(r) {
      r.addEventListener("change", function() {
        document.getElementById("refer-other-wrap").style.display =
          this.value === "Other" ? "block" : "none";
        overlay.querySelectorAll(".reason-label").forEach(function(l) {
          l.style.borderColor = "#e5e7eb"; l.style.background = "";
        });
        this.closest(".reason-label").style.borderColor = "#1a6fd4";
        this.closest(".reason-label").style.background = "rgba(26,111,212,0.05)";
      });
    });

    overlay.addEventListener("click", function(e) { if (e.target === overlay) removeModal(); });
  };

  window.submitRefer = async function(caseId) {
    const sel = document.getElementById("refer-to-select").value;
    if (!sel) { alert("Please select an analyst."); return; }
    const [toId, toName] = sel.split("|");

    const selected = document.querySelector("input[name='refer-reason']:checked");
    if (!selected) { alert("Please select a reason."); return; }
    let reason = selected.value;
    if (reason === "Other") {
      const txt = document.getElementById("refer-other-text").value.trim();
      if (!txt) { alert("Please describe the reason."); return; }
      reason = txt;
    }
    removeModal();
    const r = await sb.rpc("refer_case", {
      p_case_id: caseId, p_referred_to_id: toId,
      p_referred_to_name: toName, p_reason: reason
    });
    if (r.error) { alert("Failed to refer: " + r.error.message); return; }
    load();
  };

  window.removeModal = function() {
    var m = document.getElementById("case-modal-overlay");
    if (m) m.remove();
  };

  // ── Realtime ──────────────────────────────────────────────────
  sb.channel("cases-rt")
    .on("postgres_changes", { event: "*", schema: "public", table: "cases" }, function() {
      load();
    })
    .subscribe();

  load();
});