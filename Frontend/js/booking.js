// booking.js - seat selection page and checkout.
// Flow: select seats in 3D -> POST /api/bookings/reserve -> POST /api/bookings/confirm -> ticket page.
// The browser only shows an ESTIMATE. The server recalculates the price and checks availability.
import { apiGet, apiRequest, renderChrome, showToast, escapeHtml, formatPrice, formatDate, formatTime, icon, getQueryParam, loadingHtml, errorHtml, USER_EMAIL_KEY } from "./main.js";
import { startSeatSelection } from "./seat-selection.js";

renderChrome("events");

const message = document.getElementById("bookingMessage");
const eventId = getQueryParam("event");
let eventInfo = null;
let settings = null;
let selection = null;
let currentBooking = null;
let timerId = null;

const selectedList = document.getElementById("selectedList");
const estimateBox = document.getElementById("estimate");
const reserveButton = document.getElementById("reserveBtn");
const formError = document.getElementById("formError");

/* ---------- step 1: selected seats and estimate ---------- */
function renderSelection(seats) {
  selectedList.innerHTML = seats.length
    ? seats.map((seat) => '<div class="selected-item"><span>' + escapeHtml(seat.sectionName) + " R" + seat.row + " S" + seat.number + ' <span class="muted">' + escapeHtml(seat.category) + "</span></span><span>" + formatPrice(seat.price) +
        '</span><button type="button" data-remove="' + escapeHtml(seat.id) + '" aria-label="Remove seat">' + icon("x", 16) + "</button></div>").join("")
    : '<p class="muted" style="font-size:.9rem">Click seats in the 3D venue to select them (maximum ' + settings.maxSeatsPerBooking + ").</p>";

  const subtotal = seats.reduce((sum, seat) => sum + seat.price, 0);
  const discountRate = seats.length >= settings.discountMinSeats ? settings.discountPercent : 0;
  const discount = Math.round((subtotal * discountRate) / 100);
  estimateBox.innerHTML = seats.length
    ? "<div><span>Tickets (" + seats.length + ")</span><span>" + formatPrice(subtotal) + "</span></div>" +
      (discount ? "<div><span>Group discount " + discountRate + "%</span><span>- " + formatPrice(discount) + "</span></div>" : "") +
      '<div class="grand"><span>Estimated total</span><span>' + formatPrice(subtotal - discount) + '</span></div><div class="muted" style="font-size:.75rem">The final amount is calculated by the server.</div>'
    : "";
  reserveButton.disabled = seats.length === 0;
}

selectedList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-remove]");
  if (button && selection) selection.removeSeat(button.getAttribute("data-remove"));
});

/* ---------- reserve (step 1 -> step 2) ---------- */
document.getElementById("customerForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.textContent = "";
  const seats = selection.getSelectedSeats();
  const name = document.getElementById("custName").value.trim();
  const email = document.getElementById("custEmail").value.trim().toLowerCase();
  const phone = document.getElementById("custPhone").value.trim();
  if (name.length < 2) return (formError.textContent = "Please enter your full name.");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return (formError.textContent = "Please enter a valid email address.");

  reserveButton.disabled = true;
  reserveButton.textContent = "Reserving...";
  try {
    // only seat ids are sent: the server looks up category and price itself
    currentBooking = await apiRequest("POST", "/api/bookings/reserve", { eventId: eventInfo.id, seatIds: seats.map((s) => s.id), customerName: name, email, phone });
    localStorage.setItem(USER_EMAIL_KEY, email);
    selection.setLocked(true);
    showConfirmStep();
  } catch (error) {
    formError.textContent = error.message;
    showToast(error.message, "error");
    selection.refresh(); // show the newest availability
  }
  reserveButton.textContent = "Reserve selected seats";
  reserveButton.disabled = selection.getSelectedSeats().length === 0;
});

