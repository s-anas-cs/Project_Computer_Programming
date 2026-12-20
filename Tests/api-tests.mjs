// EVENTRA API test script (plain Node.js 18+, no packages needed).
// Usage:  node Tests/api-tests.mjs [baseUrl]      default baseUrl = http://localhost:5080
// The script uses a throw-away test email and cleans up the bookings/events it creates.
const base = process.argv[2] || "http://localhost:5080";
const email = "api.test." + Date.now() + "@example.com";
let passed = 0;
let failed = 0;

async function call(method, path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  const response = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  return { status: response.status, data };
}

function check(name, condition, extra) {
  if (condition) { passed++; console.log("  PASS  " + name); }
  else { failed++; console.log("  FAIL  " + name + (extra ? "  -> " + extra : "")); }
}

// Event time helper: PKT (UTC+5) date and time text for "now + hours"
function pktDateTime(hoursFromNow) {
  const moment = new Date(Date.now() + hoursFromNow * 3600000 + 5 * 3600000).toISOString();
  return { date: moment.slice(0, 10), time: moment.slice(11, 16) };
}

async function seatStatus(venueId, eventId, seatId) {
  const result = await call("GET", "/api/venues/" + venueId + "/seats?eventId=" + eventId);
  return result.data.seats.find((seat) => seat.id === seatId).status;
}

