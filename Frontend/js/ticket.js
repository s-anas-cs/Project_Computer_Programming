// ticket.js - loads one booking from the backend and draws the digital ticket on a canvas.
// The same canvas is used for the preview, printing, PNG export and PDF export.
import { apiGet, renderChrome, showToast, escapeHtml, formatPrice, formatDate, formatTime, getQueryParam, loadingHtml, errorHtml } from "./main.js";

renderChrome("bookings");

const bookingId = getQueryParam("id");
const email = getQueryParam("email");
const canvas = document.getElementById("ticketCanvas");
const message = document.getElementById("ticketMessage");

const NAVY = "#14213d";
const ORANGE = "#fca311";
const GRAY = "#e5e5e5";
const WHITE = "#ffffff";
const BLACK = "#000000";

// Draws a QR code (black squares on white) using the qrcode-generator library
function drawQr(context, text, x, y, size) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const count = qr.getModuleCount();
  const cell = size / count;
  context.fillStyle = WHITE;
  context.fillRect(x - 12, y - 12, size + 24, size + 24);
  context.fillStyle = BLACK;
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (qr.isDark(row, col)) context.fillRect(x + col * cell, y + row * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
}

function drawLabelValue(context, label, value, x, y, maxWidth) {
  context.fillStyle = "rgba(229,229,229,0.6)";
  context.font = "500 15px 'Google Sans', system-ui, sans-serif";
  context.fillText(label.toUpperCase(), x, y);
  context.fillStyle = WHITE;
  context.font = "600 24px 'Google Sans', system-ui, sans-serif";
  let text = value;
  while (context.measureText(text).width > maxWidth && text.length > 4) text = text.slice(0, -2);
  context.fillText(text === value ? text : text + "...", x, y + 30);
}

function drawTicket(booking) {
  const context = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const stubX = 880;

  // background card
  context.clearRect(0, 0, width, height);
  context.fillStyle = NAVY;
  context.beginPath();
  context.roundRect(0, 0, stubX, height, [24, 0, 0, 24]);
  context.fill();
  context.fillStyle = WHITE;
  context.beginPath();
  context.roundRect(stubX, 0, width - stubX, height, [0, 24, 24, 0]);
  context.fill();

  // orange stripe + branding
  context.fillStyle = ORANGE;
  context.fillRect(0, 0, 14, height);
  context.beginPath();
  context.roundRect(48, 36, 44, 44, 12);
  context.fill();
  context.strokeStyle = BLACK;
  context.lineWidth = 4;
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(58, 51); context.lineTo(82, 51);
  context.moveTo(58, 65); context.lineTo(82, 65);
  context.moveTo(66, 45); context.lineTo(66, 71);
  context.stroke();
  context.fillStyle = WHITE;
  context.font = "700 30px 'Google Sans', system-ui, sans-serif";
  context.fillText("EVENTRA", 108, 68);
  context.fillStyle = ORANGE;
  context.font = "600 15px 'Google Sans', system-ui, sans-serif";
  context.fillText((booking.eventCategory || "EVENT").toUpperCase(), 600, 66);

  // event title (may use two lines)
  context.fillStyle = WHITE;
  context.font = "700 40px 'Google Sans', system-ui, sans-serif";
  const words = booking.eventTitle.split(" ");
  let line = "";
  let lineY = 140;
  words.forEach((word) => {
    if (context.measureText(line + word).width > 780) {
      context.fillText(line.trim(), 48, lineY);
      line = "";
      lineY += 46;
    }
    line += word + " ";
  });
  context.fillText(line.trim(), 48, lineY);

  // details grid
  const top = lineY + 50;
  drawLabelValue(context, "Date", booking.eventDate ? formatDate(booking.eventDate) : "-", 48, top, 380);
  drawLabelValue(context, "Time", booking.eventTime ? formatTime(booking.eventTime) : "-", 460, top, 380);
  drawLabelValue(context, "Venue", booking.venueName || "-", 48, top + 80, 380);
  drawLabelValue(context, "City", booking.city || "-", 460, top + 80, 380);
  const categories = [...new Set(booking.seats.map((seat) => seat.category))].join(" / ");
  drawLabelValue(context, "Ticket category", categories, 48, top + 160, 380);
  drawLabelValue(context, "Total price", formatPrice(booking.total), 460, top + 160, 380);

  // seat numbers
  context.fillStyle = "rgba(229,229,229,0.6)";
  context.font = "500 15px 'Google Sans', system-ui, sans-serif";
  context.fillText("SEATS (" + booking.seats.length + ")", 48, top + 240);
  context.fillStyle = ORANGE;
  context.font = "600 18px 'Google Sans', system-ui, sans-serif";
  const seatText = booking.seats.map((seat) => seat.seatId).join("   ");
  let seatLine = "";
  let seatY = top + 268;
  seatText.split("   ").forEach((seatId) => {
    if (context.measureText(seatLine + seatId).width > 790) {
      context.fillText(seatLine.trim(), 48, seatY);
      seatLine = "";
      seatY += 26;
    }
    seatLine += seatId + "   ";
  });
  context.fillText(seatLine.trim(), 48, seatY);

  // dashed tear line
  context.strokeStyle = GRAY;
  context.setLineDash([10, 10]);
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(stubX, 24);
  context.lineTo(stubX, height - 24);
  context.stroke();
  context.setLineDash([]);

  // stub: QR code, booking id and customer
  const verifyUrl = (window.EVENTRA_API_BASE || window.location.origin).replace(/\/$/, "") + "/api/bookings/" + encodeURIComponent(booking.id) + "/verify";
  drawQr(context, verifyUrl, stubX + 60, 70, 200);
  context.fillStyle = BLACK;
  context.textAlign = "center";
  context.font = "700 20px 'Google Sans', system-ui, sans-serif";
  context.fillText(booking.id, stubX + 160, 340);
  context.font = "500 15px 'Google Sans', system-ui, sans-serif";
  context.fillStyle = NAVY;
  context.fillText("Booking ID", stubX + 160, 364);
  context.font = "600 18px 'Google Sans', system-ui, sans-serif";
  context.fillText(booking.customerName, stubX + 160, 410, 260);
  context.font = "500 14px 'Google Sans', system-ui, sans-serif";
  context.fillText(booking.status.toUpperCase(), stubX + 160, 440);
  context.textAlign = "left";

  // watermark for tickets that are not valid
  if (booking.status !== "Confirmed") {
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate(-0.25);
    context.fillStyle = "rgba(252,163,17,0.85)";
    context.font = "800 110px 'Google Sans', system-ui, sans-serif";
    context.textAlign = "center";
    context.fillText(booking.status.toUpperCase(), 0, 30);
    context.restore();
  }
}

