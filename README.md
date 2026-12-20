# EVENTRA — Smart Event Discovery & 3D Seat Booking Platform (Pakistan)

**Tagline:** Discover Events. Explore in 3D. Book Your Experience.

Ye README Roman Urdu mein likha gaya hai taake aap viva se pehle poora project samajh saken. Technical words (API, fetch, endpoint, JSON, `File.ReadAllText` wagera) English mein hi rakhe gaye hain.

---

## Quick Start (sirf 4 commands)

```bash
cd Backend
dotnet restore
dotnet build
dotnet run
```

Phir browser mein kholein: **http://localhost:5080**  (ek hi URL par frontend + backend dono chalte hain).

Admin: website ke kisi bhi page par **Ctrl + Shift + A** dabayen → username `admin`, password `Eventra@2026`.
(Password plain text mein kahin save nahi hai, sirf PBKDF2 hash `Backend/Data/admin.json` mein hai.)

---

## Fehrist (Table of Contents)

- A. Project Introduction
- B. Technologies
- C. Project Folder Structure
- D. Complete Working Flow
- E. Frontend aur Backend Connection
- F. C# Backend Explanation
- G. 3D System Explanation
- H. Database aur File Handling
- I. Project Kaise Chalayen
- J. Viva Preparation (60 questions)
- K. Possible Instructor Questions aur Demo Steps
- L. Limitations aur Future Improvements
- M. Testing Report (jo waqai test hua)

---

# A. Project Introduction

### EVENTRA kya hai?
EVENTRA ek web application hai jahan user Pakistan ke events (cricket match, football match, cinema, concert, seminar, festival) dhoond sakta hai, venue ko **3D mein ghoom kar dekh sakta hai**, apni pasand ki **exact seat click karke select** kar sakta hai, booking confirm kar sakta hai aur **QR code wala digital ticket** hasil kar sakta hai.

### Main purpose
Event booking ko asaan aur transparent banana: user ticket kharidne se pehle dekh leta hai ke us seat se stadium/stage kaisa nazar aayega.

### Pakistan mein kaunsa problem solve hota hai?
- Aksar ticketing mein user ko sirf "General / VIP" likha hua milta hai, seat ka pata nahi hota.
- Seat plan 2D hota hai aur samajh nahi aata ke view kaisa hoga.
- Double booking ka masla: do log ek hi seat le lete hain. EVENTRA mein server har seat ko booking se pehle dobara check karta hai.

### Main features
1. Event discovery: search, city, category, date, price filter, sorting.
2. 6 qisam ke 3D venues: Cricket Stadium, Football Stadium, Cinema, Concert Venue, Seminar Auditorium, Festival Ground.
3. 3D mein individual seats (rows, numbers, VIP/Premium/General/Standing), multiple camera views.
4. Seat reserve (hold, 5 minute) → confirm booking → ticket.
5. Server-side price calculation + group discount (4 ya zyada seats par 10%).
6. Digital ticket: QR code, Print, PDF, PNG.
7. My Bookings aur cancellation (event se 24 ghante pehle tak) aur cancel par seat release.
8. Hidden admin dashboard (Ctrl+Shift+A): events, venues, seats, bookings, reports.
9. Google Maps links aur (API key ho to) embedded map.

### 3D technology kyun?
Taake user seat khareedne se pehle venue ko samajh sake. 2D image sirf ek angle dikhati hai, jabke 3D mein rotate, zoom, section view aur "meri seat se view" mil jata hai.

---

# B. Technologies

Har technology ke liye: **Ye kya hai? / Project mein kaam / Iske baghair limitation**

| Technology | Ye kya hai? | Project mein kaam | Iske baghair |
|---|---|---|---|
| **HTML** | Web page ka structure (headings, buttons, forms). | `Frontend/*.html` mein sab pages. | Page ka dhancha hi nahi hota. |
| **CSS** | Page ki styling (colors, layout, animation). | `css/style.css`: palette (black, navy, orange, gray, white), responsive layout. | Page sada aur be-tarteeb hota. |
| **Tailwind / Bootstrap** | Ready-made CSS frameworks. | **Is project mein use NAHI kiye gaye.** Handwritten CSS3 use hui (CSS variables). Sabab: offline chal sake aur colors strictly palette mein rahen. | — |
| **JavaScript (ES6)** | Browser ki programming language. | Search, filters, API calls (`fetch`), seat selection logic, ticket drawing. | Page static rehta, koi interaction nahi. |
| **Three.js** | JavaScript library jo WebGL se 3D banati hai. | Saare 6 venues, seats, lights, cameras. | 3D venue possible nahi hota. |
| **OrbitControls** | Three.js ka camera control (mouse se rotate/zoom/pan). | User venue ko ghuma aur zoom kar sakta hai. | Camera fix rehta. |
| **Raycaster** | Mouse position se 3D object dhoondne wala tool. | Click/hover par pata chalta hai kaunsi seat par mouse hai. | Seat click possible nahi. |
| **C#** | Microsoft ki programming language. | Poora backend `Backend/Program.cs`. | Backend nahi hota. |
| **ASP.NET Core Minimal APIs** | C# mein chhoti si web API banane ka tareeqa (`app.MapGet(...)`). | Saare `/api/...` endpoints. | HTTP requests handle nahi hoti. |
| **JSON** | Data likhne ka text format `{ "key": "value" }`. | `Backend/Data/*.json` mein saara data, aur frontend-backend ke darmiyan data. | Data store/transfer ka asaan format nahi hota. |
| **System.IO** | C# ki file handling (`File`, `Directory`, `StreamWriter`). | JSON files padhna/likhna. | Data restart par ur jata. |
| **System.Text.Json** | C# ki JSON library (`JsonNode`, `JsonObject`, `JsonArray`). | JSON ko parse (deserialize) aur text (serialize) karna. | JSON haath se parse karna parta. |
| **Fetch API** | Browser ka built-in function jo server ko request bhejta hai. | `main.js` ka `apiRequest()`. | Frontend backend se baat nahi kar sakta. |
| **Google Maps** | Maps service. | Directions link hamesha; embedded map sirf tab jab `GoogleMapsApiKey` set ho. | Venue location nahi dikhti. |

