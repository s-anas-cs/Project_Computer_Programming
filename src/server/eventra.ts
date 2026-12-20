// EVENTRA API - Node.js mirror of Backend/Program.cs.
// The real project backend is the C# file Backend/Program.cs. This TypeScript copy exists ONLY so the
// hosted preview (which runs Next.js and has no .NET runtime) can serve exactly the same API contract
// from the same Backend/Data JSON files. Logic, status codes and messages follow Program.cs.
import fs from "fs";
import path from "path";
import crypto from "crypto";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Obj = Record<string, any>;
export type ApiResult = { status: number; body: any };

const dataFolder = path.join(process.cwd(), "Backend", "Data");
const file = (name: string) => path.join(dataFolder, name);
const eventsPath = file("events.json");
const venuesPath = file("venues.json");
const seatsPath = file("seats.json");
const bookingsPath = file("bookings.json");
const usersPath = file("users.json");
const adminPath = file("admin.json");

// Sessions live in memory (same as the C# version). globalThis keeps them across hot reloads.
const globalStore = globalThis as typeof globalThis & { __eventraSessions?: Map<string, number> };
const adminSessions: Map<string, number> = globalStore.__eventraSessions ?? new Map();
globalStore.__eventraSessions = adminSessions;

function loadSettings(): Obj {
  let fromFile: Obj = {};
  try {
    fromFile = JSON.parse(fs.readFileSync(path.join(process.cwd(), "Backend", "appsettings.json"), "utf8")).Eventra || {};
  } catch {
    fromFile = {};
  }
  const read = (key: string, fallback: number) => {
    const fromEnv = process.env["Eventra__" + key];
    const value = Number(fromEnv !== undefined ? fromEnv : fromFile[key]);
    return Number.isFinite(value) && (fromEnv !== undefined || fromFile[key] !== undefined) ? value : fallback;
  };
  return {
    reservationMinutes: read("ReservationMinutes", 5),
    cancellationHoursBefore: read("CancellationHoursBefore", 24),
    maxSeatsPerBooking: read("MaxSeatsPerBooking", 8),
    discountMinSeats: read("DiscountMinSeats", 4),
    discountPercent: read("DiscountPercent", 10),
    adminSessionMinutes: read("AdminSessionMinutes", 60),
    googleMapsApiKey: process.env["Eventra__GoogleMapsApiKey"] ?? fromFile.GoogleMapsApiKey ?? "",
  };
}

/* ---------- helpers ---------- */
const ok = (body: any): ApiResult => ({ status: 200, body });
const fail = (status: number, message: string): ApiResult => ({ status, body: { error: message } });
const text = (node: any, key: string): string => (node == null || node[key] == null ? "" : String(node[key]).trim());
const num = (node: any, key: string): number => {
  const value = Number(text(node, key));
  return Number.isFinite(value) ? value : 0;
};
const findById = (list: Obj[], key: string, value: string): Obj | undefined => list.find((item) => text(item, key) === value);
const isValidEmail = (email: string) => email.length <= 100 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email);
const categoryLabels: Obj = { cricket: "Cricket Stadium", football: "Football Stadium", cinema: "Cinema", concert: "Concert Venue", seminar: "Seminar Auditorium", festival: "Festival Ground" };

/* ---------- file handling ---------- */
function readJsonArray(filePath: string): Obj[] {
  if (!fs.existsSync(filePath)) {
    fs.mkdirSync(dataFolder, { recursive: true });
    fs.writeFileSync(filePath, "[]");
    return [];
  }
  let parsed: any;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    throw new Error(path.basename(filePath) + " contains invalid JSON. Fix it or restore the .bak copy.");
  }
  if (!Array.isArray(parsed)) throw new Error(path.basename(filePath) + " must contain a JSON array.");
  return parsed;
}

function writeJsonArray(filePath: string, data: Obj[]) {
  const tempPath = filePath + ".tmp";
  const json = JSON.stringify(data, null, 2);
  fs.writeFileSync(tempPath, json, "utf8");
  JSON.parse(fs.readFileSync(tempPath, "utf8")); // throws if the temp file is broken
  if (fs.existsSync(filePath)) fs.copyFileSync(filePath, filePath + ".bak");
  fs.renameSync(tempPath, filePath);
}

/* ---------- events, venues, seats ---------- */
const eventStart = (ev: Obj) => new Date(`${ev.date}T${ev.time}:00+05:00`).getTime();
const countSeats = (venue: Obj) => venue.layout.sections.reduce((sum: number, s: Obj) => sum + s.rows * s.perRow, 0);
const seatLabel = (seat: Obj) => `${seat.sectionName}, Row ${seat.row}, Seat ${seat.number}`;

