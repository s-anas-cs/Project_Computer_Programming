// admin.js - admin dashboard. Every action calls a protected /api/admin/* endpoint with the Bearer token.
// The password is never stored here: login happens on the server (POST /api/admin/login).
import { apiRequest, apiGet, renderChrome, openAdminLogin, showToast, confirmDialog, escapeHtml, formatPrice, formatDate, formatTime, icon, loadingHtml, errorHtml, emptyHtml, ADMIN_TOKEN_KEY, EVENT_CATEGORIES } from "./main.js";

renderChrome("admin");

const main = document.getElementById("adminMain");
const gate = document.getElementById("adminGate");
const token = sessionStorage.getItem(ADMIN_TOKEN_KEY);
let venues = [];

// Calls the backend with the admin token. A 401 answer means the session ended.
async function adminApi(method, path, body) {
  try {
    return await apiRequest(method, path, body, sessionStorage.getItem(ADMIN_TOKEN_KEY));
  } catch (error) {
    if (error.status === 401) {
      sessionStorage.removeItem(ADMIN_TOKEN_KEY);
      showGate("Your admin session ended. Please sign in again.");
    }
    throw error;
  }
}

function showGate(text) {
  document.getElementById("adminShell").classList.add("hidden");
  gate.classList.remove("hidden");
  gate.innerHTML = '<div class="state">' + icon("shield") + "<div>" + escapeHtml(text) + '</div><p class="muted" style="margin-top:.6rem">Press Ctrl + Shift + A to sign in.</p></div>';
  openAdminLogin(() => window.location.reload());
}

/* ---------- small modal helper ---------- */
function openModal(html) {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.innerHTML = '<div class="modal wide">' + html + "</div>";
  backdrop.addEventListener("mousedown", (e) => { if (e.target === backdrop) backdrop.remove(); });
  document.body.appendChild(backdrop);
  return backdrop;
}

const tableHtml = (headers, rows) => '<div class="table-wrap"><table class="data"><thead><tr>' + headers.map((h) => "<th>" + h + "</th>").join("") + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";

/* ---------- dashboard ---------- */
async function renderDashboard() {
  main.innerHTML = "<section><h2>Dashboard</h2>" + loadingHtml() + "</section>";
  try {
    const d = await adminApi("GET", "/api/admin/dashboard");
    const stat = (value, label) => '<div class="stat"><strong>' + value + "</strong><span>" + label + "</span></div>";
    main.innerHTML =
      "<section><h2>Dashboard</h2><div class=\"stat-grid\">" +
      stat(d.totalEvents, "Total events (" + d.upcomingEvents + " upcoming)") + stat(d.totalVenues, "Venues") + stat(d.totalBookings, "Total bookings") +
      stat(d.confirmedBookings, "Confirmed bookings") + stat(d.cancelledBookings, "Cancelled bookings") + stat(d.totalSeats.toLocaleString("en-US"), "Total seats (all events)") +
      stat(d.availableSeats.toLocaleString("en-US"), "Available seats") + stat(d.bookedSeats, "Booked seats") + stat(d.reservedSeats, "Currently held seats") + stat(d.blockedSeats, "Blocked seats") +
      stat(formatPrice(d.revenue), "Revenue (confirmed)") + "</div></section>";
  } catch (error) {
    main.innerHTML = "<section><h2>Dashboard</h2>" + errorHtml(error.message) + "</section>";
  }
}

/* ---------- sales reports ---------- */
async function renderReports() {
  main.innerHTML = "<section><h2>Sales reports</h2>" + loadingHtml() + "</section>";
  try {
    const d = await adminApi("GET", "/api/admin/dashboard");
    const bars = (rows, labelKey) => {
      const max = Math.max(1, ...rows.map((r) => r.revenue));
      return rows.length ? rows.map((r) => '<div class="bar-row"><span>' + escapeHtml(r[labelKey]) + '</span><div class="bar"><div style="width:' + (r.revenue / max) * 100 + '%"></div></div><strong>' + formatPrice(r.revenue) + "</strong></div>").join("") : emptyHtml("No confirmed sales yet.");
    };
    main.innerHTML = "<section><h2>Sales reports</h2><div class=\"stat-grid\"><div class=\"stat\"><strong>" + formatPrice(d.revenue) + "</strong><span>Total revenue</span></div><div class=\"stat\"><strong>" + d.confirmedBookings + "</strong><span>Confirmed bookings</span></div></div>" +
      '<div class="panel"><h3>Revenue by event</h3>' + bars(d.revenueByEvent, "title") + '</div><div class="panel"><h3>Revenue by category</h3>' + bars(d.revenueByCategory, "category") + "</div></section>";
  } catch (error) {
    main.innerHTML = "<section><h2>Sales reports</h2>" + errorHtml(error.message) + "</section>";
  }
}

