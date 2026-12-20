// my-bookings.js - lists the bookings of an email address and lets the user cancel eligible ones.
import { apiGet, apiRequest, renderChrome, showToast, confirmDialog, escapeHtml, formatPrice, formatDate, formatTime, icon, loadingHtml, errorHtml, emptyHtml, getQueryParam, USER_EMAIL_KEY } from "./main.js";

renderChrome("bookings");

const emailInput = document.getElementById("lookupEmail");
const list = document.getElementById("bookingList");
emailInput.value = getQueryParam("email") || localStorage.getItem(USER_EMAIL_KEY) || ""; // only a convenience, not the booking data

function bookingCardHtml(booking) {
  const seatText = booking.seats.map((seat) => seat.seatId).join(", ");
  const deadline = booking.cancelDeadline ? new Date(booking.cancelDeadline).toLocaleString("en-GB") : "";
  let cancelNote = "";
  if (booking.status === "Confirmed") cancelNote = booking.canCancel ? "Free cancellation until " + deadline : "Cancellation window closed (" + deadline + ")";
  if (booking.status === "Reserved") cancelNote = "Seats are only held for a few minutes. Open the event again to book.";
  const ticketLink = "ticket.html?id=" + encodeURIComponent(booking.id) + "&email=" + encodeURIComponent(booking.email);
  return (
    '<article class="booking-card"><img src="' + escapeHtml(booking.eventImage || "assets/images/cricket.jpg") + '" alt="">' +
    '<div><div style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap"><h3>' + escapeHtml(booking.eventTitle) + '</h3><span class="chip ' + escapeHtml(booking.status) + '">' + escapeHtml(booking.status) + "</span></div>" +
    '<div class="meta" style="margin:.4rem 0"><span>' + icon("ticket") + escapeHtml(booking.id) + "</span>" +
    (booking.eventDate ? "<span>" + icon("calendar") + formatDate(booking.eventDate) + " " + formatTime(booking.eventTime) + "</span>" : "") +
    (booking.venueName ? "<span>" + icon("pin") + escapeHtml(booking.venueName) + ", " + escapeHtml(booking.city) + "</span>" : "") + "</div>" +
    '<div class="muted" style="font-size:.85rem">' + booking.seats.length + " seat(s): " + escapeHtml(seatText) + "</div>" +
    '<div style="margin-top:.4rem"><strong class="price">' + formatPrice(booking.total) + '</strong> <span class="muted" style="font-size:.8rem">' + escapeHtml(cancelNote) + "</span></div></div>" +
    '<div class="actions">' +
    (booking.status === "Confirmed" || booking.status === "Cancelled" ? '<a class="btn small" href="' + ticketLink + '">' + icon("ticket") + "View ticket</a>" : "") +
    (booking.canCancel ? '<button class="btn small danger" data-cancel="' + escapeHtml(booking.id) + '">' + icon("x") + "Cancel booking</button>" : "") +
    "</div></article>"
  );
}

async function loadBookings(email) {
  list.innerHTML = loadingHtml("Loading your bookings...");
  try {
    const bookings = await apiGet("/api/users/" + encodeURIComponent(email) + "/bookings");
    localStorage.setItem(USER_EMAIL_KEY, email);
    list.innerHTML = bookings.length ? bookings.map(bookingCardHtml).join("") : emptyHtml("No bookings found for " + email + ".");
  } catch (error) {
    list.innerHTML = errorHtml(error.message);
  }
}

document.getElementById("lookupForm").addEventListener("submit", (event) => {
  event.preventDefault();
  loadBookings(emailInput.value.trim().toLowerCase());
});

// Cancel button (event delegation: one listener for all cards)
list.addEventListener("click", async (event) => {
  const button = event.target.closest("[data-cancel]");
  if (!button) return;
  const bookingId = button.getAttribute("data-cancel");
  const confirmed = await confirmDialog("Cancel this booking?", "Booking " + bookingId + " will be cancelled and the seats will be released for other people.", "Yes, cancel booking");
  if (!confirmed) return;
  button.disabled = true;
  try {
    await apiRequest("POST", "/api/bookings/cancel", { bookingId, email: emailInput.value.trim().toLowerCase() });
    showToast("Booking cancelled. Seats were released.");
  } catch (error) {
    showToast(error.message, "error");
  }
  loadBookings(emailInput.value.trim().toLowerCase());
});

if (emailInput.value) loadBookings(emailInput.value.trim().toLowerCase());
else list.innerHTML = emptyHtml("Enter your email address to see your bookings.");