function buildSeatList(venue: Obj): Obj[] {
  const seats: Obj[] = [];
  for (const section of venue.layout.sections) {
    for (let row = 1; row <= section.rows; row++) {
      for (let number = 1; number <= section.perRow; number++) {
        seats.push({ id: `${venue.code}-${section.code}-R${row}-S${number}`, section: section.code, sectionName: section.name, row, number, category: section.category });
      }
    }
  }
  return seats;
}

// Removes expired holds and marks their bookings as Expired.
function releaseExpiredReservations() {
  const seatRecords = readJsonArray(seatsPath);
  const bookings = readJsonArray(bookingsPath);
  const now = Date.now();
  const keptRecords = seatRecords.filter((r) => !(r.status === "reserved" && new Date(r.reservedUntil).getTime() <= now));
  let bookingsChanged = false;
  for (const booking of bookings) {
    if (booking.status === "Reserved" && new Date(booking.reservedUntil).getTime() <= now) {
      booking.status = "Expired";
      bookingsChanged = true;
    }
  }
  if (keptRecords.length !== seatRecords.length) writeJsonArray(seatsPath, keptRecords);
  if (bookingsChanged) writeJsonArray(bookingsPath, bookings);
}

function buildEventSummary(ev: Obj, venues: Obj[], seatRecords: Obj[]): Obj {
  const result: Obj = { ...ev };
  const venue = findById(venues, "id", ev.venueId);
  let totalSeats = 0;
  if (venue) {
    Object.assign(result, { venueName: venue.name, venueCode: venue.code, venueType: venue.type, city: venue.city, address: venue.address, latitude: venue.latitude, longitude: venue.longitude });
    totalSeats = countSeats(venue);
  } else {
    result.venueName = "Unknown venue";
    result.city = "";
  }
  const prices = Object.values(ev.prices).map(Number);
  result.minPrice = prices.length ? Math.min(...prices) : 0;
  result.totalSeats = totalSeats;
  result.availableSeats = totalSeats - seatRecords.filter((r) => r.eventId === ev.id).length;
  result.isPast = eventStart(ev) <= Date.now();
  return result;
}

function listEvents(query: URLSearchParams): ApiResult {
  const search = (query.get("search") || "").trim().toLowerCase();
  const city = (query.get("city") || "").trim().toLowerCase();
  const category = (query.get("category") || "").trim().toLowerCase();
  const date = (query.get("date") || "").trim();
  const sort = (query.get("sort") || "").trim();
  const featuredOnly = query.get("featured") === "true";
  const includePast = query.get("includePast") === "true";
  const maxPriceText = query.get("maxPrice");
  const maxPrice = maxPriceText !== null && maxPriceText !== "" ? Number(maxPriceText) : NaN;

  releaseExpiredReservations();
  const venues = readJsonArray(venuesPath);
  const seatRecords = readJsonArray(seatsPath);
  let matches = readJsonArray(eventsPath).map((ev) => buildEventSummary(ev, venues, seatRecords));
  matches = matches.filter((e) => {
    if (!includePast && e.isPast) return false;
    if (featuredOnly && e.featured !== true) return false;
    if (search && !`${e.title} ${e.venueName} ${e.city}`.toLowerCase().includes(search)) return false;
    if (city && e.city.toLowerCase() !== city) return false;
    if (category && e.category.toLowerCase() !== category) return false;
    if (date && e.date !== date) return false;
    if (!Number.isNaN(maxPrice) && e.minPrice > maxPrice) return false;
    return true;
  });
  const dateKey = (e: Obj) => `${e.date} ${e.time}`;
  if (sort === "price-asc") matches.sort((a, b) => a.minPrice - b.minPrice);
  else if (sort === "price-desc") matches.sort((a, b) => b.minPrice - a.minPrice);
  else if (sort === "date-desc") matches.sort((a, b) => (dateKey(a) < dateKey(b) ? 1 : dateKey(a) > dateKey(b) ? -1 : 0));
  else matches.sort((a, b) => (dateKey(a) < dateKey(b) ? -1 : dateKey(a) > dateKey(b) ? 1 : 0));
  return ok(matches);
}

function getEvent(id: string): ApiResult {
  releaseExpiredReservations();
  const ev = findById(readJsonArray(eventsPath), "id", id);
  if (!ev) return fail(404, "Event not found.");
  const venues = readJsonArray(venuesPath);
  const summary = buildEventSummary(ev, venues, readJsonArray(seatsPath));
  const venue = findById(venues, "id", ev.venueId);
  if (venue) {
    const { layout: _layout, ...venueInfo } = venue;
    void _layout;
    summary.venue = venueInfo;
    summary.categories = venue.categories;
  }
  return ok(summary);
}

