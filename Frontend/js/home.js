// home.js - landing page: loads featured events, venues and upcoming events from the backend.
import { apiGet, renderChrome, eventCardHtml, categoryIcon, venueTypeIcon, escapeHtml, loadingHtml, errorHtml, emptyHtml, PAKISTAN_CITIES, EVENT_CATEGORIES } from "./main.js";

renderChrome("home");

// Search form: send the user to the events page with the typed filters
const citySelect = document.getElementById("heroCity");
PAKISTAN_CITIES.forEach((city) => citySelect.insertAdjacentHTML("beforeend", '<option value="' + city + '">' + city + "</option>"));
document.getElementById("heroSearch").addEventListener("submit", (event) => {
  event.preventDefault();
  const params = new URLSearchParams();
  const query = document.getElementById("heroQuery").value.trim();
  if (query) params.set("search", query);
  if (citySelect.value) params.set("city", citySelect.value);
  window.location.href = "events.html" + (params.toString() ? "?" + params.toString() : "");
});

// Category cards are fixed (the six supported categories)
document.getElementById("categoryGrid").innerHTML = EVENT_CATEGORIES.map(
  (category) => '<a class="category-card" href="events.html?category=' + encodeURIComponent(category) + '"><span class="circle">' + categoryIcon(category) + "</span><strong>" + category + "</strong></a>"
).join("");

async function loadEvents(containerId, query, emptyMessage, limit) {
  const container = document.getElementById(containerId);
  container.innerHTML = loadingHtml("Loading events...");
  try {
    const events = (await apiGet("/api/events" + query)).slice(0, limit || 100);
    container.innerHTML = events.length ? events.map((ev, i) => eventCardHtml(ev, i)).join("") : emptyHtml(emptyMessage);
    return events;
  } catch (error) {
    container.innerHTML = errorHtml(error.message);
    return [];
  }
}

async function loadVenues() {
  const container = document.getElementById("venueGrid");
  container.innerHTML = loadingHtml("Loading venues...");
  try {
    const venues = await apiGet("/api/venues");
    document.getElementById("statVenues").textContent = venues.length;
    const popular = venues.sort((a, b) => b.eventCount - a.eventCount).slice(0, 6);
    container.innerHTML = popular
      .map(
        (venue) =>
          '<a class="venue-card" href="events.html?search=' + encodeURIComponent(venue.name) + '"><span class="circle">' + venueTypeIcon(venue.type, 24) + "</span><div><h3>" +
          escapeHtml(venue.name) + '</h3><div class="muted">' + escapeHtml(venue.city) + " - " + venue.totalSeats.toLocaleString("en-US") + " seats - " + venue.eventCount + " events</div></div></a>"
      )
      .join("");
  } catch (error) {
    container.innerHTML = errorHtml(error.message);
  }
}

async function start() {
  await Promise.all([
    loadEvents("featuredGrid", "?featured=true&sort=date-asc", "No featured events right now.", 6),
    loadEvents("upcomingGrid", "?sort=date-asc", "No upcoming events yet.", 6),
    loadVenues(),
  ]);
  document.getElementById("statEvents").textContent = (await apiGet("/api/events")).length;
}

start();