/* ---------- events ---------- */
async function renderEvents() {
  main.innerHTML = "<section><h2>Events</h2>" + loadingHtml() + "</section>";
  try {
    [venues] = await Promise.all([apiGet("/api/venues")]);
    const events = await apiGet("/api/events?includePast=true&sort=date-desc");
    main.innerHTML =
      '<section><div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap"><h2>Events</h2><button class="btn primary" id="addEventBtn">' + icon("plus") + 'Add event</button></div>' +
      '<div class="toolbar"><input id="evSearch" type="search" placeholder="Search events"><select id="evCategory"><option value="">All categories</option>' + EVENT_CATEGORIES.map((c) => "<option>" + c + "</option>").join("") + '</select></div><div id="evTable"></div></section>';
    const draw = () => {
      const q = document.getElementById("evSearch").value.toLowerCase();
      const category = document.getElementById("evCategory").value;
      const rows = events.filter((e) => (!q || (e.title + e.venueName + e.city).toLowerCase().includes(q)) && (!category || e.category === category)).map((e) =>
        "<tr><td>" + escapeHtml(e.id) + "</td><td><strong>" + escapeHtml(e.title) + "</strong><br><span class=\"muted\">" + escapeHtml(e.category) + "</span></td><td>" + escapeHtml(e.venueName) + ", " + escapeHtml(e.city) + "</td><td>" + formatDate(e.date) + " " + formatTime(e.time) + (e.isPast ? ' <span class="chip Expired">past</span>' : "") + "</td><td>" + formatPrice(e.minPrice) + "</td><td>" + e.availableSeats + " / " + e.totalSeats +
        '</td><td style="white-space:nowrap"><button class="btn small ghost" data-edit="' + e.id + '">' + icon("edit") + 'Edit</button> <button class="btn small danger" data-delete="' + e.id + '">' + icon("trash") + "Delete</button></td></tr>");
      document.getElementById("evTable").innerHTML = rows.length ? tableHtml(["ID", "Event", "Venue", "When", "From", "Seats free", "Actions"], rows) : emptyHtml("No events found.");
    };
    draw();
    document.getElementById("evSearch").addEventListener("input", draw);
    document.getElementById("evCategory").addEventListener("change", draw);
    document.getElementById("addEventBtn").addEventListener("click", () => openEventForm(null));
    document.getElementById("evTable").addEventListener("click", async (event) => {
      const edit = event.target.closest("[data-edit]");
      const del = event.target.closest("[data-delete]");
      if (edit) openEventForm(events.find((e) => e.id === edit.getAttribute("data-edit")));
      if (del) {
        const id = del.getAttribute("data-delete");
        if (!(await confirmDialog("Delete event " + id + "?", "This permanently removes the event. Events with active bookings cannot be deleted.", "Delete"))) return;
        try {
          await adminApi("DELETE", "/api/admin/events/" + id);
          showToast("Event deleted.");
          renderEvents();
        } catch (error) {
          showToast(error.message, "error");
        }
      }
    });
  } catch (error) {
    main.innerHTML = "<section><h2>Events</h2>" + errorHtml(error.message) + "</section>";
  }
}