function listVenues(): ApiResult {
  const events = readJsonArray(eventsPath);
  return ok(
    readJsonArray(venuesPath).map((venue) => {
      const { layout: _layout, ...summary } = venue;
      void _layout;
      return { ...summary, totalSeats: countSeats(venue), eventCount: events.filter((e) => e.venueId === venue.id).length };
    })
  );
}

function getVenueSeats(id: string, query: URLSearchParams): ApiResult {
  const eventId = (query.get("eventId") || "").trim();
  releaseExpiredReservations();
  const venue = findById(readJsonArray(venuesPath), "id", id);
  if (!venue) return fail(404, "Venue not found.");
  let ev: Obj | undefined;
  if (eventId) {
    ev = findById(readJsonArray(eventsPath), "id", eventId);
    if (!ev) return fail(404, "Event not found.");
    if (ev.venueId !== id) return fail(400, "This event does not take place in this venue.");
  }
  const statusBySeat = new Map<string, string>();
  for (const record of readJsonArray(seatsPath)) {
    if (eventId && record.eventId === eventId) statusBySeat.set(record.seatId, record.status);
  }
  const seats = buildSeatList(venue).map((seat) => {
    seat.status = statusBySeat.get(seat.id) ?? "available";
    if (ev) seat.price = Number(ev.prices[seat.category]) || 0;
    return seat;
  });
  return ok({ venue, eventId, seats });
}

/* ---------- pricing (always on the server) ---------- */
function calculatePricing(ev: Obj, seatInfos: Obj[], settings: Obj): Obj {
  const items = seatInfos.map((seat) => ({ seatId: seat.id, label: seatLabel(seat), category: seat.category, price: Number(ev.prices[seat.category]) || 0 }));
  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  const percent = seatInfos.length >= settings.discountMinSeats ? settings.discountPercent : 0;
  const discountAmount = Math.round((subtotal * percent) / 100);
  return { seats: items, subtotal, discountPercent: percent, discountAmount, total: subtotal - discountAmount };
}

/* ---------- bookings ---------- */
function createBookingId(bookings: Obj[]): string {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  for (;;) {
    let code = "";
    for (let i = 0; i < 6; i++) code += letters[crypto.randomInt(letters.length)];
    const id = "EVT-" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + "-" + code;
    if (!findById(bookings, "id", id)) return id;
  }
}

function buildBookingResponse(booking: Obj, settings: Obj): Obj {
  const result: Obj = { ...booking, eventTitle: "Removed event", canCancel: false };
  const ev = findById(readJsonArray(eventsPath), "id", booking.eventId);
  if (ev) {
    const venue = findById(readJsonArray(venuesPath), "id", ev.venueId);
    Object.assign(result, { eventTitle: ev.title, eventCategory: ev.category, eventDate: ev.date, eventTime: ev.time, eventImage: ev.image });
    if (venue) Object.assign(result, { venueName: venue.name, city: venue.city, address: venue.address });
    const deadline = eventStart(ev) - settings.cancellationHoursBefore * 3600000;
    result.cancelDeadline = new Date(deadline).toISOString();
    result.canCancel = (booking.status === "Confirmed" && Date.now() <= deadline) || booking.status === "Reserved";
  }
  return result;
}

