// seat-selection.js - connects the 3D viewer to the backend.
// It loads the seats of an event from GET /api/venues/{id}/seats?eventId=..., draws the toolbar/legend,
// handles seat clicks, and refreshes availability every few seconds (polling) so other people's bookings appear.
import { apiGet, escapeHtml, formatPrice, showToast } from "./main.js";
import { createVenueViewer, SEAT_COLORS } from "./venue-viewer.js";

const STATUS_TEXT = { available: "Available", reserved: "Held by another customer", booked: "Already booked", blocked: "Not for sale" };

// config: { eventId, venueId, container, toolbar, legend, loading, tooltip, mode: "booking" | "preview",
//           maxSeats, onSelectionChange(seats[]), onSeatInfo(seat), onAvailability(seats[]) }
export async function startSeatSelection(config) {
  const selectedIds = new Set();
  let viewer = null;
  let seatsById = new Map();
  let pollTimer = null;
  let locked = false; // true while seats are reserved: selection can no longer change

  const loadingBox = config.loading;
  showLoading("Loading venue seats from the server...");

  let data;
  try {
    data = await apiGet("/api/venues/" + encodeURIComponent(config.venueId) + "/seats?eventId=" + encodeURIComponent(config.eventId));
  } catch (error) {
    showError(error.message);
    return null;
  }
  data.seats.forEach((seat) => seatsById.set(seat.id, seat));

  showLoading("Building the 3D " + data.venue.name + "...");
  await new Promise((resolve) => setTimeout(resolve, 30)); // let the browser paint the loading text first
  try {
    viewer = createVenueViewer({
      container: config.container,
      venue: data.venue,
      seats: data.seats,
      interactive: true,
      onSeatClick: handleSeatClick,
      onSeatHover: handleSeatHover,
      onError: (error) => showError(error.message),
      onQualityChange: (name) => {
        const select = config.toolbar.querySelector("[data-quality]");
        if (select) select.value = name;
      },
    });
  } catch (error) {
    showError(error.message);
    return null;
  }
  buildToolbar();
  buildLegend();
  loadingBox.classList.add("done");
  reportAvailability();
  pollTimer = setInterval(refreshSeats, config.mode === "booking" ? 10000 : 30000);

  /* ---------- clicking and hovering seats ---------- */
  function handleSeatClick(seat) {
    const current = seatsById.get(seat.id);
    if (config.onSeatInfo) config.onSeatInfo(current);
    if (config.mode !== "booking" || locked) return;
    if (current.status !== "available") {
      showToast("Seat " + current.id + ": " + STATUS_TEXT[current.status], "error");
      return;
    }
    if (selectedIds.has(current.id)) selectedIds.delete(current.id);
    else if (selectedIds.size >= config.maxSeats) {
      showToast("You can select at most " + config.maxSeats + " seats.", "error");
      return;
    } else selectedIds.add(current.id);
    applySelection();
  }

  function applySelection() {
    viewer.setSelected([...selectedIds]);
    const viewButton = config.toolbar.querySelector("[data-seat-view]");
    if (viewButton) viewButton.disabled = selectedIds.size === 0;
    if (config.onSelectionChange) config.onSelectionChange([...selectedIds].map((id) => seatsById.get(id)));
  }

  function handleSeatHover(seat, clientX, clientY) {
    const tooltip = config.tooltip;
    if (!seat) {
      tooltip.classList.add("hidden");
      return;
    }
    const current = seatsById.get(seat.id);
    const rect = config.container.getBoundingClientRect();
    tooltip.innerHTML =
      "<strong>" + escapeHtml(current.sectionName) + "</strong><br>Row " + current.row + " - Seat " + current.number + "<br>" + escapeHtml(current.category) +
      (current.price ? " - " + formatPrice(current.price) : "") + '<br><span class="orange">' + (selectedIds.has(current.id) ? "Selected" : STATUS_TEXT[current.status]) + "</span><br><small>" + escapeHtml(current.id) + "</small>";
    tooltip.style.left = Math.min(clientX - rect.left, rect.width - 220) + "px";
    tooltip.style.top = Math.min(clientY - rect.top, rect.height - 110) + "px";
    tooltip.classList.remove("hidden");
  }

  /* ---------- polling: real-time availability ---------- */
  async function refreshSeats() {
    if (document.hidden) return;
    try {
      const fresh = await apiGet("/api/venues/" + encodeURIComponent(config.venueId) + "/seats?eventId=" + encodeURIComponent(config.eventId));
      fresh.seats.forEach((seat) => {
        const old = seatsById.get(seat.id);
        if (old) {
          old.status = seat.status;
          old.price = seat.price;
        }
      });
      const changed = viewer.updateSeatStatuses(fresh.seats);
      if (changed.length > 0 && !locked) {
        const lost = [...selectedIds].filter((id) => seatsById.get(id).status !== "available");
        if (lost.length > 0) {
          lost.forEach((id) => selectedIds.delete(id));
          showToast(lost.length + " of your selected seat(s) were just taken by someone else.", "error");
          applySelection();
        }
      }
      reportAvailability();
    } catch (error) {
      // polling errors are not shown on every try; the next call will retry
    }
  }

  function reportAvailability() {
    if (config.onAvailability) config.onAvailability([...seatsById.values()]);
  }

  /* ---------- toolbar and legend ---------- */
  function buildToolbar() {
    const toolbar = config.toolbar;
    const sectionOptions = viewer.sections.map((s) => '<option value="' + escapeHtml(s.code) + '">' + escapeHtml(s.code + " - " + s.name) + "</option>").join("");
    toolbar.innerHTML =
      viewer.views.map((v, i) => '<button type="button" class="view-btn' + (i === 0 ? " active" : "") + '" data-view="' + v.id + '">' + escapeHtml(v.label) + "</button>").join("") +
      '<select data-section aria-label="Seating section view"><option value="">Seating-section view...</option>' + sectionOptions + "</select>" +
      '<button type="button" class="view-btn" data-seat-view disabled>Selected-seat view</button>' +
      '<span class="spacer"></span>' +
      '<label class="check" style="font-size:.8rem"><input type="checkbox" data-labels checked> Labels</label>' +
      '<select data-quality aria-label="Graphics quality"><option value="high">Quality: High</option><option value="medium">Quality: Medium</option><option value="low">Quality: Low</option></select>';
    toolbar.querySelector("[data-quality]").value = viewer.getQuality();

    toolbar.addEventListener("click", (event) => {
      const viewButton = event.target.closest("[data-view]");
      if (viewButton) {
        toolbar.querySelectorAll("[data-view]").forEach((b) => b.classList.remove("active"));
        viewButton.classList.add("active");
        viewer.goToView(viewButton.getAttribute("data-view"));
      }
      if (event.target.closest("[data-seat-view]")) {
        const ids = [...selectedIds];
        if (ids.length) viewer.viewFromSeat(ids[ids.length - 1]);
      }
    });
    toolbar.querySelector("[data-section]").addEventListener("change", (event) => {
      if (event.target.value) viewer.focusSection(event.target.value);
    });
    toolbar.querySelector("[data-quality]").addEventListener("change", (event) => viewer.setQuality(event.target.value));
    toolbar.querySelector("[data-labels]").addEventListener("change", (event) => viewer.setLabelsVisible(event.target.checked));
  }

  function buildLegend() {
    const categories = data.venue.categories.map((c) => '<span><i style="background:' + SEAT_COLORS[c] + '"></i>' + escapeHtml(c) + (c === "Standing" ? " spot" : " seat") + "</span>").join("");
    config.legend.innerHTML =
      categories +
      '<span><i style="background:' + SEAT_COLORS.selected + '"></i>Selected</span>' +
      '<span><i style="background:' + SEAT_COLORS.held + '"></i>Held by someone</span>' +
      '<span><i style="background:' + SEAT_COLORS.booked + '"></i>Booked / not for sale</span>' +
      '<span style="margin-left:auto"><span class="live-dot"></span>Availability refreshes automatically</span>';
  }

  /* ---------- loading / error display ---------- */
  function showLoading(message) {
    loadingBox.classList.remove("done");
    loadingBox.innerHTML = '<div class="spinner"></div><div>' + escapeHtml(message) + "</div>";
  }

  function showError(message) {
    loadingBox.classList.add("hidden");
    let box = config.container.querySelector(".viewer-error");
    if (!box) {
      box = document.createElement("div");
      box.className = "viewer-error";
      config.container.appendChild(box);
    }
    box.innerHTML = "<div><h3>3D venue could not be shown</h3><p class='muted' style='margin:.6rem 0 1rem'>" + escapeHtml(message) + "</p><button class='btn primary' type='button'>Try again</button></div>";
    box.querySelector("button").addEventListener("click", () => window.location.reload());
  }

  return {
    getSelectedSeats: () => [...selectedIds].map((id) => seatsById.get(id)),
    removeSeat(seatId) {
      selectedIds.delete(seatId);
      applySelection();
    },
    clearSelection() {
      selectedIds.clear();
      applySelection();
    },
    setLocked(value) {
      locked = value;
    },
    refresh: refreshSeats,
    getVenue: () => data.venue,
    destroy() {
      clearInterval(pollTimer);
      if (viewer) viewer.dispose();
    },
  };
}