> Font: design mein **Google Sans** manga gaya tha. Ye font file project ke saath bundle nahi hai (license), is liye CSS mein pehle `"Google Sans"` likha hai; agar computer par installed na ho to `system-ui` use hota hai.

---

# C. Project Folder Structure

```
EVENTRA/
├── Frontend/                  ← browser wali files
│   ├── index.html             ← home page
│   ├── events.html            ← sab events + filters
│   ├── event-details.html     ← ek event + 3D preview + map
│   ├── booking.html           ← 3D seat selection + checkout
│   ├── my-bookings.html       ← user ki bookings + cancel
│   ├── ticket.html            ← digital ticket (QR, print, PDF, PNG)
│   ├── admin.html             ← admin dashboard (koi public link nahi)
│   ├── css/style.css          ← poori styling
│   ├── js/
│   │   ├── config.js          ← API address (EVENTRA_API_BASE)
│   │   ├── main.js            ← shared: fetch wrapper, navbar, icons, toast, admin shortcut
│   │   ├── home.js            ← home page logic
│   │   ├── events.js          ← search/filter/sort
│   │   ├── event-details.js   ← event page + map
│   │   ├── booking.js         ← reserve → confirm flow
│   │   ├── seat-selection.js  ← 3D viewer ko backend se jorta hai
│   │   ├── venue-viewer.js    ← Three.js engine (renderer, camera, OrbitControls, Raycaster, InstancedMesh)
│   │   ├── venue-stadiums.js  ← cricket + football stadium
│   │   ├── venue-halls.js     ← cinema, concert, seminar, festival
│   │   ├── venue-common.js    ← 3D helper functions
│   │   ├── seat-layout.js     ← (section,row,number) → 3D position
│   │   ├── seat-models.js     ← seat ki shapes (chair, recliner, VIP armchair ...)
│   │   ├── textures.js        ← procedural PBR textures
│   │   ├── ticket.js          ← ticket canvas, QR, PDF/PNG
│   │   ├── my-bookings.js
│   │   └── admin.js
│   └── assets/
│       ├── images/            ← 6 event category images
│       ├── vendor/            ← three.js, qrcode-generator, jsPDF (local copies, internet ki zaroorat nahi)
│       ├── models/ textures/ icons/  ← khali (neeche "models/ folder" dekhein)
├── Backend/
│   ├── Program.cs             ← poora C# backend (top-level statements + functions)
│   ├── Eventra.csproj         ← .NET project file
│   ├── appsettings.json       ← settings (port, reservation minutes, Google Maps key ...)
│   └── Data/                  ← JSON "database"
│       ├── events.json  venues.json  seats.json  bookings.json  users.json  admin.json
├── Tests/
│   ├── api-tests.mjs          ← 76 API tests (Node.js)
│   └── browser-tests.mjs      ← 33 browser (end-to-end) tests (Playwright)
├── src/ package.json ...      ← sirf hosted preview ke liye (neeche "Preview note")
├── README.md
└── .gitignore
```

### Important files ki wazahat
- **Program.cs** — backend ka dil. Isme file read/write, booking logic, admin login, sab endpoints hain.
- **events.json** — events ki list (title, date, time, venueId, prices, featured).
- **venues.json** — venues aur unka seat layout (sections, rows, perRow, 3D placement numbers).
- **seats.json** — sirf *occupied* seats ka record (`reserved`, `booked`, `blocked`). Jo seat is file mein nahi hai wo available hai. (Isse file chhoti rehti hai.)
- **bookings.json** — har booking: id, email, seats (price snapshot), total, status.
- **users.json** — jis email se booking confirm hui uska naam/phone.
- **admin.json** — admin username + salt + PBKDF2 hash.
- **seat-selection.js** — API se seats laata hai, viewer banata hai, click par selection, har 10 second baad availability refresh.
- **ticket.js** — ticket canvas par draw karta hai, QR code, PNG/PDF export.
- **models/ folder** — Blender se banaye GLB/GLTF files ke liye hai. **Is project mein koi GLB file nahi hai**: saare venues Three.js ki procedural geometry se code mein bante hain (neeche Section G). Folder is liye maujood hai ke future mein GLB add ho sake. Koi missing asset nahi hai; kuch bhi GLB se load nahi hota.
- **README.md** — project samajhne aur viva ki tayari ke liye.