function openEventForm(ev) {
  const modal = openModal(
    "<h3>" + (ev ? "Edit event " + ev.id : "Add event") + '</h3><form id="eventForm" novalidate>' +
    '<div class="field"><label>Title</label><input name="title" required maxlength="120" value="' + escapeHtml(ev ? ev.title : "") + '"></div>' +
    '<div class="field"><label>Description</label><textarea name="description" rows="3" maxlength="1000">' + escapeHtml(ev ? ev.description : "") + "</textarea></div>" +
    '<div class="field-row"><div class="field"><label>Venue</label><select name="venueId">' + venues.map((v) => '<option value="' + v.id + '">' + escapeHtml(v.name + " (" + v.city + ", " + v.type + ")") + "</option>").join("") + "</select></div>" +
    '<div class="field"><label>Date</label><input name="date" type="date" required value="' + (ev ? ev.date : "") + '"></div><div class="field"><label>Time</label><input name="time" type="time" required value="' + (ev ? ev.time : "19:00") + '"></div></div>' +
    '<div class="field"><label>Ticket prices (Rs) for this venue</label><div class="field-row" id="priceInputs"></div></div>' +
    '<label class="check"><input type="checkbox" name="featured"' + (ev && ev.featured ? " checked" : "") + '> Featured on the home page</label>' +
    '<div class="form-error" id="eventFormError" role="alert"></div><div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">' + (ev ? "Save changes" : "Create event") + "</button></div></form>"
  );
  const form = modal.querySelector("#eventForm");
  const venueSelect = form.elements.venueId;
  if (ev) venueSelect.value = ev.venueId;
  const drawPrices = () => {
    const venue = venues.find((v) => v.id === venueSelect.value);
    document.getElementById("priceInputs").innerHTML = venue.categories.map((c) => '<div class="field" style="margin:0"><label>' + c + '</label><input type="number" min="1" max="1000000" data-price="' + c + '" value="' + (ev && ev.prices[c] ? ev.prices[c] : "") + '" required></div>').join("");
  };
  venueSelect.addEventListener("change", drawPrices);
  drawPrices();
  modal.querySelector("[data-close]").addEventListener("click", () => modal.remove());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const prices = {};
    modal.querySelectorAll("[data-price]").forEach((input) => (prices[input.getAttribute("data-price")] = Number(input.value)));
    const body = { title: form.elements.title.value, description: form.elements.description.value, venueId: venueSelect.value, date: form.elements.date.value, time: form.elements.time.value, prices, featured: form.elements.featured.checked };
    try {
      await adminApi(ev ? "PUT" : "POST", ev ? "/api/admin/events/" + ev.id : "/api/admin/events", body);
      modal.remove();
      showToast(ev ? "Event updated." : "Event created.");
      renderEvents();
    } catch (error) {
      document.getElementById("eventFormError").textContent = error.message;
    }
  });
}

/* ---------- venues ---------- */
async function renderVenues() {
  main.innerHTML = "<section><h2>Venues</h2>" + loadingHtml() + "</section>";
  try {
    venues = await apiGet("/api/venues");
    const rows = venues.map((v) => "<tr><td>" + v.id + "</td><td><strong>" + escapeHtml(v.name) + '</strong><br><span class="muted">' + escapeHtml(v.code) + " - " + escapeHtml(v.type) + "</span></td><td>" + escapeHtml(v.city) + "<br><span class=\"muted\">" + escapeHtml(v.address) + "</span></td><td>" + v.totalSeats + "</td><td>" + v.eventCount +
      '</td><td style="white-space:nowrap"><button class="btn small ghost" data-vedit="' + v.id + '">Edit</button> <button class="btn small danger" data-vdelete="' + v.id + '">Delete</button></td></tr>');
    main.innerHTML = '<section><div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap"><h2>Venues</h2><button class="btn primary" id="addVenueBtn">' + icon("plus") + "Add venue</button></div><div class=\"toolbar\"></div>" + tableHtml(["ID", "Venue", "Location", "Seats", "Events", "Actions"], rows) + "</section>";
    document.getElementById("addVenueBtn").addEventListener("click", () => openVenueForm(null));
    main.addEventListener("click", venueClick);
  } catch (error) {
    main.innerHTML = "<section><h2>Venues</h2>" + errorHtml(error.message) + "</section>";
  }
}

async function venueClick(event) {
  const edit = event.target.closest("[data-vedit]");
  const del = event.target.closest("[data-vdelete]");
  if (edit) openVenueForm(venues.find((v) => v.id === edit.getAttribute("data-vedit")));
  if (del) {
    const id = del.getAttribute("data-vdelete");
    if (!(await confirmDialog("Delete venue " + id + "?", "Venues used by events cannot be deleted.", "Delete"))) return;
    try {
      await adminApi("DELETE", "/api/admin/venues/" + id);
      showToast("Venue deleted.");
      renderVenues();
    } catch (error) {
      showToast(error.message, "error");
    }
  }
}