/* ---------- step 2: confirm or release ---------- */
function showConfirmStep() {
  document.getElementById("stepSelect").classList.add("hidden");
  document.getElementById("stepConfirm").classList.remove("hidden");
  document.getElementById("holdId").textContent = currentBooking.id;
  document.getElementById("holdItems").innerHTML = currentBooking.seats
    .map((seat) => '<div class="selected-item"><span>' + escapeHtml(seat.label) + '</span><span>' + formatPrice(seat.price) + "</span></div>")
    .join("");
  document.getElementById("holdTotals").innerHTML =
    "<div><span>Subtotal</span><span>" + formatPrice(currentBooking.subtotal) + "</span></div>" +
    (currentBooking.discountAmount ? "<div><span>Discount " + currentBooking.discountPercent + "%</span><span>- " + formatPrice(currentBooking.discountAmount) + "</span></div>" : "") +
    '<div class="grand"><span>Total</span><span>' + formatPrice(currentBooking.total) + "</span></div>";

  const expires = new Date(currentBooking.reservedUntil).getTime();
  clearInterval(timerId);
  const tick = () => {
    const remaining = Math.max(0, Math.round((expires - Date.now()) / 1000));
    document.getElementById("holdTimer").textContent = String(Math.floor(remaining / 60)).padStart(2, "0") + ":" + String(remaining % 60).padStart(2, "0");
    if (remaining === 0) {
      clearInterval(timerId);
      showToast("Your reservation time is over. The seats were released.", "error");
      backToSelection();
    }
  };
  tick();
  timerId = setInterval(tick, 500);
}

function backToSelection() {
  clearInterval(timerId);
  currentBooking = null;
  selection.setLocked(false);
  selection.clearSelection();
  selection.refresh();
  document.getElementById("stepConfirm").classList.add("hidden");
  document.getElementById("stepSelect").classList.remove("hidden");
}

document.getElementById("confirmBtn").addEventListener("click", async () => {
  const button = document.getElementById("confirmBtn");
  button.disabled = true;
  button.textContent = "Confirming...";
  try {
    const confirmed = await apiRequest("POST", "/api/bookings/confirm", { bookingId: currentBooking.id, email: currentBooking.email });
    clearInterval(timerId);
    window.location.href = "ticket.html?id=" + encodeURIComponent(confirmed.id) + "&email=" + encodeURIComponent(confirmed.email) + "&new=1";
  } catch (error) {
    showToast(error.message, "error");
    button.disabled = false;
    button.textContent = "Confirm booking";
    if (error.status === 410 || error.status === 409) backToSelection();
  }
});

document.getElementById("releaseBtn").addEventListener("click", async () => {
  try {
    await apiRequest("POST", "/api/bookings/cancel", { bookingId: currentBooking.id, email: currentBooking.email });
    showToast("Seats released.");
  } catch (error) {
    showToast(error.message, "error");
  }
  backToSelection();
});

/* ---------- page start ---------- */
async function start() {
  if (!eventId) {
    message.innerHTML = errorHtml("No event selected. Please choose an event first.");
    return;
  }
  message.innerHTML = loadingHtml("Loading event...");
  try {
    [eventInfo, settings] = await Promise.all([apiGet("/api/events/" + encodeURIComponent(eventId)), apiGet("/api/config")]);
  } catch (error) {
    message.innerHTML = errorHtml(error.message);
    return;
  }
  if (eventInfo.isPast) {
    message.innerHTML = errorHtml("This event has already finished, so seats cannot be booked.");
    return;
  }
  message.innerHTML = "";
  document.title = "Select seats - " + eventInfo.title;
  document.getElementById("bookingContent").classList.remove("hidden");
  document.getElementById("backLink").href = "event-details.html?id=" + encodeURIComponent(eventInfo.id);
  document.getElementById("bookingTitle").textContent = eventInfo.title;
  document.getElementById("bookingMeta").innerHTML =
    "<span>" + icon("calendar") + formatDate(eventInfo.date) + " - " + formatTime(eventInfo.time) + "</span><span>" + icon("pin") + escapeHtml(eventInfo.venueName) + ", " + escapeHtml(eventInfo.city) + "</span>";
  document.getElementById("custEmail").value = localStorage.getItem(USER_EMAIL_KEY) || "";
  renderSelection([]);

  selection = await startSeatSelection({
    eventId: eventInfo.id,
    venueId: eventInfo.venueId,
    mode: "booking",
    container: document.getElementById("viewerCanvas"),
    toolbar: document.getElementById("viewerToolbar"),
    legend: document.getElementById("viewerLegend"),
    loading: document.getElementById("viewerLoading"),
    tooltip: document.getElementById("seatTooltip"),
    maxSeats: settings.maxSeatsPerBooking,
    onSelectionChange: renderSelection,
  });
}

start();