async function showVerification() {
  const box = document.getElementById("verifyBox");
  box.classList.remove("hidden");
  box.innerHTML = loadingHtml("Asking the backend...");
  try {
    const result = await apiGet("/api/bookings/" + encodeURIComponent(bookingId) + "/verify");
    box.innerHTML =
      "<h3>" + (result.valid ? "Valid ticket" : "Not valid") + "</h3><p>Booking <strong>" + escapeHtml(result.bookingId) + "</strong> has status <strong>" + escapeHtml(result.status) + "</strong> on the server.</p>" +
      '<p class="muted">' + escapeHtml(result.eventTitle) + " - " + escapeHtml(result.venueName || "") + " - " + result.seats.length + " seat(s)</p>";
  } catch (error) {
    box.innerHTML = errorHtml(error.message);
  }
}

function downloadPng() {
  const link = document.createElement("a");
  link.download = "EVENTRA-" + bookingId + ".png";
  link.href = canvas.toDataURL("image/png");
  link.click();
}

function downloadPdf() {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ orientation: "landscape", unit: "px", format: [canvas.width, canvas.height + 80] });
  pdf.setFillColor(0, 0, 0);
  pdf.rect(0, 0, canvas.width, canvas.height + 80, "F");
  pdf.addImage(canvas.toDataURL("image/png"), "PNG", 0, 40, canvas.width, canvas.height);
  pdf.save("EVENTRA-" + bookingId + ".pdf");
}

async function start() {
  if (!bookingId || !email) {
    message.innerHTML = errorHtml("Ticket link is incomplete. Open your ticket from My Bookings.");
    return;
  }
  message.innerHTML = loadingHtml("Loading your ticket...");
  try {
    const booking = await apiGet("/api/bookings/" + encodeURIComponent(bookingId) + "?email=" + encodeURIComponent(email));
    if (booking.status === "Reserved" || booking.status === "Expired") {
      message.innerHTML = errorHtml("This booking is " + booking.status + ". A ticket is only issued after confirmation.");
      return;
    }
    message.innerHTML = "";
    document.getElementById("ticketArea").classList.remove("hidden");
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    drawTicket(booking);
    document.getElementById("btnPrint").addEventListener("click", () => window.print());
    document.getElementById("btnPng").addEventListener("click", downloadPng);
    document.getElementById("btnPdf").addEventListener("click", downloadPdf);
    document.getElementById("btnVerify").addEventListener("click", showVerification);
    if (getQueryParam("new") === "1") showToast("Booking confirmed! Your ticket is ready.");
  } catch (error) {
    message.innerHTML = errorHtml(error.message);
  }
}

start();