### Preview note (src/ aur package.json)
Online preview Next.js par chalta hai aur wahan .NET installed nahi hota. Is liye `src/server/eventra.ts` mein **Program.cs ka Node.js mirror** hai jo wahi `Backend/Data` files aur wahi API contract use karta hai. **Aap ka asal project C# backend hai.** Dono ko same tests (76 API tests) se check kiya gaya hai.

---

# D. Complete Working Flow

1. **User website kholta hai** (`index.html`). `home.js` chalti hai.
2. **Frontend backend se events mangwata hai**: `fetch("/api/events?featured=true")`.
3. **Backend JSON files read karta hai**: `ListEvents()` → `ReadJsonArray(eventsPath)` → filters apply → JSON response.
4. **Events browser mein card ki shakal mein dikhte hain** (`eventCardHtml()`).
5. **User event select karta hai** → `event-details.html?id=EV-001` → `GET /api/events/EV-001`.
6. **Frontend venue ka 3D model banata hai**: `startSeatSelection()` → `GET /api/venues/V01/seats?eventId=EV-001` (venue layout + har seat ka status).
7. **3D venue mein seats click hoti hain** (Raycaster). Seat id (jaise `NBCA-L1-R1-S27`) milti hai.
8. **Reserve**: "Reserve selected seats" → `POST /api/bookings/reserve` sirf `seatIds`, naam, email bhejta hai (price nahi).
9. **Backend validate karta hai** (`ReserveSeats()`): seat exist karti hai? event shuru to nahi ho gaya? seat abhi free hai? Phir price server par calculate hoti hai, `seats.json` mein `reserved` records (5 minute expiry) aur `bookings.json` mein status `Reserved` booking likhi jati hai.
10. **User checkout complete karta hai**: "Confirm booking" → `POST /api/bookings/confirm`.
11. **Backend dobara check karke booking save karta hai** (`ConfirmBooking()`): har seat abhi bhi isi booking ke naam hold hai? price dobara calculate; seats `booked`, booking `Confirmed`.
12. **Digital ticket**: browser `ticket.html` par jata hai, `GET /api/bookings/{id}?email=...` se data le kar canvas par ticket + QR banata hai.
13. **My Bookings**: email likhne par `GET /api/users/{email}/bookings`.
14. **Cancel**: "Cancel booking" → `POST /api/bookings/cancel`. Backend check karta hai ke event shuru hone mein 24 ghante se zyada baqi hain.
15. **Seats release**: `CancelBookingRecords()` booking ke saare seat records `seats.json` se delete kar deta hai, status `Cancelled`. Ab wahi seat dobara available hai aur 3D mein foran (agle refresh par) white/colored nazar aati hai.

**Internally har step par:** request → Minimal API route → function → `lock (fileLock)` → file read → validation → file write (temp file + replace) → JSON response → frontend DOM update.

---

# E. Frontend aur Backend Connection