function reserveSeats(body: Obj | null): ApiResult {
  const settings = loadSettings();
  if (!body) return fail(400, "Request body must be a JSON object.");
  const eventId = text(body, "eventId");
  const customerName = text(body, "customerName");
  const email = text(body, "email").toLowerCase();
  const phone = text(body, "phone");
  if (!eventId) return fail(400, "eventId is required.");
  if (customerName.length < 2 || customerName.length > 60) return fail(400, "Name must be 2 to 60 characters.");
  if (!isValidEmail(email)) return fail(400, "A valid email address is required.");
  if (phone && !/^[0-9+\-\s]{7,20}$/.test(phone)) return fail(400, "Phone number is not valid.");
  if (!Array.isArray(body.seatIds)) return fail(400, "seatIds must be an array.");
  const seatIds: string[] = [];
  for (const idNode of body.seatIds) {
    const seatId = idNode == null ? "" : String(idNode).trim();
    if (!seatId || seatIds.includes(seatId)) return fail(400, "Seat list has an empty or repeated seat id.");
    seatIds.push(seatId);
  }
  if (seatIds.length === 0) return fail(400, "Select at least one seat.");
  if (seatIds.length > settings.maxSeatsPerBooking) return fail(400, `You can book at most ${settings.maxSeatsPerBooking} seats at a time.`);

  releaseExpiredReservations();
  const ev = findById(readJsonArray(eventsPath), "id", eventId);
  if (!ev) return fail(404, "Event not found.");
  if (eventStart(ev) <= Date.now()) return fail(409, "This event has already started or finished.");
  const venue = findById(readJsonArray(venuesPath), "id", ev.venueId);
  if (!venue) return fail(500, "The venue of this event is missing.");

  const seatLookup = new Map<string, Obj>();
  for (const seat of buildSeatList(venue)) seatLookup.set(seat.id, seat);
  const seatInfos: Obj[] = [];
  for (const seatId of seatIds) {
    const seat = seatLookup.get(seatId);
    if (!seat) return fail(400, `Seat ${seatId} does not exist in this venue.`);
    seatInfos.push(seat);
  }

  const seatRecords = readJsonArray(seatsPath);
  const unavailable = seatRecords.filter((r) => r.eventId === eventId && seatIds.includes(r.seatId)).map((r) => r.seatId);
  if (unavailable.length > 0) return fail(409, "These seats are no longer available: " + unavailable.join(", "));

  const pricing = calculatePricing(ev, seatInfos, settings);
  const bookings = readJsonArray(bookingsPath);
  const bookingId = createBookingId(bookings);
  const reservedUntil = new Date(Date.now() + settings.reservationMinutes * 60000).toISOString();
  for (const seatId of seatIds) seatRecords.push({ seatId, eventId, status: "reserved", bookingId, reservedUntil });
  const booking: Obj = {
    id: bookingId, eventId, customerName, email, phone, seats: pricing.seats, subtotal: pricing.subtotal,
    discountPercent: pricing.discountPercent, discountAmount: pricing.discountAmount, total: pricing.total,
    status: "Reserved", paymentStatus: "Not paid", createdAt: new Date().toISOString(), reservedUntil,
  };
  bookings.push(booking);
  writeJsonArray(seatsPath, seatRecords);
  writeJsonArray(bookingsPath, bookings);
  return ok(buildBookingResponse(booking, settings));
}

function saveUser(email: string, name: string, phone: string) {
  const users = readJsonArray(usersPath);
  const user = findById(users, "id", email);
  if (!user) users.push({ id: email, name, phone, createdAt: new Date().toISOString() });
  else Object.assign(user, { name, phone });
  writeJsonArray(usersPath, users);
}

function confirmBooking(body: Obj | null): ApiResult {
  const settings = loadSettings();
  if (!body) return fail(400, "Request body must be a JSON object.");
  const bookingId = text(body, "bookingId");
  const email = text(body, "email").toLowerCase();
  if (!bookingId || !email) return fail(400, "bookingId and email are required.");

  releaseExpiredReservations();
  const bookings = readJsonArray(bookingsPath);
  const booking = findById(bookings, "id", bookingId);
  if (!booking || booking.email !== email) return fail(404, "Booking not found.");
  if (booking.status === "Expired") return fail(410, "Your reservation time is over. Please select seats again.");
  if (booking.status !== "Reserved") return fail(409, "Only a reserved booking can be confirmed. Current status: " + booking.status);
  const ev = findById(readJsonArray(eventsPath), "id", booking.eventId);
  if (!ev) return fail(404, "The event no longer exists.");
  if (eventStart(ev) <= Date.now()) return fail(409, "This event has already started or finished.");

  const seatRecords = readJsonArray(seatsPath);
  const myRecords: Obj[] = [];
  for (const seat of booking.seats) {
    const found = seatRecords.find((r) => r.eventId === booking.eventId && r.seatId === seat.seatId && r.bookingId === bookingId && r.status === "reserved");
    if (!found) return fail(409, `Seat ${seat.seatId} is no longer held for you. Please select seats again.`);
    myRecords.push(found);
  }

  const venue = findById(readJsonArray(venuesPath), "id", ev.venueId) as Obj;
  const seatLookup = new Map<string, Obj>();
  for (const seat of buildSeatList(venue)) seatLookup.set(seat.id, seat);
  const pricing = calculatePricing(ev, booking.seats.map((s: Obj) => seatLookup.get(s.seatId)), settings);

  for (const record of myRecords) {
    record.status = "booked";
    delete record.reservedUntil;
  }
  Object.assign(booking, { seats: pricing.seats, subtotal: pricing.subtotal, discountPercent: pricing.discountPercent, discountAmount: pricing.discountAmount, total: pricing.total });
  booking.status = "Confirmed";
  booking.paymentStatus = "Pay at venue counter (no online payment gateway)";
  booking.confirmedAt = new Date().toISOString();
  delete booking.reservedUntil;
  writeJsonArray(seatsPath, seatRecords);
  writeJsonArray(bookingsPath, bookings);
  saveUser(email, booking.customerName, booking.phone);
  return ok(buildBookingResponse(booking, settings));
}

