// EVENTRA browser (end-to-end) test using Playwright. Setup once in any empty folder: npm init -y && npm i playwright && npx playwright install chromium
// Then run: node browser-tests.mjs http://localhost:5080
import { chromium } from "playwright";
const base = process.argv[2] || "http://localhost:5080";
const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on("console", (m) => { if (m.type() === "error") errors.push(page.url() + " :: " + m.text()); });
page.on("pageerror", (e) => errors.push("PAGEERROR " + e.message));
let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? "PASS " : "FAIL ") + name); };
const email = "e2e" + Date.now() + "@example.com";

await page.goto(base + "/"); await page.waitForSelector("#featuredGrid .event-card");
ok("home: featured events from API", (await page.$$("#featuredGrid .event-card")).length > 0);
ok("home: 6 category cards", (await page.$$("#categoryGrid .category-card")).length === 6);
ok("home: upcoming limited to 6", (await page.$$("#upcomingGrid .event-card")).length === 6);
ok("home: venue cards", (await page.$$("#venueGrid .venue-card")).length === 6);
ok("home: no public admin link", (await page.$$('a[href*="admin"]')).length === 0);

await page.goto(base + "/events.html"); await page.waitForSelector("#eventsGrid .event-card");
const total = (await page.$$("#eventsGrid .event-card")).length;
await page.fill("#fSearch", "psl"); await page.waitForTimeout(900);
ok("events: search psl -> 1", (await page.$$("#eventsGrid .event-card")).length === 1);
await page.fill("#fSearch", ""); await page.selectOption("#fCity", "Karachi"); await page.waitForTimeout(600);
const k = (await page.$$("#eventsGrid .event-card")).length; ok("events: city filter reduces list", k > 0 && k < total);
await page.selectOption("#fCity", ""); await page.selectOption("#fCategory", "Cinema"); await page.waitForTimeout(600);
ok("events: category filter", (await page.$$("#eventsGrid .event-card")).length === 2);
await page.selectOption("#fCategory", ""); await page.selectOption("#fSort", "price-desc"); await page.waitForTimeout(600);
ok("events: sort price desc", (await page.$$("#eventsGrid .event-card")).length === total);
await page.fill("#fSearch", "zzzzqq"); await page.waitForTimeout(900);
ok("events: empty state", (await page.textContent("#eventsGrid")).includes("No events match"));

await page.goto(base + "/event-details.html?id=EV-001"); await page.waitForSelector("#viewerLoading.done", { timeout: 90000 });
ok("details: title", (await page.textContent("#detailTitle")).includes("Australia"));
ok("details: 3D canvas present", !!(await page.$("#viewerCanvas canvas")));
ok("details: map links", (await page.textContent("#mapArea")).includes("Get directions"));
await page.click("#bookNow"); await page.waitForSelector("#viewerLoading.done", { timeout: 90000 });
ok("booking: on booking page", page.url().includes("booking.html?event=EV-001"));
await page.selectOption("[data-section]", "PA"); await page.waitForTimeout(2500);
let box = await (await page.$("#viewerCanvas canvas")).boundingBox();
async function clickSeat() {
  for (let y = 0.25; y <= 0.9; y += 0.04) for (let x = 0.15; x <= 0.85; x += 0.04) {
    await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
    if ((await page.$$("#selectedList .selected-item")).length > 0) return true;
  }
  return false;
}
ok("booking: clicking a 3D seat selects it", await clickSeat());
await page.screenshot({ path: "/tmp/shots/selected.png" });
const seatText = await page.textContent("#selectedList");
ok("booking: selected seat shows section/row/price", /Rs/.test(seatText));
await page.fill("#custName", "E2E Tester"); await page.fill("#custEmail", email);
await page.click("#reserveBtn"); await page.waitForSelector("#stepConfirm:not(.hidden)");
ok("booking: reservation shows server booking id", (await page.textContent("#holdId")).startsWith("EVT-"));
ok("booking: countdown running", /\d\d:\d\d/.test(await page.textContent("#holdTimer")));
await page.click("#confirmBtn"); await page.waitForURL(/ticket\.html/);
await page.waitForSelector("#ticketArea:not(.hidden)");
ok("ticket: shown after confirm", true);
await page.screenshot({ path: "/tmp/shots/ticket.png" });
await page.click("#btnVerify"); await page.waitForSelector("#verifyBox h3");
ok("ticket: server verification valid", (await page.textContent("#verifyBox h3")).includes("Valid"));
const [download] = await Promise.all([page.waitForEvent("download"), page.click("#btnPng")]);
ok("ticket: PNG download", download.suggestedFilename().endsWith(".png"));
const [pdf] = await Promise.all([page.waitForEvent("download"), page.click("#btnPdf")]);
ok("ticket: PDF download", pdf.suggestedFilename().endsWith(".pdf"));

