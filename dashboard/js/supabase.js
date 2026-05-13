// js/supabase.js
// Depends on: <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2">
// loaded in the HTML page before this script

var SB_URL = "";
var SB_KEY = "";

window._sb = null;

function setTopbarName() {
  var el = document.getElementById("user-display-name");
  if (el) el.textContent = localStorage.getItem("wd_user_name") || "Analyst";
}

function setTopbarDate() {
  var el = document.getElementById("topbar-date");
  if (!el) return;
  var d = new Date();
  el.textContent = String(d.getDate()).padStart(2,"0") + "." +
    String(d.getMonth()+1).padStart(2,"0") + "." + d.getFullYear();
}

async function doLogout() {
  try {
    if (window._sb) await window._sb.auth.signOut();
  } catch(e) {}
  localStorage.removeItem("wd_user_name");
  localStorage.removeItem("wd_session");
  sessionStorage.setItem("just_logged_out", "1");
  window.location.href = "login.html";
}

async function initDashboardSupabase() {
  try {
    if (!window.supabase || !window.supabase.createClient) {
      window.location.href = "login.html";
      return;
    }

    window._sb = window.supabase.createClient(SB_URL, SB_KEY);

    var r = await window._sb.auth.getSession();

    if (!r.data || !r.data.session) {
      window.location.href = "login.html";
      return;
    }

    var user = r.data.session.user;

    try {
      var pr = await window._sb.from("profiles")
        .select("full_name, title, is_manager, organization_id")
        .eq("id", user.id)
        .maybeSingle();

      if (pr.data && !pr.error) {
        if (pr.data.full_name)       localStorage.setItem("wd_user_name",   pr.data.full_name);
        if (pr.data.title)           localStorage.setItem("wd_user_title",  pr.data.title);
        if (pr.data.organization_id) localStorage.setItem("wd_org_id",      pr.data.organization_id);
        localStorage.setItem("wd_is_manager", pr.data.is_manager === true ? "true" : "false");
      }
    } catch(profileErr) {
      console.warn("[WD] profile fetch failed, using cached values:", profileErr.message);
    }

    // Always use cached name as fallback
    if (!localStorage.getItem("wd_user_name")) {
      var name = (user.user_metadata && user.user_metadata.full_name)
        ? user.user_metadata.full_name
        : user.email.split("@")[0];
      localStorage.setItem("wd_user_name", name);
    }

    // Check every 30 seconds if user was kicked (profile deleted)
    async function checkIfKicked() {
      try {
        var s = await window._sb.auth.getSession();
        if (!s.data || !s.data.session) return;

        var pr = await window._sb
          .from("profiles")
          .select("id")
          .eq("id", s.data.session.user.id)
          .maybeSingle();

        // Only redirect if: no error AND data is explicitly null
        // If there's an RLS/network error, pr.error will be set — ignore it
        if (!pr.error && pr.data === null) {
          localStorage.removeItem("wd_user_name");
          localStorage.removeItem("wd_user_title");
          localStorage.removeItem("wd_is_manager");
          localStorage.removeItem("wd_org_id");
          window.location.href = "login.html";
        }
      } catch(e) {
        // Network error or RLS issue — do not log out, just skip this check
        console.warn("[WD] kick check skipped:", e.message);
      }
    }

    // Only check after 8 seconds so page settles first
    setTimeout(function() {
      setInterval(checkIfKicked, 30000);
    }, 8000);

    setTopbarName();
    setTopbarDate();

    // Directly show manage button — no event needed
    var manageBtn = document.getElementById("profile-dropdown-manage");
    var dropTitle = document.getElementById("profile-dropdown-title");
    var isManager = pr.data && pr.data.is_manager === true;

    if (manageBtn) {
      manageBtn.style.display = isManager ? "flex" : "none";
      manageBtn.style.removeProperty("color"); // clear inline color so CSS applies
    }
    if (dropTitle && pr.data && pr.data.title) {
      dropTitle.textContent = pr.data.title;
    }

    document.dispatchEvent(new Event("supabase:ready"));

  } catch(err) {
    console.error("Auth error:", err);
    window.location.href = "login.html";
  }
}

setTopbarName();
setTopbarDate();
initDashboardSupabase();

/* ── Shared helpers ──────────────────────────────────── */
function fmt(n) { return new Intl.NumberFormat("en-US").format(n); }

function timeAgo(ts) {
  var s = Math.floor((Date.now() - new Date(ts)) / 1000);
  if (s < 60)    return s + "s ago";
  if (s < 3600)  return Math.floor(s/60) + " min ago";
  if (s < 86400) return Math.floor(s/3600) + " hours ago";
  return Math.floor(s/86400) + " days ago";
}

function formatTs(ts) {
  if (!ts) return "—";
  var d = new Date(ts);
  return d.toLocaleDateString("en-GB",{day:"2-digit",month:"short"}) +
    " " + d.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
}

function shortId(id) { return id ? id.substring(0,8).toUpperCase() : "—"; }

function priorityBadge(level) {
  if (!level) return "—";
  var cls = {CRITICAL:"critical",HIGH:"high",MEDIUM:"medium",LOW:"low"}[level]||"low";
  return '<span class="badge badge-'+cls+'">'+level+'</span>';
}

function resultBadge(isTP) {
  return isTP
    ? '<span class="badge badge-tp">True Positive</span>'
    : '<span class="badge badge-fp">False Positive</span>';
}

function confBadge(c) {
  if (!c) return "—";
  return '<span class="badge badge-conf-'+c+'">'+c.toUpperCase()+'</span>';
}

function mlScoreColor(p) {
  if (p===null||p===undefined) return "—";
  var color = p>=0.8?"#dc2626":p>=0.6?"#ca8a04":"#16a34a";
  return '<span class="cell-score" style="color:'+color+'">'+(p*100).toFixed(1)+'%</span>';
}