// Returns "" on success or an error message.
function cancelBookingRecords(bookingId: string, email: string, checkWindow: boolean, reason: string, settings: Obj): string {
  const bookings = readJsonArray(bookingsPath);
  const booking = findById(bookings, "id", bookingId);
  if (!booking) return "Booking not found.";
  if (email && booking.email !== email) return "Booking not found.";
  if (booking.status !== "Confirmed" && booking.status !== "Reserved") return "This booking cannot be cancelled. Current status: " + booking.status;
  if (checkWindow && booking.status === "Confirmed") {
    const ev = findById(readJsonArray(eventsPath), "id", booking.eventId);
    if (ev && Date.now() > eventStart(ev) - settings.cancellationHoursBefore * 3600000) {
      return `Cancellation is only allowed up to ${settings.cancellationHoursBefore} hours before the event.`;
    }
  }
  const seatRecords = readJsonArray(seatsPath).filter((r) => r.bookingId !== bookingId);
  Object.assign(booking, { status: "Cancelled", cancelledAt: new Date().toISOString(), cancelReason: reason });
  delete booking.reservedUntil;
  writeJsonArray(seatsPath, seatRecords);
  writeJsonArray(bookingsPath, bookings);
  return "";
}

function cancelBooking(body: Obj | null): ApiResult {
  const settings = loadSettings();
  if (!body) return fail(400, "Request body must be a JSON object.");
  const bookingId = text(body, "bookingId");
  const email = text(body, "email").toLowerCase();
  if (!bookingId || !email) return fail(400, "bookingId and email are required.");
  releaseExpiredReservations();
  const error = cancelBookingRecords(bookingId, email, true, "Cancelled by customer", settings);
  if (error === "Booking not found.") return fail(404, error);
  if (error) return fail(409, error);
  return ok(buildBookingResponse(findById(readJsonArray(bookingsPath), "id", bookingId) as Obj, settings));
}

function getBooking(id: string, query: URLSearchParams): ApiResult {
  const email = (query.get("email") || "").trim().toLowerCase();
  releaseExpiredReservations();
  const booking = findById(readJsonArray(bookingsPath), "id", id);
  if (!booking || !email || booking.email !== email) return fail(404, "Booking not found.");
  return ok(buildBookingResponse(booking, loadSettings()));
}

function verifyBooking(id: string): ApiResult {
  releaseExpiredReservations();
  const booking = findById(readJsonArray(bookingsPath), "id", id);
  if (!booking) return { status: 404, body: { valid: false, message: "No booking with this id exists." } };
  const full = buildBookingResponse(booking, loadSettings());
  return ok({ valid: booking.status === "Confirmed", bookingId: id, status: booking.status, eventTitle: full.eventTitle, eventDate: full.eventDate, eventTime: full.eventTime, venueName: full.venueName, seats: booking.seats });
}

function getUserBookings(id: string): ApiResult {
  const email = id.trim().toLowerCase();
  if (!isValidEmail(email)) return fail(400, "A valid email address is required.");
  releaseExpiredReservations();
  const settings = loadSettings();
  const mine = readJsonArray(bookingsPath).filter((b) => b.email === email && b.status !== "Expired");
  mine.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  return ok(mine.map((b) => buildBookingResponse(b, settings)));
}

