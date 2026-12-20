// event-details.js - shows one event (GET /api/events/{id}) with a 3D venue preview and a map.
import { apiGet, renderChrome, escapeHtml, formatPrice, formatDate, formatTime, icon, categoryIcon, getQueryParam, loadingHtml, errorHtml } from "./main.js";
import { startSeatSelection } from "./seat-selection.js";
import { SEAT_COLORS } from "./venue-viewer.js";

renderChrome("events");

const message = document.getElementById("detailMessage");
const eventId = getQueryParam("id");

function renderPrices(ev) {
  document.getElementById("priceRows").innerHTML = Object.entries(ev.prices)
    .map(([category, price]) => '<div class="price-row"><span><span class="cat-dot" style="background:' + (SEAT_COLORS[category] || "#e5e5e5") + '"></span>' + escapeHtml(category) + '</span><strong class="price">' + formatPrice(price) + "</strong></div>")
    .join("");
}

function renderAvailability(seats) {
  const free = seats.filter((seat) => seat.status === "available").length;
  document.getElementById("availText").textContent = free.toLocaleString("en-US") + " / " + seats.length.toLocaleString("en-US");
  document.getElementById("availBar").style.width = (seats.length ? (free / seats.length) * 100 : 0) + "%";
}

// Google Maps: embedded map only when an API key is configured in the backend, otherwise address + links
async function renderMap(ev) {
  const area = document.getElementById("mapArea");
  let apiKey = "";
  try {
    apiKey = (await apiGet("/api/config")).googleMapsApiKey;
  } catch (error) {
    apiKey = "";
  }
  const place = ev.latitude + "," + ev.longitude;
  const directions = "https://www.google.com/maps/dir/?api=1&destination=" + place;
  const openMap = "https://www.google.com/maps/search/?api=1&query=" + place;
  const address = "<p><strong>" + escapeHtml(ev.venueName) + "</strong><br>" + escapeHtml(ev.address) + "<br>" + escapeHtml(ev.city) + ", Pakistan</p>";
  const links = '<div style="display:flex;gap:.6rem;flex-wrap:wrap;margin-top:.8rem"><a class="btn small" target="_blank" rel="noopener" href="' + directions + '">' + icon("map") + 'Get directions</a><a class="btn small ghost" target="_blank" rel="noopener" href="' + openMap + '">Open in Google Maps</a></div>';
  if (apiKey) {
    area.innerHTML = '<iframe class="map-frame" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps/embed/v1/place?key=' + encodeURIComponent(apiKey) + "&q=" + place + '"></iframe>' + address + links;
  } else {
    area.innerHTML = '<div class="map-fallback">' + address + '<p class="muted" style="font-size:.85rem">The embedded map is switched off because no Google Maps API key is configured (see GoogleMapsApiKey in Backend/appsettings.json). Directions still work.</p>' + links + "</div>";
  }
}

async function start() {
  if (!eventId) {
    message.innerHTML = errorHtml("No event selected. Please choose an event from the events page.");
    return;
  }
  message.innerHTML = loadingHtml("Loading event...");
  let ev;
  try {
    ev = await apiGet("/api/events/" + encodeURIComponent(eventId));
  } catch (error) {
    message.innerHTML = errorHtml(error.message);
    return;
  }
  message.innerHTML = "";
  document.title = ev.title + " - EVENTRA";
  document.getElementById("detailContent").classList.remove("hidden");
  document.getElementById("detailBg").style.backgroundImage = "url('" + ev.image + "')";
  document.getElementById("detailCategory").innerHTML = categoryIcon(ev.category) + escapeHtml(ev.category);
  document.getElementById("detailTitle").textContent = ev.title;
  document.getElementById("detailMeta").innerHTML =
    "<span>" + icon("calendar") + formatDate(ev.date) + "</span><span>" + icon("clock") + formatTime(ev.time) + "</span><span>" + icon("pin") + escapeHtml(ev.venueName) + ", " + escapeHtml(ev.city) + "</span>";
  document.getElementById("detailDescription").textContent = ev.description || "No description yet.";
  renderPrices(ev);
  renderMap(ev);

  const bookButton = document.getElementById("bookNow");
  if (ev.isPast) {
    bookButton.textContent = "This event has finished";
    bookButton.classList.add("ghost");
    bookButton.removeAttribute("href");
  } else {
    bookButton.href = "booking.html?event=" + encodeURIComponent(ev.id);
  }
  const config = await apiGet("/api/config").catch(() => null);
  if (config) document.getElementById("discountNote").textContent = "Book " + config.discountMinSeats + " or more seats and get " + config.discountPercent + "% off. Prices are calculated by the server.";

  await startSeatSelection({
    eventId: ev.id,
    venueId: ev.venueId,
    mode: "preview",
    container: document.getElementById("viewerCanvas"),
    toolbar: document.getElementById("viewerToolbar"),
    legend: document.getElementById("viewerLegend"),
    loading: document.getElementById("viewerLoading"),
    tooltip: document.getElementById("seatTooltip"),
    maxSeats: 0,
    onAvailability: renderAvailability,
    onSeatInfo(seat) {
      const state = seat.status === "available" ? "available to book" : seat.status === "reserved" ? "currently held by another customer" : "not available";
      document.getElementById("seatInfo").innerHTML =
        "<strong>" + escapeHtml(seat.sectionName) + "</strong> - Row " + seat.row + ", Seat " + seat.number + " - " + escapeHtml(seat.category) + " - <span class='price'>" + formatPrice(seat.price) + "</span> - " + state + " <span class='muted'>(" + escapeHtml(seat.id) + ")</span>";
    },
  });
}

start();