function openVenueForm(venue) {
  const field = (label, name, value, type) => '<div class="field"><label>' + label + '</label><input name="' + name + '" type="' + (type || "text") + '" step="any" required value="' + escapeHtml(value) + '"></div>';
  const types = ["cricket", "football", "cinema", "concert", "seminar", "festival"];
  const modal = openModal(
    "<h3>" + (venue ? "Edit venue " + venue.id : "Add venue") + '</h3><p class="muted" style="font-size:.85rem;margin-bottom:.8rem">' + (venue ? "The seat layout and code stay unchanged because seat ids depend on them." : "A new venue copies the 3D seat layout of an existing venue of the same type.") + '</p><form id="venueForm" novalidate>' +
    field("Name", "name", venue ? venue.name : "") + '<div class="field-row">' + field("City", "city", venue ? venue.city : "") + field("Address", "address", venue ? venue.address : "") + "</div>" +
    '<div class="field-row">' + field("Latitude", "latitude", venue ? venue.latitude : "", "number") + field("Longitude", "longitude", venue ? venue.longitude : "", "number") + "</div>" +
    (venue ? "" : '<div class="field-row"><div class="field"><label>Type</label><select name="type">' + types.map((t) => "<option>" + t + "</option>").join("") + "</select></div>" + field("Code (3-6 letters/digits)", "code", "") + "</div>") +
    '<div class="field"><label>Description</label><textarea name="description" rows="2">' + escapeHtml(venue ? venue.description : "") + '</textarea></div><div class="form-error" id="venueFormError" role="alert"></div>' +
    '<div class="modal-actions"><button type="button" class="btn ghost" data-close>Cancel</button><button class="btn primary">Save</button></div></form>'
  );
  modal.querySelector("[data-close]").addEventListener("click", () => modal.remove());
  modal.querySelector("#venueForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target.elements;
    const body = { name: f.name.value, city: f.city.value, address: f.address.value, latitude: Number(f.latitude.value), longitude: Number(f.longitude.value), description: f.description.value };
    if (!venue) { body.type = f.type.value; body.code = f.code.value; }
    try {
      await adminApi(venue ? "PUT" : "POST", venue ? "/api/admin/venues/" + venue.id : "/api/admin/venues", body);
      modal.remove();
      showToast("Venue saved.");
      renderVenues();
    } catch (error) {
      document.getElementById("venueFormError").textContent = error.message;
    }
  });
}

/* ---------- seat management ---------- */
async function renderSeats() {
  main.innerHTML = "<section><h2>Seat management</h2>" + loadingHtml() + "</section>";
  try {
    const events = await apiGet("/api/events?includePast=false&sort=date-asc");
    main.innerHTML = '<section><h2>Seat management</h2><p class="muted">Block seats that must not be sold (for example broken seats or press seats). Booked seats are freed by cancelling their booking.</p><div class="toolbar"><select id="seatEvent">' +
      events.map((e) => '<option value="' + e.id + '" data-venue="' + e.venueId + '">' + escapeHtml(e.id + " - " + e.title) + "</option>").join("") +
      '</select><select id="seatSection"></select><select id="seatStatus"><option value="">Any status</option><option>available</option><option>reserved</option><option>booked</option><option>blocked</option></select><input id="seatSearch" type="search" placeholder="Row or seat id"></div><div id="seatTable"></div></section>';
    if (!events.length) return (document.getElementById("seatTable").innerHTML = emptyHtml("No upcoming events."));
    let seats = [];
    const eventSelect = document.getElementById("seatEvent");
    const sectionSelect = document.getElementById("seatSection");
    const draw = () => {
      const q = document.getElementById("seatSearch").value.trim().toLowerCase();
      const status = document.getElementById("seatStatus").value;
      const list = seats.filter((s) => (!sectionSelect.value || s.section === sectionSelect.value) && (!status || s.status === status) && (!q || s.id.toLowerCase().includes(q)));
      const counts = ["available", "reserved", "booked", "blocked"].map((st) => st + ": " + seats.filter((s) => s.status === st).length).join(" | ");
      document.getElementById("seatTable").innerHTML = '<p class="muted" style="margin-bottom:.6rem">' + counts + " - showing " + Math.min(list.length, 150) + " of " + list.length + " matching seats</p>" +
        tableHtml(["Seat id", "Section", "Row", "Seat", "Category", "Price", "Status", "Action"], list.slice(0, 150).map((s) =>
          "<tr><td>" + escapeHtml(s.id) + "</td><td>" + escapeHtml(s.sectionName) + "</td><td>" + s.row + "</td><td>" + s.number + "</td><td>" + escapeHtml(s.category) + "</td><td>" + formatPrice(s.price) + '</td><td><span class="chip">' + s.status + "</span></td><td>" +
          (s.status === "available" ? '<button class="btn small danger" data-seat="' + escapeHtml(s.id) + '" data-to="blocked">Block</button>' : s.status === "blocked" ? '<button class="btn small" data-seat="' + escapeHtml(s.id) + '" data-to="available">Unblock</button>' : '<span class="muted">via booking</span>') + "</td></tr>"));
    };
    const load = async () => {
      document.getElementById("seatTable").innerHTML = loadingHtml("Loading seats...");
      const venueId = eventSelect.selectedOptions[0].getAttribute("data-venue");
      const data = await apiGet("/api/venues/" + venueId + "/seats?eventId=" + eventSelect.value);
      seats = data.seats;
      sectionSelect.innerHTML = '<option value="">All sections</option>' + data.venue.layout.sections.map((s) => '<option value="' + s.code + '">' + escapeHtml(s.code + " - " + s.name) + "</option>").join("");
      draw();
    };
    eventSelect.addEventListener("change", () => load().catch((e) => showToast(e.message, "error")));
    [sectionSelect, document.getElementById("seatStatus")].forEach((el) => el.addEventListener("change", draw));
    document.getElementById("seatSearch").addEventListener("input", draw);
    document.getElementById("seatTable").addEventListener("click", async (event) => {
      const button = event.target.closest("[data-seat]");
      if (!button) return;
      try {
        await adminApi("PUT", "/api/admin/seats/" + encodeURIComponent(button.getAttribute("data-seat")), { eventId: eventSelect.value, status: button.getAttribute("data-to") });
        showToast("Seat updated.");
        await load();
      } catch (error) {
        showToast(error.message, "error");
      }
    });
    await load();
  } catch (error) {
    main.innerHTML = "<section><h2>Seat management</h2>" + errorHtml(error.message) + "</section>";
  }
}