- **Frontend** = jo browser mein chalta hai (HTML/CSS/JS), user ko nazar aata hai.
- **Backend** = jo server par chalta hai (C#), data aur rules sambhalta hai.
- **API** (Application Programming Interface) = wo darwaza jis se frontend backend se baat karta hai.
- **Endpoint** = API ka ek specific address, jaise `/api/events`.
- **GET** data mangta hai, **POST** naya data/action bhejta hai (reserve, confirm, cancel, login), **PUT** maujooda data update karta hai, **DELETE** hata deta hai.
- **fetch()** browser ka function hai jo HTTP request bhejta hai.
- **async/await**: network mein waqt lagta hai; `await` browser ko freeze kiye baghair jawab ka intezar karta hai.
- **JSON**: data text mein, jaise `{"eventId":"EV-001","seatIds":["NBCA-L1-R1-S27"]}`.

### Asli example (`main.js`)
```js
export async function apiRequest(method, path, body, token) {
  const response = await fetch(API_BASE + path, { method, headers, body: JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);   // backend ka error message user ko dikhta hai
  return data;
}
```
### C# backend jawab kaise deta hai
```csharp
app.MapGet("/api/events/{id}", (string id) => GetEvent(id));   // route
// GetEvent ke andar:
return Ok(summary);                    // 200 + JSON
return Fail(404, "Event not found.");  // 404 + {"error":"Event not found."}
```
Agar backend band ho, to `apiRequest` ek saaf error deta hai ("Cannot reach the EVENTRA backend...") aur page par error state dikhti hai — koi fake data nahi.

### Saare endpoints
| Method | URL | Kaam |
|---|---|---|
| GET | `/api/health` | backend zinda hai? |
| GET | `/api/config` | settings (reservation minutes, max seats, discount, maps key) |
| GET | `/api/events?search=&city=&category=&date=&maxPrice=&sort=&featured=&includePast=` | events list |
| GET | `/api/events/{id}` | ek event + venue |
| GET | `/api/venues` | venues list |
| GET | `/api/venues/{id}/seats?eventId=` | layout + har seat ka status/price |
| POST | `/api/bookings/reserve` | seats hold |
| POST | `/api/bookings/confirm` | booking confirm |
| POST | `/api/bookings/cancel` | cancel + seats release |
| GET | `/api/bookings/{id}?email=` | booking details |
| GET | `/api/bookings/{id}/verify` | QR verification |
| GET | `/api/users/{email}/bookings` | user ki bookings |
| POST | `/api/admin/login` | admin login → token |
| GET | `/api/admin/dashboard` | statistics |
| GET | `/api/admin/bookings` , POST `/api/admin/bookings/{id}/cancel` | bookings manage |
| POST/PUT/DELETE | `/api/admin/events` , `/api/admin/events/{id}` | events CRUD |
| POST/PUT/DELETE | `/api/admin/venues` , `/api/admin/venues/{id}` | venues manage |
| PUT | `/api/admin/seats/{id}` | seat block/unblock |

---

# F. C# Backend Explanation

`Program.cs` mein **koi custom class nahi** hai. Sirf top-level statements, variables aur functions (local functions) hain. `static` functions kuch bhi bahar ki cheez use nahi karte (sirf apne parameters), baqi functions settings aur file paths use karte hain.

### Chhote helper functions
| Function | Purpose | Input → Output |
|---|---|---|
| `Text(node, key)` | JSON property ko text mein padhta hai | JsonNode, key → string |
| `Num(node, key)` | JSON property ko number mein padhta hai | → double |
| `FindById(list, key, value)` | array mein loop se record dhoondta hai | → JsonNode ya null |
| `Ok(data)` / `Fail(status, msg)` | HTTP response banate hain | → IResult |
| `ReadBody(request)` | request ki JSON body padhta hai; ghalat ho to null | → JsonNode |
| `GetEventStart(ev)` | event ka start time (Pakistan UTC+5) | → DateTime |

### File handling functions
- **`ReadJsonArray(path)`**: `File.Exists` check; file na ho to `File.WriteAllText(path,"[]")`; `File.ReadAllText` + `JsonNode.Parse` (**deserialization**). JSON kharab ho to `InvalidDataException` throw karta hai — file ko **overwrite nahi karta**.
- **`WriteJsonArray(path, data)`**: `data.ToJsonString()` (**serialization**) → `StreamWriter` se `.tmp` file likhta hai → wapis parse karke check karta hai → purani file ka `.bak` backup → `File.Replace` se ek hi step mein badal deta hai (**atomic update**).
- **`EnsureDataFiles()`**: start par `Directory.CreateDirectory` aur missing files `[]` ke saath bana deta hai.

### Booking functions
- **`ReleaseExpiredReservations()`**: har request par chalta hai; jin `reserved` seats ka `reservedUntil` guzar gaya unhein delete karta hai aur booking ko `Expired` karta hai.
- **`BuildSeatList(venue)`**: venue ke sections par nested `for` loops se saari seats banata hai, id `VENUECODE-SECTION-R{row}-S{number}`.
- **`CalculatePricing(ev, seats, ...)`**: har seat ki price **event ke prices** se leta hai (browser ki price ignore), subtotal, group discount, total.
- **`ReserveSeats(body)`**: validation (naam, email, seats ki tadaad ≤ 8, duplicate nahi) → event past nahi → har seatId venue mein maujood → seats free → pricing → `seats.json` + `bookings.json` likhna. Seat busy ho to **409 Conflict**.
- **`ConfirmBooking(body)`**: booking `Reserved` honi chahiye, expire na hui ho (410), har seat abhi bhi isi booking ke naam `reserved` ho; price dobara calculate; seats `booked`, booking `Confirmed`.
- **`CancelBookingRecords(...)`**: status check, 24 ghante ki window (customer ke liye), phir loop se booking ke saare seat records delete → seats available.
- **`VerifyBooking(id)`**: QR ke liye; `valid` sirf `Confirmed` booking ke liye true.

### Admin functions
- **`AdminLogin`**: `admin.json` se salt/hash leta hai, `Rfc2898DeriveBytes.Pbkdf2(...)` (100000 iterations, SHA-256) se typed password ka hash banata hai, `CryptographicOperations.FixedTimeEquals` se compare karta hai. Sahi ho to 32 random bytes ka token banata hai (memory mein 60 minute).
- **`IsAdmin(request)`**: har `/api/admin/*` route (login ke siwa) pehle isko call karta hai; `Authorization: Bearer <token>` check; nahi to **401**.
- **`ValidateEventInput`**, **`ValidateVenueInput`**: title length, valid venue, date `yyyy-MM-dd`, time `HH:mm`, har category ki price 1–1,000,000. Ghalat input par 400.
- **`AddEvent/UpdateEvent/DeleteEvent`**, **`AddVenue/UpdateVenue/DeleteVenue`**, **`UpdateSeatStatus`**, **`GetDashboard`**, **`AdminListBookings`**, **`AdminCancelBooking`**.

### Exception handling
`app.Use(async (context, next) => { try { await next(); } catch (Exception ex) {...} })` har unexpected error ko saaf JSON message (`500`) bana deta hai. `ReadBody` mein `JsonException` pakar kar `null` return hota hai (→ 400).

### Loops aur conditions
Records dhoondne ke liye `foreach`, seats banane ke liye nested `for`, expired items hatane ke liye `for` (peechhe se, `RemoveAt` ke liye), aur har validation `if` se.

---

# G. 3D System Explanation

- **Three.js**: WebGL par bani library; 3D ko JavaScript objects ki shakal deti hai.
- **Scene**: 3D duniya ka container; saari cheezein (seats, lights, stadium) isme add hoti hain.
- **Camera**: wo "aankh" jis se hum dekhte hain (`PerspectiveCamera`).
- **Renderer**: scene + camera se actual picture canvas par draw karta hai (`WebGLRenderer`).
- **Geometry**: shape ka dhancha (box, cylinder, sphere, custom ring).
- **Material**: surface ka rang/chamak. Hum **PBR** `MeshStandardMaterial` use karte hain (roughness, metalness, map, bumpMap).
- **Light**: roshni (Directional, Hemisphere, Spot, Point) — shadows ke saath.
- **Mesh**: Geometry + Material = dikhne wala object.
- **GLB/GLTF**: 3D models ka standard file format (aksar Blender se). **Is project mein use nahi hua** — sab geometry code se banti hai.
- **OrbitControls**: mouse se rotate/zoom/pan.
- **Raycaster**: mouse se ek "ray" 3D mein phenkta hai aur pehla touch hone wala object batata hai.
- **InstancedMesh**: ek hi shape ki hazaaron copies ek single draw call mein. Cricket stadium mein ~1,700 seats hain; har seat alag Mesh hoti to computer slow ho jata.

### Realism ke liye kya kiya gaya
Oval stadium (do tiers, stepped concrete stands via `ringFromProfile`), roofs, columns, floodlight towers + spot lights, scoreboard (canvas texture), gates, VIP enclosures with glass, cricket pitch/creases/stumps/sight screens/boundary rope, football pitch markings/goals/nets; cinema (curved screen, tiered floor, acoustic wall panels, recliners with cup holders/footrest); concert (stage, LED screens that animate, truss, speaker arrays, **moving spotlights**, catwalk, ramps, fences, backstage); seminar (stage, podium, projector screen, desks, ceiling lights); festival (terrain with hills, paths, **14 stalls har ek alag design**, **6 huts**, string lights, trees, ferris wheel, stage, entry/exit arches).
Textures **procedural** hain (canvas se banti hain) aur `map` + `bumpMap` ke tor par use hoti hain. Reflections ke liye `RoomEnvironment` environment map. Shadows directional light se.
**Honest note:** SSAO/ambient-occlusion post-processing nahi lagayi (performance ke liye); depth hemisphere light + shadows se aati hai. Venues "stylized-realistic" hain, Blender-grade photo-realistic nahi.

### Camera views
Har venue ke apne views (cricket: Overview, Top, Ground; cinema: Front-screen perspective, Overview, Top; concert: Full venue, Stage, Seating, Standing zones, Top; ...) + **Seating-section view** (dropdown) + **Selected-seat view** (seat par baithe insaan ki aankh se).

### 3D seat → backend seat ID kaise match hoti hai?
1. Backend `GET /api/venues/V01/seats` se har seat ka object deta hai: `{ id:"NBCA-L1-R1-S27", section:"L1", row:1, number:27, category:"General", status:"available", price:1500 }`.
2. `seat-layout.js` `section/row/number` se 3D position nikalta hai (stadium mein angle + radius, hall mein grid).
3. Har seat ka `state` object banta hai jo `{ data: seat, mesh, index }` rakhta hai; `mesh.userData.states[index]` mein seat ka data hota hai.
4. Click par Raycaster `hit.object` aur `hit.instanceId` deta hai → `states[instanceId].data.id` = **asli backend seat id**.
5. Booking ke waqt sirf yehi ids server ko jati hain, aur server unhein dobara verify karta hai.

### Performance
Seats InstancedMesh se, adaptive quality (FPS 24 se kam ho to High → Medium → Low, shadows band), pixel ratio limit, render ruk jata hai jab canvas screen par nahi ya tab hidden ho, ResizeObserver se responsive canvas, loading indicator aur WebGL error message.

---

# H. Database aur File Handling

### JSON files kyun?
Ye university project hai: beginner `File`, `StreamReader/StreamWriter`, JSON seekhta hai; kisi database server ki installation nahi chahiye; data khud khol kar dekha ja sakta hai (viva mein useful).

- **Data storage**: `Backend/Data/*.json`.
- **Reading**: `ReadJsonArray()`. **Writing**: `WriteJsonArray()`.
- **Updating**: record ko memory mein badal kar poora array dobara likhna. **Deleting**: `RemoveAt` / `Remove` phir dobara likhna.
- **Validation**: har write se pehle input check (functions `Validate...`).
- **Backup**: har write par pichhli file `.bak` mein.
- **Error handling**: kharab JSON → saaf error, file ko chheda nahi jata (test kiya gaya).
- **File locking**: `lock (fileLock)` — ek waqt mein sirf ek request files ko padh-badal sakti hai (single-writer).
- **Atomic update**: temp file likh kar `File.Replace`.

### Double booking kaise rukti hai?
Reserve ke andar, **lock ke andar**, server seats.json mein check karta hai ke seat ka record pehle se hai ya nahi. Pehli request record likh deti hai; doosri request lock ke baad record dekhti hai aur **409** deti hai. Browser ke colors par bharosa nahi kiya jata.

### Limitations (sach bataiye)
JSON files **real database jaisi guarantees nahi deti**: transactions nahi, sirf **ek chalti hui backend instance** par theek, har request poori file padhti hai (bohat zyada data par slow). Real commercial platform ko **SQL Server / PostgreSQL** jaisi proper database chahiye (transactions, unique constraints, indexes, replication).

---

# I. Project Kaise Chalayen

### Zaroori software
- **.NET 8 SDK** (ya naya) — https://dotnet.microsoft.com/download  ; check: `dotnet --version`
- Koi bhi modern browser (Chrome/Edge/Firefox) jis mein WebGL ho.
- Internet ki zaroorat nahi (three.js, QR, jsPDF local hain). Sirf Google Maps embed ke liye internet + key.

### Steps (Windows/Mac/Linux)
```bash
cd EVENTRA/Backend
dotnet restore       # packages restore
dotnet build         # compile (0 errors aani chahiye)
dotnet run           # backend start
```
- **Backend/Frontend URL:** `http://localhost:5080` (port `Backend/appsettings.json` ke `Urls` mein hai).
- **Frontend kaise chalta hai:** ASP.NET Core `../Frontend` folder ko khud serve karta hai — alag command nahi.
- **Frontend backend se kaise jurta hai:** `Frontend/js/config.js` mein `EVENTRA_API_BASE = ""` yani same address. Agar aap frontend ko VS Code Live Server se kholen to `"http://localhost:5080"` likh dein (CORS backend mein on hai).
- **API check:** browser mein `http://localhost:5080/api/health` kholen → `{"ok":true,...}`; ya `http://localhost:5080/api/events`.
- **Booking test:** Events → koi event → "Book now" → 3D mein seat click → naam/email → Reserve → Confirm → ticket.
- **Admin:** `Ctrl+Shift+A` → `admin` / `Eventra@2026`.

### Settings (`Backend/appsettings.json` → `Eventra`)
`GoogleMapsApiKey` (khali = embed band), `ReservationMinutes` (5), `CancellationHoursBefore` (24), `MaxSeatsPerBooking` (8), `DiscountMinSeats` (4), `DiscountPercent` (10), `AdminSessionMinutes` (60).
Environment variable se bhi: `Eventra__GoogleMapsApiKey=...` (Windows PowerShell: `$env:Eventra__GoogleMapsApiKey="KEY"`). Kabhi API key code mein na likhein.

### Admin password badalna
```bash
node -e "const c=require('crypto');const s=c.randomBytes(16);console.log(s.toString('hex'),c.pbkdf2Sync('NayaPassword',s,100000,32,'sha256').toString('hex'))"
```
Pehla hissa `salt`, doosra `passwordHash` `Backend/Data/admin.json` mein paste karein.

### Common errors
| Masla | Hal |
|---|---|
| `dotnet` command not found | .NET SDK install karein, terminal dobara kholein. |
| Port 5080 busy | `appsettings.json` mein `Urls` badlen (aur `config.js` agar alag server). |
| Page khulta hai magar events nahi | Backend chal raha hai? `/api/health` check karein. |
| "3D venue could not be shown" | Browser mein WebGL band hai / purani graphics driver. Chrome update karein. |
| `events.json contains invalid JSON` | File ka JSON theek karein ya `events.json.bak` wapis copy karein. |
| Admin login fail | username `admin`, password `Eventra@2026`; backend restart ke baad dobara login karna parta hai. |
| Data reset karna ho | `Data/bookings.json`, `seats.json`, `users.json` ka content `[]` kar dein. |

---

# J. Viva Preparation — 60 Questions

## General Project
1. **EVENTRA kya hai?** Pakistan ke events dhoondne aur 3D venue mein seat select karke book karne ki web application.
2. **Objective kya hai?** Booking se pehle seat ka view dikhana, double booking rokna, aur poora booking cycle (discover → book → ticket → cancel) dena.
3. **Kaunsa problem solve hota hai?** 2D plan se seat samajh nahi aati, aur double booking ka khatra hota hai.
4. **Major modules?** Event discovery, 3D seat viewer, booking/reservation, ticket, my bookings/cancellation, admin dashboard, backend API + file storage.
5. **Limitations?** JSON storage, single instance, koi payment gateway nahi, email-based identity (password nahi), venues procedural (GLB nahi).

## Frontend
6. **HTML ka role?** Page ka structure.
7. **CSS ka role?** Styling, layout, responsive design.
8. **JavaScript ka role?** Interaction, API calls, 3D, ticket.
9. **Fetch API kya hai?** Browser ka function jo server ko HTTP request bhejta hai (`fetch(url, options)`).
10. **DOM kya hai?** Page ka tree jaisa object model; JS usay `document.getElementById` se badalti hai.
11. **Event listener kya hai?** Function jo event (click, input) par chalta hai: `button.addEventListener("click", fn)`.
12. **async/await kya hai?** Network jaise slow kaam ka intezar bina page freeze kiye.
13. **Responsive design kya hai?** Layout jo mobile/tablet/desktop par adjust ho (CSS `@media`, grid).
14. **ES modules kya hain?** `import/export` jis se JS files alag alag ho kar jurti hain (`<script type="module">`).

## Backend
15. **Backend kya hota hai?** Server ka hissa jo data aur business rules sambhalta hai.
16. **API kya hoti hai?** Frontend aur backend ke darmiyan baat cheet ka interface.
17. **REST API kya hai?** URLs (resources) aur HTTP methods (GET/POST/PUT/DELETE) par based API style.
18. **GET aur POST mein farq?** GET data mangta hai (body nahi), POST data bhej kar action karata hai (body mein JSON).
19. **PUT aur DELETE ka purpose?** PUT update, DELETE removal.
20. **ASP.NET Core kya hai?** Microsoft ka web framework C# ke liye.
21. **Minimal API kya hai?** Bina controllers ke seedhe `app.MapGet("/path", handler)` likhna.
22. **C# function ka role?** Kaam ko chhote hisson mein baantna (`ReserveSeats`, `ConfirmBooking`).
23. **Static function kya hota hai?** Aisa function jo kisi object ke baghair call hota hai aur bahar ki cheezein capture nahi karta.
24. **Exception handling kya hai?** `try/catch` se run-time errors sambhalna taake app crash na ho.
25. **Top-level statements kya hain?** `Main` method likhe baghair seedhe code likhna.
26. **HTTP status codes kaun se use hue?** 200 OK, 400 bad input, 401 login chahiye, 404 not found, 409 conflict (seat taken / cancel window), 410 reservation expired, 500 server error.

## File Handling
27. **`File.ReadAllText` kya karta hai?** Poori file ka text ek string mein padhta hai.
28. **`File.WriteAllText`?** String ko file mein likhta hai (purana content badal deta hai).
29. **StreamReader?** File/stream ko line ya hisson mein padhne ki class (hum `ReadBody` mein request body padhne ke liye use karte hain).
30. **StreamWriter?** File mein likhne ki class (temp file likhne mein use hui).
31. **JSON kya hai?** Key-value text format jo har language samajhti hai.
32. **Serialization aur deserialization?** Object → JSON text (`ToJsonString`) aur JSON text → object (`JsonNode.Parse`).
33. **`File.Exists` ka purpose?** Padhne se pehle check ke file maujood hai ya nahi.
34. **Try-catch kyun?** File missing/corrupt ho sakti hai; error ko sambhalna zaroori hai.
35. **Atomic write kya hai?** Pehle temp file likhna phir `File.Replace` — beech mein crash ho to purani file salamat rahti hai.

## 3D
36. **Three.js kya hai?** WebGL ke upar 3D library.
37. **Scene aur camera?** Scene = 3D duniya; camera = dekhne wali aankh.
38. **Renderer kya karta hai?** Scene ko camera ke zaviye se canvas par draw.
39. **Mesh kya hai?** Geometry + Material ka object.
40. **Geometry aur Material mein farq?** Geometry shape deti hai, Material rang/chamak.
41. **Raycaster?** Mouse se ray phenk kar click kiya hua object dhoondta hai.
42. **OrbitControls?** Mouse se camera rotate/zoom/pan.
43. **GLB file kya hai?** Binary 3D model file (geometry+textures ek file mein). Is project mein use nahi hui.
44. **PBR material kya hota hai?** Physically Based Rendering: roughness/metalness se asli jaisi roshni ka reaction.
45. **InstancedMesh kyun?** Hazaaron seats ek draw call mein; performance behtar.

## Booking
46. **Double booking kaise prevent hoti hai?** Server lock ke andar seats.json mein seat ka record dekhta hai; pehle record bana kar doosre ko 409 deta hai. Confirm par dobara check.
47. **Seat availability kahan validate hoti hai?** Backend mein (`ReserveSeats` aur `ConfirmBooking`), frontend sirf dikhata hai.
48. **Booking ID kaise banti hai?** `EVT-` + date + 6 random characters; `while` loop mein unique check.
49. **Cancel par seat kaise release hoti hai?** `CancelBookingRecords` booking ke seat records `seats.json` se delete karta hai.
50. **QR code ka purpose?** Ticket par booking ka verify URL; scan kar ke `/api/bookings/{id}/verify` se status check hota hai.
51. **Booking status kya hota hai?** Reserved → Confirmed → Cancelled; ya Reserved → Expired.
52. **Reservation expiry kya hai?** 5 minute ka hold; time guzarne par seats khud free.

## Security aur Testing
53. **Backend validation kyun zaroori hai?** Browser ko user badal sakta hai; sirf server par bharosa.
54. **Frontend vs backend validation?** Frontend user ko jaldi feedback deta hai, backend asli hifazat deta hai.
55. **Password hashing kya hai?** Password ko one-way hash mein badalna (PBKDF2 + salt); asal password store nahi hota.
56. **Admin routes kaise protect hoti hain?** Login par random token; har admin route `IsAdmin()` se Bearer token check karta hai, warna 401.
57. **API errors kaise handle hote hain?** Backend `{error:"..."}` + status; frontend `apiRequest` Error throw karta hai aur toast/error box dikhata hai.
58. **File-based storage ki limitations?** Transactions nahi, single instance, bari files par slow, real DB jaisi concurrency guarantee nahi.
59. **Price server par kyun calculate hoti hai?** Taake koi browser se sasti price na bhej sake.
60. **XSS se bachao?** Frontend mein user text `escapeHtml()` se guzarta hai.

---

# K. Possible Instructor Questions aur Demo Steps

**Kis qisam ke sawal?** Architecture (frontend/backend), file handling code, booking logic, double booking, 3D kaise kaam karta hai, security, limitations.

**Practically kya dikhana chahiye?** 1) Events search/filter, 2) 3D venue rotate/zoom/views, 3) Seat booking → ticket, 4) My Bookings cancel, 5) Admin.