async function run() {
  console.log("Testing " + base);

  console.log("\n[1] Health and config");
  const health = await call("GET", "/api/health");
  check("GET /api/health returns ok", health.status === 200 && health.data.ok === true);
  const config = await call("GET", "/api/config");
  check("GET /api/config returns booking rules", config.status === 200 && config.data.maxSeatsPerBooking > 0);

  console.log("\n[2] Events: list, search, filters, sorting");
  const all = await call("GET", "/api/events");
  check("event list is not empty", all.status === 200 && all.data.length >= 10);
  const search = await call("GET", "/api/events?search=psl");
  check("search 'psl' finds the PSL final only", search.data.length === 1 && search.data[0].title.includes("PSL"));
  const karachi = await call("GET", "/api/events?city=Karachi");
  check("city filter returns only Karachi events", karachi.data.length > 0 && karachi.data.every((e) => e.city === "Karachi"));
  const cinema = await call("GET", "/api/events?category=Cinema");
  check("category filter returns only Cinema events", cinema.data.length > 0 && cinema.data.every((e) => e.category === "Cinema"));
  const cheap = await call("GET", "/api/events?maxPrice=700");
  check("price filter works", cheap.data.length > 0 && cheap.data.every((e) => e.minPrice <= 700));
  const sorted = await call("GET", "/api/events?sort=price-asc");
  const prices = sorted.data.map((e) => e.minPrice);
  check("sort price-asc is ascending", prices.every((price, i) => i === 0 || prices[i - 1] <= price));
  const sortedDesc = await call("GET", "/api/events?sort=date-desc");
  check("sort date-desc is descending", sortedDesc.data.every((e, i) => i === 0 || sortedDesc.data[i - 1].date >= e.date));
  const byDate = await call("GET", "/api/events?date=" + all.data[0].date);
  check("date filter works", byDate.data.length > 0 && byDate.data.every((e) => e.date === all.data[0].date));
  const withPast = await call("GET", "/api/events?includePast=true");
  check("past events are hidden by default", withPast.data.length > all.data.length);
  const detail = await call("GET", "/api/events/EV-001");
  check("GET /api/events/EV-001 returns event + venue", detail.status === 200 && detail.data.venue.code === "NBCA");
  const missing = await call("GET", "/api/events/EV-999");
  check("unknown event id gives 404", missing.status === 404);

  console.log("\n[3] Venues and seats");
  const venues = await call("GET", "/api/venues");
  check("16 venues, 6 types", venues.data.length >= 16 && new Set(venues.data.map((v) => v.type)).size === 6);
  const seatData = await call("GET", "/api/venues/V01/seats?eventId=EV-001");
  const seats = seatData.data.seats;
  check("cricket venue has 1000+ seats with prices", seats.length > 1000 && seats[0].price > 0);
  check("seat ids look like NBCA-L1-R3-S12", /^NBCA-[A-Z0-9]+-R\d+-S\d+$/.test(seats[0].id));
  check("seat id of wrong event/venue pair is rejected", (await call("GET", "/api/venues/V02/seats?eventId=EV-001")).status === 400);

  const general = seats.filter((s) => s.category === "General");
  const vip = seats.find((s) => s.category === "VIP");
  const g = (n) => general[n].id;

  console.log("\n[4] Reserve validation (invalid requests are rejected)");
  const goodBody = { eventId: "EV-001", seatIds: [g(0)], customerName: "Test User", email };
  check("missing body -> 400", (await call("POST", "/api/bookings/reserve")).status === 400);
  check("bad email -> 400", (await call("POST", "/api/bookings/reserve", { ...goodBody, email: "nope" })).status === 400);
  check("no seats -> 400", (await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: [] })).status === 400);
  check("non-existing seat -> 400", (await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: ["NBCA-ZZ-R1-S1"] })).status === 400);
  check("repeated seat -> 400", (await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: [g(0), g(0)] })).status === 400);
  check("more than max seats -> 400", (await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: general.slice(0, 9).map((s) => s.id) })).status === 400);
  check("unknown event -> 404", (await call("POST", "/api/bookings/reserve", { ...goodBody, eventId: "EV-999" })).status === 404);
  check("past event cannot be booked -> 409", (await call("POST", "/api/bookings/reserve", { ...goodBody, eventId: "EV-019" })).status === 409);

  console.log("\n[5] Reserve -> double booking -> confirm");
  const reserved = await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: [g(1), vip.id], total: 1, price: 1 });
  check("reserve 2 seats works", reserved.status === 200 && reserved.data.status === "Reserved", JSON.stringify(reserved.data));
  check("server price used (browser price ignored)", reserved.data.total === 1500 + 12000, "total=" + reserved.data.total);
  check("seat is now 'reserved' in the seat map", (await seatStatus("V01", "EV-001", g(1))) === "reserved");
  const second = await call("POST", "/api/bookings/reserve", { ...goodBody, email: "other." + email, seatIds: [g(1)] });
  check("same seat again is rejected (409)", second.status === 409);
  check("confirm with wrong email -> 404", (await call("POST", "/api/bookings/confirm", { bookingId: reserved.data.id, email: "x@example.com" })).status === 404);
  const confirmed = await call("POST", "/api/bookings/confirm", { bookingId: reserved.data.id, email });
  check("confirm works", confirmed.status === 200 && confirmed.data.status === "Confirmed");
  check("seat is now 'booked'", (await seatStatus("V01", "EV-001", g(1))) === "booked");
  check("confirming twice -> 409", (await call("POST", "/api/bookings/confirm", { bookingId: reserved.data.id, email })).status === 409);
  check("booked seat cannot be reserved -> 409", (await call("POST", "/api/bookings/reserve", { ...goodBody, email: "other." + email, seatIds: [g(1)] })).status === 409);

  console.log("\n[6] Discount, My Bookings, verification");
  const four = await call("POST", "/api/bookings/reserve", { ...goodBody, seatIds: [g(2), g(3), g(4), g(5)] });
  check("4 seats get 10% discount", four.status === 200 && four.data.discountPercent === 10 && four.data.total === 5400, JSON.stringify(four.data));
  const mine = await call("GET", "/api/users/" + encodeURIComponent(email) + "/bookings");
  check("My Bookings lists the bookings", mine.status === 200 && mine.data.length === 2);
  check("GET booking needs the right email", (await call("GET", "/api/bookings/" + reserved.data.id + "?email=wrong@example.com")).status === 404);
  const one = await call("GET", "/api/bookings/" + reserved.data.id + "?email=" + encodeURIComponent(email));
  check("GET booking returns ticket details", one.status === 200 && one.data.eventTitle.includes("Australia") && one.data.canCancel === true);
  const verify = await call("GET", "/api/bookings/" + reserved.data.id + "/verify");
  check("QR verification says valid", verify.status === 200 && verify.data.valid === true);
  check("QR verification of unknown id -> 404", (await call("GET", "/api/bookings/EVT-NOPE/verify")).status === 404);

  console.log("\n[7] Cancellation releases seats");
  const cancelled = await call("POST", "/api/bookings/cancel", { bookingId: reserved.data.id, email });
  check("cancel confirmed booking works", cancelled.status === 200 && cancelled.data.status === "Cancelled");
  check("cancelled seat is available again", (await seatStatus("V01", "EV-001", g(1))) === "available");
  check("cancelling twice -> 409", (await call("POST", "/api/bookings/cancel", { bookingId: reserved.data.id, email })).status === 409);
  check("verification of cancelled booking is invalid", (await call("GET", "/api/bookings/" + reserved.data.id + "/verify")).data.valid === false);
  check("held reservation can be released", (await call("POST", "/api/bookings/cancel", { bookingId: four.data.id, email })).status === 200);
  check("expired/cancelled hold frees the seats", (await seatStatus("V01", "EV-001", g(2))) === "available");

  console.log("\n[8] Admin security");
  check("dashboard without token -> 401", (await call("GET", "/api/admin/dashboard")).status === 401);
  check("add event without token -> 401", (await call("POST", "/api/admin/events", {})).status === 401);
  check("fake token -> 401", (await call("DELETE", "/api/admin/events/EV-001", undefined, "abc")).status === 401);
  check("wrong password -> 401", (await call("POST", "/api/admin/login", { username: "admin", password: "wrong" })).status === 401);
  const login = await call("POST", "/api/admin/login", { username: "admin", password: "Eventra@2026" });
  check("correct login returns a token", login.status === 200 && login.data.token.length >= 32);
  const token = login.data.token;

  console.log("\n[9] Admin: events CRUD, validation, dashboard");
  const dashboard = await call("GET", "/api/admin/dashboard", undefined, token);
  check("dashboard has statistics", dashboard.status === 200 && dashboard.data.totalEvents >= 18 && dashboard.data.totalSeats > 0);
  const soon = pktDateTime(5);
  const newEvent = { title: "Test Event For API", description: "Created by test", venueId: "V01", date: soon.date, time: soon.time, prices: { General: 1000, Premium: 2000, VIP: 3000 }, featured: false };
  check("invalid event (short title) -> 400", (await call("POST", "/api/admin/events", { ...newEvent, title: "ab" }, token)).status === 400);
  check("invalid event (bad date) -> 400", (await call("POST", "/api/admin/events", { ...newEvent, date: "31-01-2027" }, token)).status === 400);
  check("invalid event (missing price) -> 400", (await call("POST", "/api/admin/events", { ...newEvent, prices: { General: 1000 } }, token)).status === 400);
  const created = await call("POST", "/api/admin/events", newEvent, token);
  check("admin can add an event", created.status === 200 && created.data.id.startsWith("EV-") && created.data.category === "Cricket Stadium");
  const newId = created.data.id;
  const updated = await call("PUT", "/api/admin/events/" + newId, { ...newEvent, title: "Test Event Edited" }, token);
  check("admin can edit an event", updated.status === 200 && updated.data.title === "Test Event Edited");
  check("edit is visible on the public API", (await call("GET", "/api/events/" + newId)).data.title === "Test Event Edited");

  console.log("\n[10] Cancellation window (event starts in about 5 hours)");
  const seatIdNew = general[10].id;
  const soonBooking = await call("POST", "/api/bookings/reserve", { eventId: newId, seatIds: [seatIdNew], customerName: "Window Test", email });
  check("reserve for the soon event works", soonBooking.status === 200, JSON.stringify(soonBooking.data));
  await call("POST", "/api/bookings/confirm", { bookingId: soonBooking.data.id, email });
  const tooLate = await call("POST", "/api/bookings/cancel", { bookingId: soonBooking.data.id, email });
  check("customer cancel inside 24h window is rejected (409)", tooLate.status === 409, JSON.stringify(tooLate.data));
  check("event with active booking cannot be deleted (409)", (await call("DELETE", "/api/admin/events/" + newId, undefined, token)).status === 409);
  const blockedSeat = general[11].id;
  check("admin can block a seat", (await call("PUT", "/api/admin/seats/" + blockedSeat, { eventId: newId, status: "blocked" }, token)).status === 200);
  check("blocked seat shows as blocked", (await seatStatus("V01", newId, blockedSeat)) === "blocked");
  check("blocked seat cannot be booked (409)", (await call("POST", "/api/bookings/reserve", { eventId: newId, seatIds: [blockedSeat], customerName: "Window Test", email })).status === 409);
  check("admin cannot free a booked seat via seat API (409)", (await call("PUT", "/api/admin/seats/" + seatIdNew, { eventId: newId, status: "available" }, token)).status === 409);
  check("admin can unblock a seat", (await call("PUT", "/api/admin/seats/" + blockedSeat, { eventId: newId, status: "available" }, token)).status === 200);
  const adminBookings = await call("GET", "/api/admin/bookings?search=" + soonBooking.data.id, undefined, token);
  check("admin booking list + search works", adminBookings.status === 200 && adminBookings.data.length === 1);
  check("admin can cancel outside the window", (await call("POST", "/api/admin/bookings/" + soonBooking.data.id + "/cancel", undefined, token)).status === 200);
  check("admin can delete the test event", (await call("DELETE", "/api/admin/events/" + newId, undefined, token)).status === 200);
  check("deleted event is gone (404)", (await call("GET", "/api/events/" + newId)).status === 404);

  console.log("\n[11] Admin: venues");
  const venueBody = { name: "Test Arena Venue", code: "TST" + String(Date.now()).slice(-3), type: "cinema", city: "Multan", address: "Test Road", latitude: 30.2, longitude: 71.4, description: "temp" };
  check("invalid venue (bad type) -> 400", (await call("POST", "/api/admin/venues", { ...venueBody, type: "zoo" }, token)).status === 400);
  const newVenue = await call("POST", "/api/admin/venues", venueBody, token);
  check("admin can add a venue", newVenue.status === 200 && newVenue.data.layout.sections.length > 0);
  check("admin can edit a venue", (await call("PUT", "/api/admin/venues/" + newVenue.data.id, { ...venueBody, name: "Test Arena Renamed" }, token)).status === 200);
  check("admin can delete a venue", (await call("DELETE", "/api/admin/venues/" + newVenue.data.id, undefined, token)).status === 200);
  check("venue used by events cannot be deleted (409)", (await call("DELETE", "/api/admin/venues/V01", undefined, token)).status === 409);

  console.log("\n[12] Unknown route");
  check("unknown API route -> 404 JSON", (await call("GET", "/api/does-not-exist")).status === 404);

  console.log("\nRESULT: " + passed + " passed, " + failed + " failed");
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((error) => { console.error("Test script crashed:", error); process.exit(1); });
