// js/nav.js

function syncProfile() {
  var name      = localStorage.getItem("wd_user_name")  || "Analyst";
  var title     = localStorage.getItem("wd_user_title") || "";
  var isManager = localStorage.getItem("wd_is_manager") === "true";

  var nameEl    = document.getElementById("user-display-name");
  var dropName  = document.getElementById("profile-dropdown-name");
  var dropTitle = document.getElementById("profile-dropdown-title");
  var manageBtn = document.getElementById("profile-dropdown-manage");

  if (nameEl)    nameEl.textContent   = name;
  if (dropName)  dropName.textContent  = name;
  if (dropTitle) dropTitle.textContent = title;
  if (manageBtn) manageBtn.style.display = isManager ? "flex" : "none";
}

document.addEventListener("supabase:ready", syncProfile);

document.addEventListener("DOMContentLoaded", function() {

  // ── Active nav ──────────────────────────────────────────────
  // Works on both Live Server (file.html) and Nginx (clean URLs)
  var path = location.pathname;
  var page = path.split("/").pop(); // "dashboard.html" or "dashboard" or ""

  document.querySelectorAll(".nav-item").forEach(function(a) {
    var href = a.getAttribute("href") || "";
    var hrefPage = href.split("/").pop(); // strip leading /
    // Match: dashboard.html == dashboard.html OR dashboard == dashboard
    var match = (hrefPage && page && (
      hrefPage === page ||
      hrefPage.replace(".html","") === page ||
      hrefPage === page.replace(".html","")
    ));
    a.classList.toggle("active", match);
  });

  syncProfile();

  // ── Dropdown toggle ─────────────────────────────────────────
  var pill     = document.getElementById("profile-pill");
  var dropdown = document.getElementById("profile-dropdown");
  if (!pill || !dropdown) return;

  pill.addEventListener("click", function(e) {
    e.stopPropagation();
    dropdown.classList.toggle("open");
  });

  document.addEventListener("click", function() {
    dropdown.classList.remove("open");
  });

  dropdown.addEventListener("click", function(e) {
    e.stopPropagation();
  });
});