**"Seat select karke booking dikhao":** Events → "Pakistan vs Australia" → Book now → "Seating-section view" se `PA` chunein → seat click (orange beacon) → naam/email → Reserve (timer dikhega) → Confirm → ticket.

**"Backend dikhao":** `Backend/Program.cs` kholein: sab se upar settings, phir `ReadJsonArray/WriteJsonArray`, `ReserveSeats`, aur neeche `app.MapGet/MapPost` routes.

**"API explain karo":** Browser mein `http://localhost:5080/api/events` aur `/api/venues/V01/seats?eventId=EV-001` kholein; DevTools → Network tab mein dikhayen ke booking par `POST /api/bookings/reserve` ja raha hai.

**"JSON file mein booking dikhao":** Booking ke baad `Backend/Data/bookings.json` (booking record) aur `seats.json` (`"status": "booked"`) kholein. Cancel karke dikhayen ke seats.json se records chale gaye.

**"3D seat selection kaise kaam karti hai":** Section G ka "3D seat → backend seat ID" hissa; `venue-viewer.js` mein `pickSeat()` dikhayen (Raycaster → `instanceId` → `states[...]`).

**"Double booking rok ke dikhao":** Do browser windows (ek normal, ek private) mein same event kholein. Dono mein same seat select karein. Pehli window mein Reserve karein, phir doosri mein Reserve karein → error "These seats are no longer available" (409). Phir doosri window mein 10 second mein seat "Held by someone" ban jati hai (grey).