await page.goto(base + "/my-bookings.html"); await page.fill("#lookupEmail", email); await page.click("#lookupForm button");
await page.waitForSelector(".booking-card");
ok("my bookings: booking listed as Confirmed", (await page.textContent(".booking-card")).includes("Confirmed"));
await page.click("[data-cancel]"); await page.click('[data-answer="yes"]'); await page.waitForTimeout(1200);
ok("my bookings: cancelled status", (await page.textContent(".booking-card")).includes("Cancelled"));

await page.goto(base + "/"); await page.keyboard.press("Control+Shift+A"); await page.waitForSelector("#adminLoginForm");
await page.fill("#adminUser", "admin"); await page.fill("#adminPass", "wrong"); await page.click("#adminSubmit");
await page.waitForFunction(() => document.getElementById("adminLoginError").textContent.length > 0);
ok("admin: wrong password rejected", true);
await page.fill("#adminPass", "Eventra@2026"); await page.click("#adminSubmit"); await page.waitForURL(/admin\.html/);
await page.waitForSelector(".stat-grid .stat");
ok("admin: dashboard stats", (await page.$$(".stat")).length >= 8);
await page.click('[data-tab="events"]'); await page.waitForSelector("#evTable table");
await page.click("#addEventBtn");
await page.fill('#eventForm [name="title"]', "UI Test Event"); await page.fill('#eventForm [name="date"]', "2027-06-01");
await page.fill('#eventForm [name="time"]', "18:30");
for (const input of await page.$$("[data-price]")) await input.fill("1000");
await page.click("#eventForm .btn.primary"); await page.waitForFunction(() => document.getElementById("evTable")?.textContent.includes("UI Test Event"));
ok("admin: event created via UI", (await page.textContent("#evTable")).includes("UI Test Event"));
await page.fill("#evSearch", "UI Test Event");
await page.click("[data-edit]"); await page.fill('#eventForm [name="title"]', "UI Test Event Edited"); await page.click("#eventForm .btn.primary");
await page.waitForFunction(() => document.getElementById("evTable")?.textContent.includes("Edited"));
ok("admin: event edited via UI", true);
await page.fill("#evSearch", "Edited"); await page.click("[data-delete]"); await page.click('[data-answer="yes"]');
await page.waitForFunction(() => !document.getElementById("evTable")?.textContent.includes("Edited"));
ok("admin: event deleted via UI", true);
for (const t of ["venues", "seats", "bookings", "reports"]) { await page.click(`[data-tab="${t}"]`); await page.waitForTimeout(1200); ok("admin: tab " + t + " renders", (await page.textContent("#adminMain")).length > 50); }
await page.setViewportSize({ width: 390, height: 800 });
await page.goto(base + "/"); await page.waitForTimeout(800); await page.screenshot({ path: "/tmp/shots/mobile-home.png" });
console.log("console errors:", errors.length, errors.slice(0, 5));
console.log("RESULT", pass, "passed", fail, "failed");
await browser.close();
