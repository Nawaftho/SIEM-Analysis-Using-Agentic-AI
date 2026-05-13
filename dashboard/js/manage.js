// js/manage.js — Manager panel: invite, member list, kick, title edit

// ── Custom confirm dialog ─────────────────────────────────────
function showConfirm(title, message, onConfirm) {
  var overlay = document.createElement("div");
  overlay.className = "confirm-overlay";
  overlay.innerHTML = `
    <div class="confirm-box">
      <div class="confirm-icon">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
          <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
          <circle cx="9" cy="7" r="4"/>
          <line x1="18" y1="8" x2="23" y2="13"/>
          <line x1="23" y1="8" x2="18" y2="13"/>
        </svg>
      </div>
      <div class="confirm-title">${title}</div>
      <div class="confirm-msg">${message}</div>
      <div class="confirm-btns">
        <button class="confirm-btn-cancel" id="confirm-cancel">Cancel</button>
        <button class="confirm-btn-confirm" id="confirm-yes">Remove</button>
      </div>
    </div>
  `;
  document.body.appendChild(overlay);

  document.getElementById("confirm-cancel").onclick = function() { overlay.remove(); };
  document.getElementById("confirm-yes").onclick   = function() { overlay.remove(); onConfirm(); };
  overlay.addEventListener("click", function(e) { if (e.target === overlay) overlay.remove(); });
}

function openManagePanel() {
  // Only managers can open this
  if (localStorage.getItem("wd_is_manager") !== "true") return;

  // Remove existing if open
  var existing = document.getElementById("manage-overlay");
  if (existing) { existing.remove(); return; }

  var orgId = localStorage.getItem("wd_org_id");
  if (!orgId) {
    alert("No organization found. Make sure your profile has an organization_id set.");
    return;
  }

  // Build overlay
  var overlay = document.createElement("div");
  overlay.id = "manage-overlay";
  overlay.innerHTML = `
    <div class="mp-backdrop"></div>
    <div class="mp-panel" id="mp-panel">

      <div class="mp-header">
        <div>
          <div class="mp-title">Manage Team</div>
          <div class="mp-sub" id="mp-org-name">Loading…</div>
        </div>
        <button class="mp-close" onclick="closeManagePanel()">✕</button>
      </div>

      <!-- Invite section -->
      <div class="mp-section">
        <div class="mp-section-label">Invite Member</div>
        <div class="mp-invite-row">
          <button class="mp-invite-btn" id="mp-gen-btn" onclick="generateInvite()">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
            </svg>
            Generate Invite Key
          </button>
          <div class="mp-invite-result" id="mp-invite-result" style="display:none">
            <div class="mp-invite-key" id="mp-invite-key"></div>
            <div class="mp-invite-timer" id="mp-invite-timer">60s</div>
            <button class="mp-copy-btn" id="mp-copy-btn" onclick="copyInviteKey()">Copy</button>
          </div>
        </div>
        <div class="mp-invite-hint">Key expires in 60 seconds. Share it with your team member immediately.</div>
      </div>

      <!-- Members section -->
      <div class="mp-section">
        <div class="mp-section-label">Team Members</div>
        <div class="mp-members" id="mp-members">
          <div class="mp-loading">Loading members…</div>
        </div>
      </div>

    </div>
  `;

  document.body.appendChild(overlay);

  // Close on backdrop click
  overlay.querySelector(".mp-backdrop").addEventListener("click", closeManagePanel);

  // Load data
  loadOrgName(orgId);
  loadMembers(orgId);
}

function closeManagePanel() {
  var overlay = document.getElementById("manage-overlay");
  if (overlay) overlay.remove();
  if (window._inviteInterval) { clearInterval(window._inviteInterval); window._inviteInterval = null; }
}

// ── Load org name ─────────────────────────────────────────────
async function loadOrgName(orgId) {
  var r = await window._sb.from("organizations").select("name").eq("id", orgId).maybeSingle();
  var el = document.getElementById("mp-org-name");
  if (el && r.data) el.textContent = r.data.name;
}