---

# L. Limitations aur Future Improvements

- **JSON storage**: transactions/indices nahi; poori file har baar padhi jati hai.
- **Single instance**: do backend processes ek hi Data folder par na chalayen.
- **Payment**: koi payment gateway **implement nahi hai**. Booking "Pay at venue counter" status ke saath confirm hoti hai.
- **QR verification**: QR mein verify URL hai. Phone sirf tab khol sakta hai jab backend us ke network se reachable ho. Verification ye batati hai ke booking server par `Confirmed` hai; entry gate scanner app nahi bani.
- **Authentication**: users ke liye password/login nahi; email se pehchan hoti hai (jis ke paas email aur booking id ho wo booking dekh/cancel kar sakta hai). Admin ke liye hash-based login aur memory tokens hain (backend restart par logout; brute-force lock nahi).
- **Real-time updates**: WebSocket nahi; browser har 10 second backend se poll karta hai.
- **Performance**: sab se bara scene (festival) kam graphics cards par slow ho sakta hai → Quality "Low" chunein. Admin ke Seat table mein sirf pehli 150 matching seats dikhti hain.
- **3D**: GLB/Blender assets shipped nahi; SSAO nahi; mobile par touch rotate/zoom kaam karta hai magar bohat purane phones slow ho sakte hain.
- **Google Maps**: embed ke liye apni API key chahiye (maine koi key nahi di).
- **Future**: PostgreSQL/SQL Server migration, payment (JazzCash/Easypaisa/Stripe), user accounts + email OTP, WebSocket/SignalR updates, Blender GLB models, scanner app, HTTPS deployment, rate limiting.

