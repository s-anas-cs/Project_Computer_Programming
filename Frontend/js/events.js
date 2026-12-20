// events.js - event discovery page: search, filters and sorting are sent to GET /api/events.
import { apiGet, renderChrome, eventCardHtml, loadingHtml, errorHtml, emptyHtml, getQueryParam, formatPrice, PAKISTAN_CITIES, EVENT_CATEGORIES } from "./main.js";

renderChrome("events");

const searchInput = document.getElementById("fSearch");
const citySelect = document.getElementById("fCity");
const categorySelect = document.getElementById("fCategory");
const dateInput = document.getElementById("fDate");
const priceInput = document.getElementById("fPrice");
const priceLabel = document.getElementById("fPriceLabel");
const sortSelect = document.getElementById("fSort");
const pastCheckbox = document.getElementById("fPast");
const grid = document.getElementById("eventsGrid");
const resultCount = document.getElementById("resultCount");

PAKISTAN_CITIES.forEach((city) => citySelect.insertAdjacentHTML("beforeend", '<option value="' + city + '">' + city + "</option>"));
EVENT_CATEGORIES.forEach((category) => categorySelect.insertAdjacentHTML("beforeend", '<option value="' + category + '">' + category + "</option>"));

// Read the filters that came from the URL (for example from the home page search)
searchInput.value = getQueryParam("search");
citySelect.value = getQueryParam("city");
categorySelect.value = getQueryParam("category");
dateInput.value = getQueryParam("date");
if (getQueryParam("sort")) sortSelect.value = getQueryParam("sort");

let requestNumber = 0; // used to ignore answers of old requests

async function loadEvents() {
  const params = new URLSearchParams();
  if (searchInput.value.trim()) params.set("search", searchInput.value.trim());
  if (citySelect.value) params.set("city", citySelect.value);
  if (categorySelect.value) params.set("category", categorySelect.value);
  if (dateInput.value) params.set("date", dateInput.value);
  if (Number(priceInput.value) < Number(priceInput.max)) params.set("maxPrice", priceInput.value);
  params.set("sort", sortSelect.value);
  if (pastCheckbox.checked) params.set("includePast", "true");

  const myRequest = ++requestNumber;
  grid.innerHTML = loadingHtml("Searching events...");
  try {
    const events = await apiGet("/api/events?" + params.toString());
    if (myRequest !== requestNumber) return;
    resultCount.textContent = events.length + (events.length === 1 ? " event found" : " events found");
    grid.innerHTML = events.length ? events.map((ev, i) => eventCardHtml(ev, i)).join("") : emptyHtml("No events match your filters. Try another city, date or price.");
  } catch (error) {
    if (myRequest !== requestNumber) return;
    resultCount.textContent = "Could not load events";
    grid.innerHTML = errorHtml(error.message);
  }
}

function updatePriceLabel() {
  priceLabel.textContent = Number(priceInput.value) >= Number(priceInput.max) ? "Any" : formatPrice(priceInput.value);
}

let searchTimer = null;
searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadEvents, 300); // wait until the user stops typing
});
[citySelect, categorySelect, dateInput, sortSelect, pastCheckbox].forEach((element) => element.addEventListener("change", loadEvents));
priceInput.addEventListener("input", updatePriceLabel);
priceInput.addEventListener("change", loadEvents);
document.getElementById("fReset").addEventListener("click", () => {
  searchInput.value = "";
  citySelect.value = "";
  categorySelect.value = "";
  dateInput.value = "";
  priceInput.value = priceInput.max;
  sortSelect.value = "date-asc";
  pastCheckbox.checked = false;
  updatePriceLabel();
  loadEvents();
});

updatePriceLabel();
loadEvents();