/* ---------- bookings ---------- */
async function renderBookings() {
  main.innerHTML = '<section><h2>Bookings</h2><div class="toolbar"><input id="bkSearch" type="search" placeholder="Search id, email, name, event"><select id="bkStatus"><option value="">All statuses</option><option>Confirmed</option><option>Reserved</option><option>Cancelled</option><option>Expired</option></select></div><div id="bkTable"></div></section>';
  const load = async () => {
    const box = document.getElementById("bkTable");
    box.innerHTML = loadingHtml();
    try {
      const list = await adminApi("GET", "/api/admin/bookings?search=" + encodeURIComponent(document.getElementById("bkSearch").value) + "&status=" + encodeURIComponent(document.getElementById("bkStatus").value));
      box.innerHTML = list.length ? tableHtml(["Booking", "Customer", "Event", "Seats", "Total", "Status", "Action"], list.map((b) =>
        "<tr><td>" + escapeHtml(b.id) + '<br><span class="muted">' + new Date(b.createdAt).toLocaleString("en-GB") + "</span></td><td>" + escapeHtml(b.customerName) + '<br><span class="muted">' + escapeHtml(b.email) + "</span></td><td>" + escapeHtml(b.eventTitle) + "</td><td>" + b.seats.length + "</td><td>" + formatPrice(b.total) +
        '</td><td><span class="chip ' + b.status + '">' + b.status + "</span></td><td>" + (b.status === "Confirmed" || b.status === "Reserved" ? '<button class="btn small danger" data-bcancel="' + escapeHtml(b.id) + '">Cancel</button>' : "") + "</td></tr>")) : emptyHtml("No bookings found.");
    } catch (error) {
      box.innerHTML = errorHtml(error.message);
    }
  };
  let timer = null;
  document.getElementById("bkSearch").addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(load, 300); });
  document.getElementById("bkStatus").addEventListener("change", load);
  document.getElementById("bkTable").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-bcancel]");
    if (!button) return;
    const id = button.getAttribute("data-bcancel");
    if (!(await confirmDialog("Cancel booking " + id + "?", "The seats will be released immediately.", "Cancel booking"))) return;
    try {
      await adminApi("POST", "/api/admin/bookings/" + encodeURIComponent(id) + "/cancel");
      showToast("Booking cancelled.");
      load();
    } catch (error) {
      showToast(error.message, "error");
    }
  });
  load();
}

/* ---------- tabs ---------- */
const tabs = { dashboard: renderDashboard, events: renderEvents, venues: renderVenues, seats: renderSeats, bookings: renderBookings, reports: renderReports };

function openTab(name) {
  document.querySelectorAll("[data-tab]").forEach((b) => b.classList.toggle("active", b.getAttribute("data-tab") === name));
  main.removeEventListener("click", venueClick);
  tabs[name]();
}

if (!token) {
  showGate("Admin area. Please sign in with the hidden shortcut.");
} else {
  gate.classList.add("hidden");
  document.getElementById("adminShell").classList.remove("hidden");
  document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => openTab(button.getAttribute("data-tab"))));
  document.getElementById("adminLogout").addEventListener("click", () => {
    sessionStorage.removeItem(ADMIN_TOKEN_KEY);
    window.location.href = "index.html";
  });
  openTab("dashboard");
}