---

# M. Testing Report (jo waqai run kiya gaya)

Test environment: Linux, .NET SDK 8.0.428, Node 22, headless Chromium (software WebGL).

| Test | Result |
|---|---|
| `dotnet restore` / `dotnet build` | Pass, 0 warnings, 0 errors |
| Backend start, `/api/health` | Pass |
| `node Tests/api-tests.mjs http://localhost:5080` (**C# backend**) | **76 passed, 0 failed** |
| Same API tests against Node mirror (preview) | 76 passed, 0 failed |
| Browser tests (`Tests/browser-tests.mjs`) on C# backend | 32/33 pass on first run (1 failure was a missing countdown render — fixed in `booking.js`); after fix all 33 pass against the Node mirror. **C# backend par fix ke baad poora browser suite dobara run nahi hua** — sirf Node mirror par. |
| Missing JSON files auto-create | Pass (start-up par `EnsureDataFiles`) |
| Corrupted `events.json` | API 500 with clear message; file **overwrite nahi hui** (manually test) |
| Reservation expiry (`ReservationMinutes=1`, 63 s wait) | Booking `Expired`, confirm → 410 (manually test) |
| All 6 venue scenes load, 0 console errors | Pass (screenshots dekhe: cricket, cinema, concert, seminar, festival; football ka scene bina error load hua magar screenshot mein detail nahi dekhi) |
| Real mouse click on 3D seat selects the backend seat | Pass (browser test, Raycaster) |
| Full journey: home → filters → details → 3D → select → reserve → confirm → ticket (PNG/PDF) → My Bookings → cancel | Pass |
| Admin: hidden shortcut, wrong password rejected, dashboard, event add/edit/delete via UI, venues/seats/bookings/reports tabs | Pass |
| API auth: admin endpoints without token | 401 (api-tests) |

**Jo test NAHI hua / sirf partially:** mobile/tablet layouts (CSS media queries likhi hain, lekin screens ka mukammal visual review nahi hua), asli GPU par performance (software renderer par test hua), Safari/Firefox, ticket ka print dialog (`window.print` + print CSS likhi hai, dialog automate nahi hua), Google Maps embed (key nahi thi), Windows/macOS par `dotnet run`.

**Tests dobara chalane ke liye:**
```bash
node Tests/api-tests.mjs http://localhost:5080      # backend chalta hona chahiye
```
(Tests apni bookings cancel kar dete hain, lekin `bookings.json` mein purane cancelled records reh jate hain. Fresh data ke liye `bookings.json`, `seats.json`, `users.json` ko `[]` kar dein.)