/* ---------- admin ---------- */
function checkPassword(password: string, record: Obj): boolean {
  const expected = Buffer.from(record.passwordHash, "hex");
  const actual = crypto.pbkdf2Sync(password, Buffer.from(record.salt, "hex"), Number(record.iterations), expected.length, "sha256");
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function adminLogin(body: Obj | null): ApiResult {
  const settings = loadSettings();
  if (!body) return fail(400, "Request body must be a JSON object.");
  const username = text(body, "username");
  const password = body.password == null ? "" : String(body.password);
  if (!username || !password) return fail(400, "Username and password are required.");
  const record = findById(readJsonArray(adminPath), "username", username);
  if (!record || !checkPassword(password, record)) return fail(401, "Incorrect username or password.");
  const token = crypto.randomBytes(32).toString("hex");
  const expires = Date.now() + settings.adminSessionMinutes * 60000;
  adminSessions.set(token, expires);
  return ok({ token, expiresAt: new Date(expires).toISOString(), username });
}

function isAdmin(authHeader: string): boolean {
  if (!authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.substring(7).trim();
  const expires = adminSessions.get(token);
  if (expires === undefined) return false;
  if (expires < Date.now()) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function validateEventInput(body: Obj, venues: Obj[], cleaned: Obj): string {
  const title = text(body, "title");
  const description = text(body, "description");
  const venueId = text(body, "venueId");
  const date = text(body, "date");
  const time = text(body, "time");
  if (title.length < 3 || title.length > 120) return "Title must be 3 to 120 characters.";
  if (description.length > 1000) return "Description can have at most 1000 characters.";
  const venue = findById(venues, "id", venueId);
  if (!venue) return "Please choose an existing venue.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + "T00:00:00Z"))) return "Date must look like 2027-01-31.";
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "Time must look like 19:30.";
  if (body.prices == null || typeof body.prices !== "object") return "Prices are required.";
  const prices: Obj = {};
  for (const categoryName of venue.categories) {
    const raw = text(body.prices, categoryName);
    const price = Number(raw);
    if (raw === "" || !Number.isFinite(price)) return `Price for ${categoryName} is required.`;
    if (price <= 0 || price > 1000000) return `Price for ${categoryName} must be between 1 and 1000000.`;
    prices[categoryName] = price;
  }
  let image = text(body, "image");
  if (!image || !/^assets\/images\/[a-z0-9-]+\.(jpg|jpeg|png)$/.test(image)) image = `assets/images/${venue.type}.jpg`;
  Object.assign(cleaned, { title, description, category: categoryLabels[venue.type], venueId, date, time, prices, featured: text(body, "featured") === "true", image });
  return "";
}

const hasActiveBookings = (eventId: string) => readJsonArray(bookingsPath).some((b) => b.eventId === eventId && (b.status === "Confirmed" || b.status === "Reserved"));

function addEvent(body: Obj | null): ApiResult {
  if (!body) return fail(400, "Request body must be a JSON object.");
  const events = readJsonArray(eventsPath);
  const cleaned: Obj = {};
  const error = validateEventInput(body, readJsonArray(venuesPath), cleaned);
  if (error) return fail(400, error);
  let highest = 0;
  for (const ev of events) {
    const number = parseInt(String(ev.id).replace("EV-", ""), 10);
    if (Number.isFinite(number) && number > highest) highest = number;
  }
  const newEvent = { id: "EV-" + String(highest + 1).padStart(3, "0"), ...cleaned, createdAt: new Date().toISOString() };
  events.push(newEvent);
  writeJsonArray(eventsPath, events);
  return ok(newEvent);
}

function updateEvent(id: string, body: Obj | null): ApiResult {
  if (!body) return fail(400, "Request body must be a JSON object.");
  const events = readJsonArray(eventsPath);
  const ev = findById(events, "id", id);
  if (!ev) return fail(404, "Event not found.");
  const cleaned: Obj = {};
  const error = validateEventInput(body, readJsonArray(venuesPath), cleaned);
  if (error) return fail(400, error);
  if (cleaned.venueId !== ev.venueId && hasActiveBookings(id)) return fail(409, "The venue cannot be changed while the event has active bookings.");
  Object.assign(ev, cleaned, { updatedAt: new Date().toISOString() });
  writeJsonArray(eventsPath, events);
  return ok(ev);
}

function deleteEvent(id: string): ApiResult {
  const events = readJsonArray(eventsPath);
  const ev = findById(events, "id", id);
  if (!ev) return fail(404, "Event not found.");
  if (hasActiveBookings(id)) return fail(409, "This event has active bookings. Cancel them first.");
  writeJsonArray(seatsPath, readJsonArray(seatsPath).filter((r) => r.eventId !== id));
  writeJsonArray(eventsPath, events.filter((e) => e.id !== id));
  return ok({ deleted: id });
}

function validateVenueInput(body: Obj, cleaned: Obj): string {
  const name = text(body, "name");
  const city = text(body, "city");
  const address = text(body, "address");
  if (name.length < 3 || name.length > 100) return "Venue name must be 3 to 100 characters.";
  if (city.length < 2 || city.length > 40) return "City is required.";
  if (address.length < 3 || address.length > 200) return "Address is required.";
  const latitude = num(body, "latitude");
  const longitude = num(body, "longitude");
  if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return "Latitude or longitude is out of range.";
  Object.assign(cleaned, { name, city, address, latitude, longitude, description: text(body, "description") });
  return "";
}

function addVenue(body: Obj | null): ApiResult {
  if (!body) return fail(400, "Request body must be a JSON object.");
  const venues = readJsonArray(venuesPath);
  const cleaned: Obj = {};
  const error = validateVenueInput(body, cleaned);
  if (error) return fail(400, error);
  const type = text(body, "type");
  const code = text(body, "code").toUpperCase();
  if (!categoryLabels[type]) return fail(400, "Venue type must be cricket, football, cinema, concert, seminar or festival.");
  if (!/^[A-Z0-9]{3,6}$/.test(code)) return fail(400, "Venue code must be 3 to 6 letters or digits.");
  let template: Obj | undefined;
  let highest = 0;
  for (const venue of venues) {
    if (venue.code === code) return fail(409, "This venue code is already used.");
    if (!template && venue.type === type) template = venue;
    const number = parseInt(String(venue.id).replace("V", ""), 10);
    if (Number.isFinite(number) && number > highest) highest = number;
  }
  if (!template) return fail(400, "No existing venue of this type to copy the seat layout from.");
  const newVenue = { id: "V" + String(highest + 1).padStart(2, "0"), code, type, ...cleaned, seatStyle: template.seatStyle, categories: template.categories, layout: JSON.parse(JSON.stringify(template.layout)) };
  venues.push(newVenue);
  writeJsonArray(venuesPath, venues);
  return ok(newVenue);
}

function updateVenue(id: string, body: Obj | null): ApiResult {
  if (!body) return fail(400, "Request body must be a JSON object.");
  const venues = readJsonArray(venuesPath);
  const venue = findById(venues, "id", id);
  if (!venue) return fail(404, "Venue not found.");
  const cleaned: Obj = {};
  const error = validateVenueInput(body, cleaned);
  if (error) return fail(400, error);
  Object.assign(venue, cleaned);
  writeJsonArray(venuesPath, venues);
  return ok(venue);
}

function deleteVenue(id: string): ApiResult {
  const venues = readJsonArray(venuesPath);
  if (!findById(venues, "id", id)) return fail(404, "Venue not found.");
  if (readJsonArray(eventsPath).some((e) => e.venueId === id)) return fail(409, "Events still use this venue. Delete or move them first.");
  writeJsonArray(venuesPath, venues.filter((v) => v.id !== id));
  return ok({ deleted: id });
}

function updateSeatStatus(seatId: string, body: Obj | null): ApiResult {
  if (!body) return fail(400, "Request body must be a JSON object.");
  const eventId = text(body, "eventId");
  const status = text(body, "status");
  if (status !== "blocked" && status !== "available") return fail(400, "Status must be blocked or available.");
  releaseExpiredReservations();
  const ev = findById(readJsonArray(eventsPath), "id", eventId);
  if (!ev) return fail(404, "Event not found.");
  const venue = findById(readJsonArray(venuesPath), "id", ev.venueId) as Obj;
  if (!buildSeatList(venue).some((s) => s.id === seatId)) return fail(404, "Seat does not exist in this venue.");
  let seatRecords = readJsonArray(seatsPath);
  const existing = seatRecords.find((r) => r.eventId === eventId && r.seatId === seatId);
  if (existing && existing.status !== "blocked") return fail(409, "This seat belongs to a booking. Cancel the booking to free it.");
  if (status === "blocked" && !existing) seatRecords.push({ seatId, eventId, status: "blocked", bookingId: "" });
  if (status === "available" && existing) seatRecords = seatRecords.filter((r) => r !== existing);
  writeJsonArray(seatsPath, seatRecords);
  return ok({ seatId, eventId, status });
}

function adminListBookings(query: URLSearchParams): ApiResult {
  const search = (query.get("search") || "").trim().toLowerCase();
  const status = (query.get("status") || "").trim();
  releaseExpiredReservations();
  const settings = loadSettings();
  const matches = readJsonArray(bookingsPath)
    .map((b) => buildBookingResponse(b, settings))
    .filter((full) => (!status || full.status === status) && (!search || `${full.id} ${full.email} ${full.customerName} ${full.eventTitle}`.toLowerCase().includes(search)));
  matches.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
  return ok(matches);
}

function adminCancelBooking(id: string): ApiResult {
  releaseExpiredReservations();
  const settings = loadSettings();
  const error = cancelBookingRecords(id, "", false, "Cancelled by admin", settings);
  if (error === "Booking not found.") return fail(404, error);
  if (error) return fail(409, error);
  return ok(buildBookingResponse(findById(readJsonArray(bookingsPath), "id", id) as Obj, settings));
}

function getDashboard(): ApiResult {
  releaseExpiredReservations();
  const events = readJsonArray(eventsPath);
  const venues = readJsonArray(venuesPath);
  const bookings = readJsonArray(bookingsPath);
  const seatRecords = readJsonArray(seatsPath);
  let totalSeats = 0;
  let upcomingEvents = 0;
  for (const ev of events) {
    const venue = findById(venues, "id", ev.venueId);
    if (venue) totalSeats += countSeats(venue);
    if (eventStart(ev) > Date.now()) upcomingEvents++;
  }
  const countStatus = (status: string) => seatRecords.filter((r) => r.status === status).length;
  const bookedSeats = countStatus("booked");
  const reservedSeats = countStatus("reserved");
  const blockedSeats = countStatus("blocked");

  let revenue = 0;
  let confirmed = 0;
  const revenueByEvent = new Map<string, number>();
  const seatsByEvent = new Map<string, number>();
  const revenueByCategory = new Map<string, number>();
  for (const booking of bookings) {
    if (booking.status !== "Confirmed") continue;
    confirmed++;
    const total = num(booking, "total");
    revenue += total;
    revenueByEvent.set(booking.eventId, (revenueByEvent.get(booking.eventId) ?? 0) + total);
    seatsByEvent.set(booking.eventId, (seatsByEvent.get(booking.eventId) ?? 0) + booking.seats.length);
    const ev = findById(events, "id", booking.eventId);
    const category = ev ? ev.category : "Removed event";
    revenueByCategory.set(category, (revenueByCategory.get(category) ?? 0) + total);
  }
  const sortedDesc = (map: Map<string, number>) => [...map.entries()].sort((a, b) => b[1] - a[1]);
  return ok({
    totalEvents: events.length, upcomingEvents, totalVenues: venues.length, totalBookings: bookings.length, confirmedBookings: confirmed,
    cancelledBookings: bookings.filter((b) => b.status === "Cancelled").length, reservedBookings: bookings.filter((b) => b.status === "Reserved").length,
    totalSeats, bookedSeats, reservedSeats, blockedSeats, availableSeats: totalSeats - bookedSeats - reservedSeats - blockedSeats, revenue,
    revenueByEvent: sortedDesc(revenueByEvent).map(([eventId, value]) => ({ eventId, title: findById(events, "id", eventId)?.title ?? "Removed event", seatsSold: seatsByEvent.get(eventId), revenue: value })),
    revenueByCategory: sortedDesc(revenueByCategory).map(([category, value]) => ({ category, revenue: value })),
  });
}

/* ---------- router ---------- */
export function handleApi(method: string, segments: string[], query: URLSearchParams, body: Obj | null, authHeader: string): ApiResult {
  try {
    fs.mkdirSync(dataFolder, { recursive: true });
    const [a, b, c, d] = segments;
    const adminOnly = (run: () => ApiResult) => (isAdmin(authHeader) ? run() : fail(401, "Admin login required."));

    if (method === "GET" && a === "config") {
      const s = loadSettings();
      return ok({ googleMapsApiKey: s.googleMapsApiKey, reservationMinutes: s.reservationMinutes, cancellationHoursBefore: s.cancellationHoursBefore, maxSeatsPerBooking: s.maxSeatsPerBooking, discountMinSeats: s.discountMinSeats, discountPercent: s.discountPercent });
    }
    if (a === "events" && method === "GET" && !b) return listEvents(query);
    if (a === "events" && method === "GET" && b && !c) return getEvent(b);
    if (a === "venues" && method === "GET" && !b) return listVenues();
    if (a === "venues" && method === "GET" && c === "seats") return getVenueSeats(b, query);
    if (a === "bookings" && method === "POST" && b === "reserve") return reserveSeats(body);
    if (a === "bookings" && method === "POST" && b === "confirm") return confirmBooking(body);
    if (a === "bookings" && method === "POST" && b === "cancel") return cancelBooking(body);
    if (a === "bookings" && method === "GET" && b && !c) return getBooking(b, query);
    if (a === "bookings" && method === "GET" && b && c === "verify") return verifyBooking(b);
    if (a === "users" && method === "GET" && b && c === "bookings") return getUserBookings(b);

    if (a === "admin") {
      if (method === "POST" && b === "login") return adminLogin(body);
      if (method === "GET" && b === "dashboard") return adminOnly(getDashboard);
      if (method === "GET" && b === "bookings") return adminOnly(() => adminListBookings(query));
      if (method === "POST" && b === "bookings" && d === "cancel") return adminOnly(() => adminCancelBooking(c));
      if (method === "POST" && b === "events" && !c) return adminOnly(() => addEvent(body));
      if (method === "PUT" && b === "events" && c) return adminOnly(() => updateEvent(c, body));
      if (method === "DELETE" && b === "events" && c) return adminOnly(() => deleteEvent(c));
      if (method === "POST" && b === "venues" && !c) return adminOnly(() => addVenue(body));
      if (method === "PUT" && b === "venues" && c) return adminOnly(() => updateVenue(c, body));
      if (method === "DELETE" && b === "venues" && c) return adminOnly(() => deleteVenue(c));
      if (method === "PUT" && b === "seats" && c) return adminOnly(() => updateSeatStatus(c, body));
    }
    return fail(404, "API route not found.");
  } catch (error) {
    return fail(500, "Server error: " + (error instanceof Error ? error.message : String(error)));
  }
}