// ── Load members ──────────────────────────────────────────────
async function loadMembers(orgId) {
  var container = document.getElementById("mp-members");
  if (!container) return;

  var r = await window._sb.from("profiles")
    .select("id, full_name, email, title, is_manager")
    .eq("organization_id", orgId)
    .order("is_manager", { ascending: false });

  if (r.error || !r.data || !r.data.length) {
    container.innerHTML = '<div class="mp-empty">No members yet. Generate an invite key to add team members.</div>';
    return;
  }

  var myId = (await window._sb.auth.getUser()).data.user?.id;

  container.innerHTML = r.data.map(function(m) {
    var isMe = m.id === myId;
    return `
      <div class="mp-member" id="member-${m.id}">
        <div class="mp-member-avatar">${m.full_name.charAt(0).toUpperCase()}</div>
        <div class="mp-member-info">
          <div class="mp-member-name">
            ${m.full_name}
            ${m.is_manager ? '<span class="mp-manager-badge">Manager</span>' : ''}
            ${isMe ? '<span class="mp-me-badge">You</span>' : ''}
          </div>
          <div class="mp-member-email">${m.email}</div>
        </div>
        <div class="mp-member-actions">
          <input
            class="mp-title-input"
            id="title-${m.id}"
            value="${m.title || ''}"
            placeholder="Set title…"
            onkeydown="if(event.key==='Enter') saveTitle('${m.id}')"
          />
          <button class="mp-save-btn" onclick="saveTitle('${m.id}')">Save</button>
          ${!isMe ? `<button class="mp-kick-btn" onclick="kickMember('${m.id}', '${m.full_name}')">Kick</button>` : ''}
        </div>
      </div>
    `;
  }).join("");
}

// ── Generate invite key ───────────────────────────────────────
async function generateInvite() {
  var orgId = localStorage.getItem("wd_org_id");
  var btn   = document.getElementById("mp-gen-btn");

  // Get current manager id
  var userRes = await window._sb.auth.getUser();
  var managerId = userRes.data.user?.id;

  // Generate key: WD-INV-XXXXXXXX
  var chars  = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  var random = Array.from({length: 8}, function() { return chars[Math.floor(Math.random() * chars.length)]; }).join("");
  var key    = "WD-INV-" + random;

  // Expires 60 seconds from now
  var expiresAt = new Date(Date.now() + 60000).toISOString();

  var r = await window._sb.from("product_keys").insert({
    key_value:       key,
    is_used:         false,
    organization_id: orgId,
    manager_id:      managerId,
    expires_at:      expiresAt
  });

  if (r.error) { alert("Failed to generate key: " + r.error.message); return; }

  // Show key + countdown
  document.getElementById("mp-invite-result").style.display = "flex";
  document.getElementById("mp-invite-key").textContent = key;
  btn.disabled = true;

  var countdown = 60;
  var timerEl = document.getElementById("mp-invite-timer");

  if (window._inviteInterval) clearInterval(window._inviteInterval);

  window._inviteInterval = setInterval(async function() {
    countdown--;
    if (timerEl) timerEl.textContent = countdown + "s";

    if (countdown <= 0) {
      clearInterval(window._inviteInterval);
      window._inviteInterval = null;
      if (timerEl) timerEl.textContent = "Expired";
      document.getElementById("mp-invite-result").style.display = "none";
      btn.disabled = false;
      // Delete expired unused key
      await window._sb.from("product_keys").delete().eq("key_value", key).eq("is_used", false);
      // Reload members in case someone just joined
      loadMembers(orgId);
    }
  }, 1000);
}

// ── Copy key ──────────────────────────────────────────────────
function copyInviteKey() {
  var key = document.getElementById("mp-invite-key").textContent;
  navigator.clipboard.writeText(key).then(function() {
    var btn = document.getElementById("mp-copy-btn");
    btn.textContent = "Copied!";
    setTimeout(function() { btn.textContent = "Copy"; }, 1500);
  });
}

// ── Save title ────────────────────────────────────────────────
async function saveTitle(userId) {
  var input = document.getElementById("title-" + userId);
  if (!input) return;
  var title = input.value.trim();

  var r = await window._sb.rpc("set_member_title", { member_id: userId, new_title: title });
  if (r.error) { alert("Failed to save title: " + r.error.message); return; }

  // If updating own title, update localStorage and topbar
  var userRes = await window._sb.auth.getUser();
  if (userRes.data.user?.id === userId) {
    localStorage.setItem("wd_user_title", title);
    var titleEl = document.getElementById("profile-dropdown-title");
    if (titleEl) titleEl.textContent = title;
  }

  input.style.borderColor = "#16a34a";
  setTimeout(function() { input.style.borderColor = ""; }, 1200);
}

// ── Kick member ───────────────────────────────────────────────
async function kickMember(userId, name) {
  showConfirm(
    "Remove Member",
    "Are you sure you want to remove <strong>" + name + "</strong> from the organization? Their account will be deleted and they can sign up again with a new key.",
    async function() {
      // 1 — Remove from org and delete profile via RPC
      var r = await window._sb.rpc("kick_member", { member_id: userId });
      if (r.error) { alert("Failed to remove member: " + r.error.message); return; }

      // 2 — Animate out of list
      var el = document.getElementById("member-" + userId);
      if (el) {
        el.style.opacity = "0";
        el.style.transform = "translateX(20px)";
        el.style.transition = "all 0.3s ease";
        setTimeout(function() { el.remove(); }, 300);
      }
    }
  );
}