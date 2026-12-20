// =====================================================================
// main.js - shared helpers used by every page:
// API calls (fetch), formatting, icons, navbar/footer, toasts, event cards, admin shortcut.
// =====================================================================

const API_BASE = (window.EVENTRA_API_BASE || "").replace(/\/$/, "");
export const ADMIN_TOKEN_KEY = "eventraAdminToken";
export const USER_EMAIL_KEY = "eventraUserEmail";
export const PAKISTAN_CITIES = ["Karachi", "Lahore", "Islamabad", "Rawalpindi", "Faisalabad", "Multan", "Hyderabad", "Peshawar"];
export const EVENT_CATEGORIES = ["Cricket Stadium", "Football Stadium", "Cinema", "Concert Venue", "Seminar Auditorium", "Festival Ground"];

/* ---------------------------------------------------------------- API */

// Sends a JSON request to the backend. Throws an Error with a readable message on failure.
export async function apiRequest(method, path, body, token) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = "Bearer " + token;

  let response;
  try {
    response = await fetch(API_BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (networkError) {
    const error = new Error("Cannot reach the EVENTRA backend. Please make sure it is running (dotnet run in the Backend folder).");
    error.status = 0;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch (parseError) {
    data = null;
  }
  if (!response.ok) {
    const error = new Error((data && data.error) || "Request failed with status " + response.status);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const apiGet = (path, token) => apiRequest("GET", path, undefined, token);

/* ------------------------------------------------------------ formatting */

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export const formatPrice = (amount) => "Rs " + Math.round(Number(amount) || 0).toLocaleString("en-US");

export function formatDate(dateText) {
  const date = new Date(dateText + "T00:00:00");
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export function formatTime(timeText) {
  const [hours, minutes] = timeText.split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return ((hours + 11) % 12 + 1) + ":" + String(minutes).padStart(2, "0") + " " + suffix;
}

export const getQueryParam = (name) => new URLSearchParams(window.location.search).get(name) || "";

/* ----------------------------------------------------------------- icons */

const ICON_PATHS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M12 21s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  ticket: '<path d="M3 9V7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6z"/><path d="M13 5v14" stroke-dasharray="2 3"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  seat: '<path d="M6 11V6a3 3 0 0 1 3-3h6a3 3 0 0 1 3 3v5"/><path d="M4 11h16v5H4zM7 16v4M17 16v4"/>',
  cricket: '<path d="m15 3 6 6-10 10-3-1-1-3z"/><path d="M4 20l4-4"/><circle cx="6" cy="6" r="2"/>',
  football: '<circle cx="12" cy="12" r="9"/><path d="m12 8 3 2-1 4h-4l-1-4z"/><path d="M12 3v5M15 10l5-2M14 14l3 5M10 14l-3 5M9 10 4 8"/>',
  cinema: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  concert: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  seminar: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"/>',
  festival: '<path d="M3 20 12 4l9 16z"/><path d="M12 4v16M9 20l3-6 3 6"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  cube: '<path d="M12 3 4 7v10l8 4 8-4V7z"/><path d="M4 7l8 4 8-4M12 11v10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  chart: '<path d="M4 20V4M4 20h16M8 16v-5M12 16V8M16 16v-3"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v5M12 18v.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14-4L4 9M4 4v5h5M4 13a8 8 0 0 0 14 4l2-2M20 20v-5h-5"/>',
};

export function icon(name, size) {
  const style = size ? ' style="width:' + size + 'px;height:' + size + 'px"' : "";
  return '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"' + style + ' aria-hidden="true">' + (ICON_PATHS[name] || "") + "</svg>";
}

const CATEGORY_ICON = { "Cricket Stadium": "cricket", "Football Stadium": "football", Cinema: "cinema", "Concert Venue": "concert", "Seminar Auditorium": "seminar", "Festival Ground": "festival" };
export const categoryIcon = (category, size) => icon(CATEGORY_ICON[category] || "ticket", size);
export const venueTypeIcon = (type, size) => icon(type in ICON_PATHS ? type : "ticket", size);

/* ------------------------------------------------------- page chrome */

const LOGO_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h16M4 16h16M8 4v16"/></svg>';

export function renderChrome(activePage) {
  const links = [["index.html", "Home", "home"], ["events.html", "Events", "events"], ["index.html#venues", "Venues", "venues"], ["my-bookings.html", "My Bookings", "bookings"]];
  const header = document.getElementById("site-header");
  if (header) {
    header.className = "site-header";
    header.innerHTML =
      '<div class="container nav"><a class="logo" href="index.html" aria-label="EVENTRA home"><span class="logo-mark">' + LOGO_SVG + "</span>EVENTRA</a>" +
      '<button class="menu-toggle" id="menuToggle" aria-label="Open menu">' + icon("menu", 22) + "</button>" +
      '<nav class="nav-links" id="navLinks">' +
      links.map((l) => '<a href="' + l[0] + '" class="' + (l[2] === activePage ? "active" : "") + '">' + l[1] + "</a>").join("") +
      "</nav></div>";
    document.getElementById("menuToggle").addEventListener("click", () => document.getElementById("navLinks").classList.toggle("open"));
  }
  const footer = document.getElementById("site-footer");
  if (footer) {
    footer.className = "site-footer";
    footer.innerHTML =
      '<div class="container"><div class="footer-grid"><div><a class="logo" href="index.html"><span class="logo-mark">' + LOGO_SVG + "</span>EVENTRA</a>" +
      '<p class="muted" style="margin-top:.8rem;max-width:36ch">Discover Events. Explore in 3D. Book Your Experience. Smart event discovery and 3D seat booking for Pakistan.</p></div>' +
      '<div><h4>Explore</h4><a href="events.html">All events</a><a href="events.html?category=Cricket%20Stadium">Cricket</a><a href="events.html?category=Concert%20Venue">Concerts</a><a href="events.html?category=Cinema">Cinema</a></div>' +
      '<div><h4>Your tickets</h4><a href="my-bookings.html">My Bookings</a><a href="events.html">Book a seat</a></div></div>' +
      '<p class="copyright">EVENTRA - university project. Cities: Karachi, Lahore, Islamabad, Rawalpindi, Faisalabad, Multan, Hyderabad, Peshawar.</p></div>';
  }
  if (!document.getElementById("toastArea")) {
    const area = document.createElement("div");
    area.id = "toastArea";
    area.className = "toast-area";
    area.setAttribute("aria-live", "polite");
    document.body.appendChild(area);
  }
  setupAdminShortcut();
}

export function showToast(message, kind) {
  const area = document.getElementById("toastArea");
  if (!area) return;
  const toast = document.createElement("div");
  toast.className = "toast" + (kind === "error" ? " error" : "");
  toast.textContent = message;
  area.appendChild(toast);
  setTimeout(() => toast.remove(), 4500);
}

export const loadingHtml = (message) => '<div class="state"><div class="spinner"></div>' + escapeHtml(message || "Loading...") + "</div>";
export const emptyHtml = (message) => '<div class="state">' + icon("search") + "<div>" + escapeHtml(message) + "</div></div>";
export const errorHtml = (message) => '<div class="state error">' + icon("alert") + "<div>" + escapeHtml(message) + "</div></div>";

/* -------------------------------------------------------- event card */

export function eventCardHtml(ev, delayIndex) {
  const left = ev.isPast ? "Completed" : ev.availableSeats > 0 ? ev.availableSeats.toLocaleString("en-US") + " seats left" : "Sold out";
  return (
    '<a class="event-card" style="animation-delay:' + (delayIndex || 0) * 60 + 'ms" href="event-details.html?id=' + encodeURIComponent(ev.id) + '">' +
    '<div class="event-card-image"><img loading="lazy" src="' + escapeHtml(ev.image) + '" alt="' + escapeHtml(ev.title) + '">' +
    '<span class="badge">' + categoryIcon(ev.category) + escapeHtml(ev.category) + "</span>" +
    (ev.featured ? '<span class="badge featured">Featured</span>' : "") + "</div>" +
    '<div class="event-card-body"><h3>' + escapeHtml(ev.title) + "</h3>" +
    '<div class="meta"><span>' + icon("calendar") + formatDate(ev.date) + "</span><span>" + icon("clock") + formatTime(ev.time) + "</span></div>" +
    '<div class="meta"><span>' + icon("pin") + escapeHtml(ev.venueName) + ", " + escapeHtml(ev.city) + "</span></div>" +
    '<div class="card-foot"><span class="price">From ' + formatPrice(ev.minPrice) + '</span><span class="seats-left">' + left + "</span></div></div></a>"
  );
}

/* ----------------------------------------------- hidden admin shortcut */

// Ctrl + Shift + A opens the admin login. There is no public link to the admin page.
export function setupAdminShortcut() {
  document.addEventListener("keydown", (event) => {
    if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === "a") {
      event.preventDefault();
      openAdminLogin();
    }
  });
}

export function openAdminLogin(onSuccess) {
  if (document.getElementById("adminLoginModal")) return;
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.id = "adminLoginModal";
  backdrop.innerHTML =
    '<form class="modal" id="adminLoginForm"><h3>' + icon("shield") + " Admin login</h3><p class=\"muted\" style=\"margin-bottom:1rem\">Authorised staff only.</p>" +
    '<div class="field"><label for="adminUser">Username</label><input id="adminUser" autocomplete="username" required></div>' +
    '<div class="field"><label for="adminPass">Password</label><input id="adminPass" type="password" autocomplete="current-password" required></div>' +
    '<div class="form-error" id="adminLoginError" role="alert"></div>' +
    '<div class="modal-actions"><button type="button" class="btn ghost" id="adminCancel">Cancel</button><button class="btn primary" id="adminSubmit">Sign in</button></div></form>';
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  document.getElementById("adminUser").focus();
  document.getElementById("adminCancel").addEventListener("click", close);
  document.addEventListener("keydown", function escapeClose(e) {
    if (e.key === "Escape") { close(); document.removeEventListener("keydown", escapeClose); }
  });
  document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const submit = document.getElementById("adminSubmit");
    const errorBox = document.getElementById("adminLoginError");
    submit.disabled = true;
    errorBox.textContent = "";
    try {
      const result = await apiRequest("POST", "/api/admin/login", { username: document.getElementById("adminUser").value, password: document.getElementById("adminPass").value });
      sessionStorage.setItem(ADMIN_TOKEN_KEY, result.token);
      close();
      if (onSuccess) onSuccess();
      else window.location.href = "admin.html";
    } catch (error) {
      errorBox.textContent = error.message;
      submit.disabled = false;
    }
  });
}

/* ------------------------------------------------------------- modal */

// Small confirm dialog. Returns a promise that resolves to true or false.
export function confirmDialog(title, message, confirmLabel) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = '<div class="modal"><h3>' + escapeHtml(title) + '</h3><p class="muted">' + escapeHtml(message) + '</p><div class="modal-actions"><button class="btn ghost" data-answer="no">Keep it</button><button class="btn primary" data-answer="yes">' + escapeHtml(confirmLabel || "Confirm") + "</button></div></div>";
    backdrop.addEventListener("click", (e) => {
      const answer = e.target.getAttribute && e.target.getAttribute("data-answer");
      if (answer) { backdrop.remove(); resolve(answer === "yes"); }
    });
    document.body.appendChild(backdrop);
  });
}
