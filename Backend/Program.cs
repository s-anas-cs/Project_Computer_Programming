// =====================================================================
// EVENTRA backend - ASP.NET Core Minimal API (procedural style)
//
// * No custom classes. Only top-level statements and simple functions.
// * Data is stored in JSON files inside the Data folder (System.IO).
// * JSON is handled with System.Text.Json (JsonNode / JsonObject / JsonArray).
// * Every file read/write happens inside lock(fileLock) so only ONE request
//   changes the files at a time (single-writer strategy).
//
// NOTE: JSON files are for an academic demo and ONE running backend instance.
// A real booking system must use a real database (SQL Server / PostgreSQL).
// =====================================================================
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Extensions.FileProviders;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddCors(options => options.AddDefaultPolicy(policy => policy.AllowAnyOrigin().AllowAnyHeader().AllowAnyMethod()));
var app = builder.Build();

// ---------------------------------------------------------------------
// 1. SETTINGS AND FILE PATHS
// ---------------------------------------------------------------------
var settings = app.Configuration.GetSection("Eventra");
int reservationMinutes = settings.GetValue<int>("ReservationMinutes", 5);
int cancellationHoursBefore = settings.GetValue<int>("CancellationHoursBefore", 24);
int maxSeatsPerBooking = settings.GetValue<int>("MaxSeatsPerBooking", 8);
int discountMinSeats = settings.GetValue<int>("DiscountMinSeats", 4);
int discountPercent = settings.GetValue<int>("DiscountPercent", 10);
int adminSessionMinutes = settings.GetValue<int>("AdminSessionMinutes", 60);
string googleMapsApiKey = settings["GoogleMapsApiKey"] ?? "";

// ContentRootPath is the Backend folder, so paths work from any working directory.
string dataFolder = Path.Combine(app.Environment.ContentRootPath, "Data");
string eventsPath = Path.Combine(dataFolder, "events.json");
string venuesPath = Path.Combine(dataFolder, "venues.json");
string seatsPath = Path.Combine(dataFolder, "seats.json");
string bookingsPath = Path.Combine(dataFolder, "bookings.json");
string usersPath = Path.Combine(dataFolder, "users.json");
string adminPath = Path.Combine(dataFolder, "admin.json");
string frontendFolder = Path.GetFullPath(Path.Combine(app.Environment.ContentRootPath, "..", "Frontend"));

object fileLock = new object();                                   // single-writer lock
Dictionary<string, DateTime> adminSessions = new Dictionary<string, DateTime>(); // token -> expiry (memory only)

// ---------------------------------------------------------------------
// 2. SMALL HELPER FUNCTIONS (text, numbers, time, responses)
// ---------------------------------------------------------------------

// Current time as ISO text, e.g. 2026-12-20T08:30:00.000Z
static string NowText() => DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

static string TimeToText(DateTime time) => time.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);

// Reads the ISO text back into a UTC DateTime
static DateTime ParseTime(string text) => DateTime.Parse(text, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal);

// Reads a property as trimmed text. Returns "" when missing.
static string Text(JsonNode node, string key)
{
    if (node == null) return "";
    JsonNode value = node[key];
    if (value == null) return "";
    return value.ToString().Trim();
}

// Reads a property as a number. Returns 0 when missing or invalid.
static double Num(JsonNode node, string key)
{
    double result;
    if (double.TryParse(Text(node, key), NumberStyles.Float, CultureInfo.InvariantCulture, out result)) return result;
    return 0;
}

// Finds the first object in the array whose property equals the value (or null).
static JsonNode FindById(JsonArray list, string key, string value)
{
    foreach (JsonNode item in list)
    {
        if (Text(item, key) == value) return item;
    }
    return null;
}

static IResult Ok(JsonNode data) => Results.Json(data);

static IResult Fail(int status, string message)
{
    JsonObject error = new JsonObject();
    error["error"] = message;
    return Results.Json(error, statusCode: status);
}

// Reads the request body as JSON. Returns null if the body is empty or invalid.
static async Task<JsonNode> ReadBody(HttpRequest request)
{
    try
    {
        using (StreamReader reader = new StreamReader(request.Body, Encoding.UTF8))
        {
            string text = await reader.ReadToEndAsync();
            if (text.Trim() == "") return null;
            JsonNode body = JsonNode.Parse(text);
            if (body is JsonObject) return body;
            return null;
        }
    }
    catch (JsonException)
    {
        return null;
    }
}

static string CategoryLabel(string venueType)
{
    if (venueType == "cricket") return "Cricket Stadium";
    if (venueType == "football") return "Football Stadium";
    if (venueType == "cinema") return "Cinema";
    if (venueType == "concert") return "Concert Venue";
    if (venueType == "seminar") return "Seminar Auditorium";
    if (venueType == "festival") return "Festival Ground";
    return "";
}

static bool IsValidEmail(string email) => email.Length <= 100 && Regex.IsMatch(email, @"^[^@\s]+@[^@\s]+\.[^@\s]+$");

// ---------------------------------------------------------------------
// 3. FILE HANDLING FUNCTIONS (System.IO + System.Text.Json)
// ---------------------------------------------------------------------

// Reads a JSON array file. Creates "[]" if the file is missing.
// If the file contains broken JSON it throws and we NEVER overwrite it.
static JsonArray ReadJsonArray(string path)
{
    if (!File.Exists(path))
    {
        File.WriteAllText(path, "[]");
        return new JsonArray();
    }
    string text = File.ReadAllText(path);
    try
    {
        JsonNode node = JsonNode.Parse(text);
        if (node is JsonArray list) return list;
        throw new InvalidDataException(Path.GetFileName(path) + " must contain a JSON array.");
    }
    catch (JsonException)
    {
        throw new InvalidDataException(Path.GetFileName(path) + " contains invalid JSON. Fix it or restore the .bak copy.");
    }
}

// Safe save: write a temp file, check that it can be read back, keep a .bak backup,
// then replace the real file in one step (so a crash cannot leave half-written data).
static void WriteJsonArray(string path, JsonArray data)
{
    string tempPath = path + ".tmp";
    string backupPath = path + ".bak";
    string json = data.ToJsonString(new JsonSerializerOptions { WriteIndented = true });

    using (StreamWriter writer = new StreamWriter(tempPath, false, new UTF8Encoding(false)))
    {
        writer.Write(json);
    }
    JsonNode.Parse(File.ReadAllText(tempPath)); // throws if the temp file is broken

    if (File.Exists(path)) File.Replace(tempPath, path, backupPath);
    else File.Move(tempPath, path);
}

// Creates the Data folder and any missing JSON file at start-up.
void EnsureDataFiles()
{
    Directory.CreateDirectory(dataFolder);
    string[] allFiles = { eventsPath, venuesPath, seatsPath, bookingsPath, usersPath, adminPath };
    foreach (string path in allFiles)
    {
        if (!File.Exists(path))
        {
            File.WriteAllText(path, "[]");
            Console.WriteLine("Created missing data file: " + path);
        }
    }
}

// ---------------------------------------------------------------------
// 4. EVENT, VENUE AND SEAT FUNCTIONS
// ---------------------------------------------------------------------

// Event start time (Pakistan time, UTC+5) converted to UTC
static DateTime GetEventStart(JsonNode ev)
{
    string text = Text(ev, "date") + " " + Text(ev, "time") + " +05:00";
    return DateTimeOffset.ParseExact(text, "yyyy-MM-dd HH:mm zzz", CultureInfo.InvariantCulture).UtcDateTime;
}

static int CountSeats(JsonNode venue)
{
    int total = 0;
    foreach (JsonNode section in venue["layout"]["sections"].AsArray())
    {
        total += (int)Num(section, "rows") * (int)Num(section, "perRow");
    }
    return total;
}

// Builds the list of every seat in a venue. Seat id example: NBCA-L1-R3-S12
// (venue code - section code - row - seat number). The 3D scene uses the same ids.
static JsonArray BuildSeatList(JsonNode venue)
{
    JsonArray seats = new JsonArray();
    string venueCode = Text(venue, "code");
    foreach (JsonNode section in venue["layout"]["sections"].AsArray())
    {
        int rows = (int)Num(section, "rows");
        int perRow = (int)Num(section, "perRow");
        string sectionCode = Text(section, "code");
        for (int row = 1; row <= rows; row++)
        {
            for (int number = 1; number <= perRow; number++)
            {
                JsonObject seat = new JsonObject();
                seat["id"] = venueCode + "-" + sectionCode + "-R" + row + "-S" + number;
                seat["section"] = sectionCode;
                seat["sectionName"] = Text(section, "name");
                seat["row"] = row;
                seat["number"] = number;
                seat["category"] = Text(section, "category");
                seats.Add(seat);
            }
        }
    }
    return seats;
}

static string SeatLabel(JsonNode seat) => Text(seat, "sectionName") + ", Row " + Text(seat, "row") + ", Seat " + Text(seat, "number");

// Removes reservation holds whose time is over and marks their bookings as Expired.
// Must be called inside lock(fileLock).
void ReleaseExpiredReservations()
{
    JsonArray seatRecords = ReadJsonArray(seatsPath);
    JsonArray bookings = ReadJsonArray(bookingsPath);
    DateTime now = DateTime.UtcNow;
    bool seatsChanged = false;
    bool bookingsChanged = false;

    for (int i = seatRecords.Count - 1; i >= 0; i--)
    {
        JsonNode record = seatRecords[i];
        if (Text(record, "status") == "reserved" && ParseTime(Text(record, "reservedUntil")) <= now)
        {
            seatRecords.RemoveAt(i);
            seatsChanged = true;
        }
    }
    foreach (JsonNode booking in bookings)
    {
        if (Text(booking, "status") == "Reserved" && ParseTime(Text(booking, "reservedUntil")) <= now)
        {
            booking["status"] = "Expired";
            bookingsChanged = true;
        }
    }
    if (seatsChanged) WriteJsonArray(seatsPath, seatRecords);
    if (bookingsChanged) WriteJsonArray(bookingsPath, bookings);
}

// Event + venue information + seat counts, ready to send to the frontend.
static JsonObject BuildEventSummary(JsonNode ev, JsonArray venues, JsonArray seatRecords)
{
    JsonObject result = (JsonObject)ev.DeepClone();
    JsonNode venue = FindById(venues, "id", Text(ev, "venueId"));
    int totalSeats = 0;
    if (venue != null)
    {
        result["venueName"] = Text(venue, "name");
        result["venueCode"] = Text(venue, "code");
        result["venueType"] = Text(venue, "type");
        result["city"] = Text(venue, "city");
        result["address"] = Text(venue, "address");
        result["latitude"] = Num(venue, "latitude");
        result["longitude"] = Num(venue, "longitude");
        totalSeats = CountSeats(venue);
    }
    else
    {
        result["venueName"] = "Unknown venue";
        result["city"] = "";
    }

    double minPrice = 0;
    bool firstPrice = true;
    foreach (KeyValuePair<string, JsonNode> pair in ev["prices"].AsObject())
    {
        double price = Num(ev["prices"], pair.Key);
        if (firstPrice || price < minPrice) minPrice = price;
        firstPrice = false;
    }

    int occupied = 0;
    foreach (JsonNode record in seatRecords)
    {
        if (Text(record, "eventId") == Text(ev, "id")) occupied++;
    }

    result["minPrice"] = minPrice;
    result["totalSeats"] = totalSeats;
    result["availableSeats"] = totalSeats - occupied;
    result["isPast"] = GetEventStart(ev) <= DateTime.UtcNow;
    return result;
}

// GET /api/events  (search, city, category, date, maxPrice, sort, featured, includePast)
IResult ListEvents(HttpRequest request)
{
    string search = request.Query["search"].ToString().Trim().ToLowerInvariant();
    string city = request.Query["city"].ToString().Trim().ToLowerInvariant();
    string category = request.Query["category"].ToString().Trim().ToLowerInvariant();
    string date = request.Query["date"].ToString().Trim();
    string sort = request.Query["sort"].ToString().Trim();
    bool featuredOnly = request.Query["featured"].ToString() == "true";
    bool includePast = request.Query["includePast"].ToString() == "true";
    double maxPrice = 0;
    bool hasMaxPrice = double.TryParse(request.Query["maxPrice"].ToString(), NumberStyles.Float, CultureInfo.InvariantCulture, out maxPrice);

    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonArray events = ReadJsonArray(eventsPath);
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonArray seatRecords = ReadJsonArray(seatsPath);
        List<JsonObject> matches = new List<JsonObject>();

        foreach (JsonNode ev in events)
        {
            JsonObject summary = BuildEventSummary(ev, venues, seatRecords);
            if (!includePast && (bool)summary["isPast"]) continue;
            if (featuredOnly && Text(summary, "featured") != "true") continue;
            if (search != "")
            {
                string haystack = (Text(summary, "title") + " " + Text(summary, "venueName") + " " + Text(summary, "city")).ToLowerInvariant();
                if (!haystack.Contains(search)) continue;
            }
            if (city != "" && Text(summary, "city").ToLowerInvariant() != city) continue;
            if (category != "" && Text(summary, "category").ToLowerInvariant() != category) continue;
            if (date != "" && Text(summary, "date") != date) continue;
            if (hasMaxPrice && Num(summary, "minPrice") > maxPrice) continue;
            matches.Add(summary);
        }

        IEnumerable<JsonObject> sorted;
        if (sort == "price-asc") sorted = matches.OrderBy(e => Num(e, "minPrice"));
        else if (sort == "price-desc") sorted = matches.OrderByDescending(e => Num(e, "minPrice"));
        else if (sort == "date-desc") sorted = matches.OrderByDescending(e => Text(e, "date") + " " + Text(e, "time"), StringComparer.Ordinal);
        else sorted = matches.OrderBy(e => Text(e, "date") + " " + Text(e, "time"), StringComparer.Ordinal);

        JsonArray result = new JsonArray();
        foreach (JsonObject item in sorted) result.Add(item);
        return Ok(result);
    }
}

// GET /api/events/{id}
IResult GetEvent(string id)
{
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", id);
        if (ev == null) return Fail(404, "Event not found.");
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonObject summary = BuildEventSummary(ev, venues, ReadJsonArray(seatsPath));
        JsonNode venue = FindById(venues, "id", Text(ev, "venueId"));
        if (venue != null)
        {
            JsonObject venueInfo = (JsonObject)venue.DeepClone();
            venueInfo.Remove("layout");
            summary["venue"] = venueInfo;
            summary["categories"] = venue["categories"].DeepClone();
        }
        return Ok(summary);
    }
}

// GET /api/venues
IResult ListVenues()
{
    lock (fileLock)
    {
        JsonArray events = ReadJsonArray(eventsPath);
        JsonArray result = new JsonArray();
        foreach (JsonNode venue in ReadJsonArray(venuesPath))
        {
            JsonObject summary = (JsonObject)venue.DeepClone();
            summary.Remove("layout");
            summary["totalSeats"] = CountSeats(venue);
            int eventCount = 0;
            foreach (JsonNode ev in events)
            {
                if (Text(ev, "venueId") == Text(venue, "id")) eventCount++;
            }
            summary["eventCount"] = eventCount;
            result.Add(summary);
        }
        return Ok(result);
    }
}

// GET /api/venues/{id}/seats?eventId=EV-001
// Returns the venue layout and every seat with its status for that event.
IResult GetVenueSeats(string id, HttpRequest request)
{
    string eventId = request.Query["eventId"].ToString().Trim();
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode venue = FindById(ReadJsonArray(venuesPath), "id", id);
        if (venue == null) return Fail(404, "Venue not found.");
        JsonNode ev = null;
        if (eventId != "")
        {
            ev = FindById(ReadJsonArray(eventsPath), "id", eventId);
            if (ev == null) return Fail(404, "Event not found.");
            if (Text(ev, "venueId") != id) return Fail(400, "This event does not take place in this venue.");
        }

        // Dictionary: seatId -> status for this event (only occupied seats are stored)
        Dictionary<string, string> statusBySeat = new Dictionary<string, string>();
        foreach (JsonNode record in ReadJsonArray(seatsPath))
        {
            if (eventId != "" && Text(record, "eventId") == eventId) statusBySeat[Text(record, "seatId")] = Text(record, "status");
        }

        JsonArray seats = BuildSeatList(venue);
        foreach (JsonNode seat in seats)
        {
            string seatId = Text(seat, "id");
            seat["status"] = statusBySeat.ContainsKey(seatId) ? statusBySeat[seatId] : "available";
            if (ev != null) seat["price"] = Num(ev["prices"], Text(seat, "category"));
        }

        JsonObject result = new JsonObject();
        result["venue"] = venue.DeepClone();
        result["eventId"] = eventId;
        result["seats"] = seats;
        return Ok(result);
    }
}

// ---------------------------------------------------------------------
// 5. PRICING (always calculated on the server)
// ---------------------------------------------------------------------

// seatInfos = seat objects from BuildSeatList. Prices come from the event record, never from the browser.
static JsonObject CalculatePricing(JsonNode ev, List<JsonNode> seatInfos, int minSeatsForDiscount, int percent)
{
    JsonArray items = new JsonArray();
    double subtotal = 0;
    foreach (JsonNode seat in seatInfos)
    {
        double price = Num(ev["prices"], Text(seat, "category"));
        JsonObject item = new JsonObject();
        item["seatId"] = Text(seat, "id");
        item["label"] = SeatLabel(seat);
        item["category"] = Text(seat, "category");
        item["price"] = price;
        items.Add(item);
        subtotal += price;
    }
    double discountPercentApplied = seatInfos.Count >= minSeatsForDiscount ? percent : 0;
    double discountAmount = Math.Round(subtotal * discountPercentApplied / 100, 0, MidpointRounding.AwayFromZero);

    JsonObject pricing = new JsonObject();
    pricing["seats"] = items;
    pricing["subtotal"] = subtotal;
    pricing["discountPercent"] = discountPercentApplied;
    pricing["discountAmount"] = discountAmount;
    pricing["total"] = subtotal - discountAmount;
    return pricing;
}

// ---------------------------------------------------------------------
// 6. BOOKING FUNCTIONS: reserve -> confirm -> cancel
// ---------------------------------------------------------------------

string CreateBookingId(JsonArray bookings)
{
    const string letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    while (true)
    {
        string code = "";
        for (int i = 0; i < 6; i++) code += letters[Random.Shared.Next(letters.Length)];
        string id = "EVT-" + DateTime.UtcNow.ToString("yyMMdd", CultureInfo.InvariantCulture) + "-" + code;
        if (FindById(bookings, "id", id) == null) return id; // must be unique
    }
}

// Adds event/venue details and cancellation information to a copy of the booking.
JsonObject BuildBookingResponse(JsonNode booking)
{
    JsonObject result = (JsonObject)booking.DeepClone();
    JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", Text(booking, "eventId"));
    result["eventTitle"] = "Removed event";
    result["canCancel"] = false;
    if (ev != null)
    {
        JsonNode venue = FindById(ReadJsonArray(venuesPath), "id", Text(ev, "venueId"));
        result["eventTitle"] = Text(ev, "title");
        result["eventCategory"] = Text(ev, "category");
        result["eventDate"] = Text(ev, "date");
        result["eventTime"] = Text(ev, "time");
        result["eventImage"] = Text(ev, "image");
        if (venue != null)
        {
            result["venueName"] = Text(venue, "name");
            result["city"] = Text(venue, "city");
            result["address"] = Text(venue, "address");
        }
        DateTime start = GetEventStart(ev);
        DateTime deadline = start.AddHours(-cancellationHoursBefore);
        result["cancelDeadline"] = TimeToText(deadline);
        string status = Text(booking, "status");
        result["canCancel"] = (status == "Confirmed" && DateTime.UtcNow <= deadline) || status == "Reserved";
    }
    return result;
}

// POST /api/bookings/reserve  { eventId, seatIds[], customerName, email, phone }
// Step 1 of booking: hold the seats for a few minutes.
IResult ReserveSeats(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    string eventId = Text(body, "eventId");
    string customerName = Text(body, "customerName");
    string email = Text(body, "email").ToLowerInvariant();
    string phone = Text(body, "phone");

    if (eventId == "") return Fail(400, "eventId is required.");
    if (customerName.Length < 2 || customerName.Length > 60) return Fail(400, "Name must be 2 to 60 characters.");
    if (!IsValidEmail(email)) return Fail(400, "A valid email address is required.");
    if (phone != "" && !Regex.IsMatch(phone, @"^[0-9+\-\s]{7,20}$")) return Fail(400, "Phone number is not valid.");
    if (!(body["seatIds"] is JsonArray)) return Fail(400, "seatIds must be an array.");

    List<string> seatIds = new List<string>();
    foreach (JsonNode idNode in body["seatIds"].AsArray())
    {
        string seatId = idNode == null ? "" : idNode.ToString().Trim();
        if (seatId == "" || seatIds.Contains(seatId)) return Fail(400, "Seat list has an empty or repeated seat id.");
        seatIds.Add(seatId);
    }
    if (seatIds.Count == 0) return Fail(400, "Select at least one seat.");
    if (seatIds.Count > maxSeatsPerBooking) return Fail(400, "You can book at most " + maxSeatsPerBooking + " seats at a time.");

    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", eventId);
        if (ev == null) return Fail(404, "Event not found.");
        if (GetEventStart(ev) <= DateTime.UtcNow) return Fail(409, "This event has already started or finished.");
        JsonNode venue = FindById(ReadJsonArray(venuesPath), "id", Text(ev, "venueId"));
        if (venue == null) return Fail(500, "The venue of this event is missing.");

        // 1. every seat id must really exist in this venue
        Dictionary<string, JsonNode> seatLookup = new Dictionary<string, JsonNode>();
        foreach (JsonNode seat in BuildSeatList(venue)) seatLookup[Text(seat, "id")] = seat;
        List<JsonNode> seatInfos = new List<JsonNode>();
        foreach (string seatId in seatIds)
        {
            if (!seatLookup.ContainsKey(seatId)) return Fail(400, "Seat " + seatId + " does not exist in this venue.");
            seatInfos.Add(seatLookup[seatId]);
        }

        // 2. every seat must be free RIGHT NOW (the browser colours are never trusted)
        JsonArray seatRecords = ReadJsonArray(seatsPath);
        List<string> unavailable = new List<string>();
        foreach (JsonNode record in seatRecords)
        {
            if (Text(record, "eventId") == eventId && seatIds.Contains(Text(record, "seatId"))) unavailable.Add(Text(record, "seatId"));
        }
        if (unavailable.Count > 0) return Fail(409, "These seats are no longer available: " + string.Join(", ", unavailable));

        // 3. calculate the price on the server and save seat holds + booking
        JsonObject pricing = CalculatePricing(ev, seatInfos, discountMinSeats, discountPercent);
        JsonArray bookings = ReadJsonArray(bookingsPath);
        string bookingId = CreateBookingId(bookings);
        string reservedUntil = TimeToText(DateTime.UtcNow.AddMinutes(reservationMinutes));

        foreach (string seatId in seatIds)
        {
            JsonObject record = new JsonObject();
            record["seatId"] = seatId;
            record["eventId"] = eventId;
            record["status"] = "reserved";
            record["bookingId"] = bookingId;
            record["reservedUntil"] = reservedUntil;
            seatRecords.Add(record);
        }

        JsonObject booking = new JsonObject();
        booking["id"] = bookingId;
        booking["eventId"] = eventId;
        booking["customerName"] = customerName;
        booking["email"] = email;
        booking["phone"] = phone;
        booking["seats"] = pricing["seats"].DeepClone();
        booking["subtotal"] = Num(pricing, "subtotal");
        booking["discountPercent"] = Num(pricing, "discountPercent");
        booking["discountAmount"] = Num(pricing, "discountAmount");
        booking["total"] = Num(pricing, "total");
        booking["status"] = "Reserved";
        booking["paymentStatus"] = "Not paid";
        booking["createdAt"] = NowText();
        booking["reservedUntil"] = reservedUntil;
        bookings.Add(booking);

        WriteJsonArray(seatsPath, seatRecords);
        WriteJsonArray(bookingsPath, bookings);
        return Ok(BuildBookingResponse(booking));
    }
}

// Saves or updates the user in users.json (simple email based identification).
void SaveUser(string email, string name, string phone)
{
    JsonArray users = ReadJsonArray(usersPath);
    JsonNode user = FindById(users, "id", email);
    if (user == null)
    {
        JsonObject newUser = new JsonObject();
        newUser["id"] = email;
        newUser["name"] = name;
        newUser["phone"] = phone;
        newUser["createdAt"] = NowText();
        users.Add(newUser);
    }
    else
    {
        user["name"] = name;
        user["phone"] = phone;
    }
    WriteJsonArray(usersPath, users);
}

// POST /api/bookings/confirm  { bookingId, email }
// Step 2: validate again, then turn the reserved seats into booked seats.
IResult ConfirmBooking(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    string bookingId = Text(body, "bookingId");
    string email = Text(body, "email").ToLowerInvariant();
    if (bookingId == "" || email == "") return Fail(400, "bookingId and email are required.");

    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonArray bookings = ReadJsonArray(bookingsPath);
        JsonNode booking = FindById(bookings, "id", bookingId);
        if (booking == null || Text(booking, "email") != email) return Fail(404, "Booking not found.");
        string status = Text(booking, "status");
        if (status == "Expired") return Fail(410, "Your reservation time is over. Please select seats again.");
        if (status != "Reserved") return Fail(409, "Only a reserved booking can be confirmed. Current status: " + status);

        JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", Text(booking, "eventId"));
        if (ev == null) return Fail(404, "The event no longer exists.");
        if (GetEventStart(ev) <= DateTime.UtcNow) return Fail(409, "This event has already started or finished.");

        // every seat must still be held by THIS booking
        JsonArray seatRecords = ReadJsonArray(seatsPath);
        List<JsonNode> myRecords = new List<JsonNode>();
        foreach (JsonNode seat in booking["seats"].AsArray())
        {
            JsonNode found = null;
            foreach (JsonNode record in seatRecords)
            {
                if (Text(record, "eventId") == Text(booking, "eventId") && Text(record, "seatId") == Text(seat, "seatId") &&
                    Text(record, "bookingId") == bookingId && Text(record, "status") == "reserved") found = record;
            }
            if (found == null) return Fail(409, "Seat " + Text(seat, "seatId") + " is no longer held for you. Please select seats again.");
            myRecords.Add(found);
        }

        // recalculate the price (prices may have been edited by the admin meanwhile)
        JsonNode venue = FindById(ReadJsonArray(venuesPath), "id", Text(ev, "venueId"));
        Dictionary<string, JsonNode> seatLookup = new Dictionary<string, JsonNode>();
        foreach (JsonNode seat in BuildSeatList(venue)) seatLookup[Text(seat, "id")] = seat;
        List<JsonNode> seatInfos = new List<JsonNode>();
        foreach (JsonNode seat in booking["seats"].AsArray()) seatInfos.Add(seatLookup[Text(seat, "seatId")]);
        JsonObject pricing = CalculatePricing(ev, seatInfos, discountMinSeats, discountPercent);

        foreach (JsonNode record in myRecords)
        {
            record["status"] = "booked";
            ((JsonObject)record).Remove("reservedUntil");
        }
        booking["seats"] = pricing["seats"].DeepClone();
        booking["subtotal"] = Num(pricing, "subtotal");
        booking["discountPercent"] = Num(pricing, "discountPercent");
        booking["discountAmount"] = Num(pricing, "discountAmount");
        booking["total"] = Num(pricing, "total");
        booking["status"] = "Confirmed";
        booking["paymentStatus"] = "Pay at venue counter (no online payment gateway)";
        booking["confirmedAt"] = NowText();
        ((JsonObject)booking).Remove("reservedUntil");

        WriteJsonArray(seatsPath, seatRecords);
        WriteJsonArray(bookingsPath, bookings);
        SaveUser(email, Text(booking, "customerName"), Text(booking, "phone"));
        return Ok(BuildBookingResponse(booking));
    }
}

// Cancels a booking and frees its seats. checkWindow=false is used by the admin.
// Must be called inside lock(fileLock). Returns "" on success or an error message.
string CancelBookingRecords(string bookingId, string email, bool checkWindow, string reason)
{
    JsonArray bookings = ReadJsonArray(bookingsPath);
    JsonNode booking = FindById(bookings, "id", bookingId);
    if (booking == null) return "Booking not found.";
    if (email != "" && Text(booking, "email") != email) return "Booking not found.";
    string status = Text(booking, "status");
    if (status != "Confirmed" && status != "Reserved") return "This booking cannot be cancelled. Current status: " + status;

    if (checkWindow && status == "Confirmed")
    {
        JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", Text(booking, "eventId"));
        if (ev != null && DateTime.UtcNow > GetEventStart(ev).AddHours(-cancellationHoursBefore))
            return "Cancellation is only allowed up to " + cancellationHoursBefore + " hours before the event.";
    }

    // release the seats: remove every seat record that belongs to this booking
    JsonArray seatRecords = ReadJsonArray(seatsPath);
    for (int i = seatRecords.Count - 1; i >= 0; i--)
    {
        if (Text(seatRecords[i], "bookingId") == bookingId) seatRecords.RemoveAt(i);
    }
    booking["status"] = "Cancelled";
    booking["cancelledAt"] = NowText();
    booking["cancelReason"] = reason;
    ((JsonObject)booking).Remove("reservedUntil");

    WriteJsonArray(seatsPath, seatRecords);
    WriteJsonArray(bookingsPath, bookings);
    return "";
}

// POST /api/bookings/cancel  { bookingId, email }
IResult CancelBooking(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    string bookingId = Text(body, "bookingId");
    string email = Text(body, "email").ToLowerInvariant();
    if (bookingId == "" || email == "") return Fail(400, "bookingId and email are required.");
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        string error = CancelBookingRecords(bookingId, email, true, "Cancelled by customer");
        if (error == "Booking not found.") return Fail(404, error);
        if (error != "") return Fail(409, error);
        return Ok(BuildBookingResponse(FindById(ReadJsonArray(bookingsPath), "id", bookingId)));
    }
}

// GET /api/bookings/{id}?email=...
IResult GetBooking(string id, HttpRequest request)
{
    string email = request.Query["email"].ToString().Trim().ToLowerInvariant();
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode booking = FindById(ReadJsonArray(bookingsPath), "id", id);
        if (booking == null || email == "" || Text(booking, "email") != email) return Fail(404, "Booking not found.");
        return Ok(BuildBookingResponse(booking));
    }
}

// GET /api/bookings/{id}/verify  - used for the QR code. Shows only non-private details.
IResult VerifyBooking(string id)
{
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode booking = FindById(ReadJsonArray(bookingsPath), "id", id);
        JsonObject result = new JsonObject();
        if (booking == null)
        {
            result["valid"] = false;
            result["message"] = "No booking with this id exists.";
            return Results.Json(result, statusCode: 404);
        }
        JsonObject full = BuildBookingResponse(booking);
        result["valid"] = Text(booking, "status") == "Confirmed";
        result["bookingId"] = id;
        result["status"] = Text(booking, "status");
        result["eventTitle"] = Text(full, "eventTitle");
        result["eventDate"] = Text(full, "eventDate");
        result["eventTime"] = Text(full, "eventTime");
        result["venueName"] = Text(full, "venueName");
        result["seats"] = booking["seats"].DeepClone();
        return Ok(result);
    }
}

// GET /api/users/{email}/bookings
IResult GetUserBookings(string id)
{
    string email = id.Trim().ToLowerInvariant();
    if (!IsValidEmail(email)) return Fail(400, "A valid email address is required.");
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        List<JsonNode> mine = new List<JsonNode>();
        foreach (JsonNode booking in ReadJsonArray(bookingsPath))
        {
            if (Text(booking, "email") == email && Text(booking, "status") != "Expired") mine.Add(booking);
        }
        JsonArray result = new JsonArray();
        foreach (JsonNode booking in mine.OrderByDescending(b => Text(b, "createdAt"), StringComparer.Ordinal)) result.Add(BuildBookingResponse(booking));
        return Ok(result);
    }
}

// ---------------------------------------------------------------------
// 7. ADMIN FUNCTIONS (login, sessions, events, venues, seats, dashboard)
// ---------------------------------------------------------------------

// Compares the typed password with the stored PBKDF2 hash (the password itself is never stored).
static bool CheckPassword(string password, JsonNode adminRecord)
{
    byte[] salt = Convert.FromHexString(Text(adminRecord, "salt"));
    byte[] expected = Convert.FromHexString(Text(adminRecord, "passwordHash"));
    int iterations = (int)Num(adminRecord, "iterations");
    byte[] actual = Rfc2898DeriveBytes.Pbkdf2(password, salt, iterations, HashAlgorithmName.SHA256, expected.Length);
    return CryptographicOperations.FixedTimeEquals(actual, expected);
}

// POST /api/admin/login { username, password } -> { token }
IResult AdminLogin(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    string username = Text(body, "username");
    string password = body["password"] == null ? "" : body["password"].ToString();
    if (username == "" || password == "") return Fail(400, "Username and password are required.");

    lock (fileLock)
    {
        JsonNode adminRecord = FindById(ReadJsonArray(adminPath), "username", username);
        if (adminRecord == null || !CheckPassword(password, adminRecord)) return Fail(401, "Incorrect username or password.");

        string token = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        adminSessions[token] = DateTime.UtcNow.AddMinutes(adminSessionMinutes);
        JsonObject result = new JsonObject();
        result["token"] = token;
        result["expiresAt"] = TimeToText(adminSessions[token]);
        result["username"] = username;
        return Ok(result);
    }
}

// Every /api/admin/* route (except login) calls this first.
bool IsAdmin(HttpRequest request)
{
    string header = request.Headers["Authorization"].ToString();
    if (!header.StartsWith("Bearer ")) return false;
    string token = header.Substring(7).Trim();
    lock (fileLock)
    {
        if (!adminSessions.ContainsKey(token)) return false;
        if (adminSessions[token] < DateTime.UtcNow)
        {
            adminSessions.Remove(token);
            return false;
        }
        return true;
    }
}

// Validates admin input for an event. Fills "cleaned" with safe values. Returns "" when valid.
static string ValidateEventInput(JsonNode body, JsonArray venues, JsonObject cleaned)
{
    string title = Text(body, "title");
    string description = Text(body, "description");
    string venueId = Text(body, "venueId");
    string date = Text(body, "date");
    string time = Text(body, "time");
    if (title.Length < 3 || title.Length > 120) return "Title must be 3 to 120 characters.";
    if (description.Length > 1000) return "Description can have at most 1000 characters.";
    JsonNode venue = FindById(venues, "id", venueId);
    if (venue == null) return "Please choose an existing venue.";
    DateTime parsed;
    if (!DateTime.TryParseExact(date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed)) return "Date must look like 2027-01-31.";
    if (!DateTime.TryParseExact(time, "HH:mm", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed)) return "Time must look like 19:30.";
    if (!(body["prices"] is JsonObject)) return "Prices are required.";

    JsonObject prices = new JsonObject();
    foreach (JsonNode category in venue["categories"].AsArray())
    {
        string categoryName = category.ToString();
        double price;
        if (!double.TryParse(Text(body["prices"], categoryName), NumberStyles.Float, CultureInfo.InvariantCulture, out price)) return "Price for " + categoryName + " is required.";
        if (price <= 0 || price > 1000000) return "Price for " + categoryName + " must be between 1 and 1000000.";
        prices[categoryName] = price;
    }

    string image = Text(body, "image");
    if (image == "" || !Regex.IsMatch(image, @"^assets/images/[a-z0-9\-]+\.(jpg|jpeg|png)$")) image = "assets/images/" + Text(venue, "type") + ".jpg";

    cleaned["title"] = title;
    cleaned["description"] = description;
    cleaned["category"] = CategoryLabel(Text(venue, "type"));
    cleaned["venueId"] = venueId;
    cleaned["date"] = date;
    cleaned["time"] = time;
    cleaned["prices"] = prices;
    cleaned["featured"] = Text(body, "featured") == "true";
    cleaned["image"] = image;
    return "";
}

bool HasActiveBookings(string eventId)
{
    foreach (JsonNode booking in ReadJsonArray(bookingsPath))
    {
        string status = Text(booking, "status");
        if (Text(booking, "eventId") == eventId && (status == "Confirmed" || status == "Reserved")) return true;
    }
    return false;
}

// POST /api/admin/events
IResult AddEvent(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    lock (fileLock)
    {
        JsonArray events = ReadJsonArray(eventsPath);
        JsonObject cleaned = new JsonObject();
        string error = ValidateEventInput(body, ReadJsonArray(venuesPath), cleaned);
        if (error != "") return Fail(400, error);

        int highest = 0;
        foreach (JsonNode ev in events)
        {
            int number;
            if (int.TryParse(Text(ev, "id").Replace("EV-", ""), out number) && number > highest) highest = number;
        }
        JsonObject newEvent = new JsonObject();
        newEvent["id"] = "EV-" + (highest + 1).ToString("000");
        foreach (KeyValuePair<string, JsonNode> pair in cleaned) newEvent[pair.Key] = pair.Value.DeepClone();
        newEvent["createdAt"] = NowText();
        events.Add(newEvent);
        WriteJsonArray(eventsPath, events);
        return Ok(newEvent);
    }
}

// PUT /api/admin/events/{id}
IResult UpdateEvent(string id, JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    lock (fileLock)
    {
        JsonArray events = ReadJsonArray(eventsPath);
        JsonNode ev = FindById(events, "id", id);
        if (ev == null) return Fail(404, "Event not found.");
        JsonObject cleaned = new JsonObject();
        string error = ValidateEventInput(body, ReadJsonArray(venuesPath), cleaned);
        if (error != "") return Fail(400, error);
        if (Text(cleaned, "venueId") != Text(ev, "venueId") && HasActiveBookings(id)) return Fail(409, "The venue cannot be changed while the event has active bookings.");

        foreach (KeyValuePair<string, JsonNode> pair in cleaned) ev[pair.Key] = pair.Value.DeepClone();
        ev["updatedAt"] = NowText();
        WriteJsonArray(eventsPath, events);
        return Ok(ev);
    }
}

// DELETE /api/admin/events/{id}
IResult DeleteEvent(string id)
{
    lock (fileLock)
    {
        JsonArray events = ReadJsonArray(eventsPath);
        JsonNode ev = FindById(events, "id", id);
        if (ev == null) return Fail(404, "Event not found.");
        if (HasActiveBookings(id)) return Fail(409, "This event has active bookings. Cancel them first.");

        // remove blocked seat records of this event too
        JsonArray seatRecords = ReadJsonArray(seatsPath);
        for (int i = seatRecords.Count - 1; i >= 0; i--)
        {
            if (Text(seatRecords[i], "eventId") == id) seatRecords.RemoveAt(i);
        }
        events.Remove(ev);
        WriteJsonArray(seatsPath, seatRecords);
        WriteJsonArray(eventsPath, events);
        JsonObject result = new JsonObject();
        result["deleted"] = id;
        return Ok(result);
    }
}

// Copies and checks the editable venue fields. Returns "" when valid.
static string ValidateVenueInput(JsonNode body, JsonObject cleaned)
{
    string name = Text(body, "name");
    string city = Text(body, "city");
    string address = Text(body, "address");
    if (name.Length < 3 || name.Length > 100) return "Venue name must be 3 to 100 characters.";
    if (city.Length < 2 || city.Length > 40) return "City is required.";
    if (address.Length < 3 || address.Length > 200) return "Address is required.";
    double latitude = Num(body, "latitude");
    double longitude = Num(body, "longitude");
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return "Latitude or longitude is out of range.";
    cleaned["name"] = name;
    cleaned["city"] = city;
    cleaned["address"] = address;
    cleaned["latitude"] = latitude;
    cleaned["longitude"] = longitude;
    cleaned["description"] = Text(body, "description");
    return "";
}

// POST /api/admin/venues  - new venue that copies the seat layout of an existing venue of the same type
IResult AddVenue(JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    lock (fileLock)
    {
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonObject cleaned = new JsonObject();
        string error = ValidateVenueInput(body, cleaned);
        if (error != "") return Fail(400, error);

        string type = Text(body, "type");
        string code = Text(body, "code").ToUpperInvariant();
        if (CategoryLabel(type) == "") return Fail(400, "Venue type must be cricket, football, cinema, concert, seminar or festival.");
        if (!Regex.IsMatch(code, @"^[A-Z0-9]{3,6}$")) return Fail(400, "Venue code must be 3 to 6 letters or digits.");
        JsonNode template = null;
        int highest = 0;
        foreach (JsonNode venue in venues)
        {
            if (Text(venue, "code") == code) return Fail(409, "This venue code is already used.");
            if (template == null && Text(venue, "type") == type) template = venue;
            int number;
            if (int.TryParse(Text(venue, "id").Replace("V", ""), out number) && number > highest) highest = number;
        }
        if (template == null) return Fail(400, "No existing venue of this type to copy the seat layout from.");

        JsonObject newVenue = new JsonObject();
        newVenue["id"] = "V" + (highest + 1).ToString("00");
        newVenue["code"] = code;
        newVenue["type"] = type;
        foreach (KeyValuePair<string, JsonNode> pair in cleaned) newVenue[pair.Key] = pair.Value.DeepClone();
        newVenue["seatStyle"] = template["seatStyle"].DeepClone();
        newVenue["categories"] = template["categories"].DeepClone();
        newVenue["layout"] = template["layout"].DeepClone();
        venues.Add(newVenue);
        WriteJsonArray(venuesPath, venues);
        return Ok(newVenue);
    }
}

// PUT /api/admin/venues/{id}  - only descriptive fields (the seat layout and code stay the same)
IResult UpdateVenue(string id, JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    lock (fileLock)
    {
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonNode venue = FindById(venues, "id", id);
        if (venue == null) return Fail(404, "Venue not found.");
        JsonObject cleaned = new JsonObject();
        string error = ValidateVenueInput(body, cleaned);
        if (error != "") return Fail(400, error);
        foreach (KeyValuePair<string, JsonNode> pair in cleaned) venue[pair.Key] = pair.Value.DeepClone();
        WriteJsonArray(venuesPath, venues);
        return Ok(venue);
    }
}

// DELETE /api/admin/venues/{id}
IResult DeleteVenue(string id)
{
    lock (fileLock)
    {
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonNode venue = FindById(venues, "id", id);
        if (venue == null) return Fail(404, "Venue not found.");
        foreach (JsonNode ev in ReadJsonArray(eventsPath))
        {
            if (Text(ev, "venueId") == id) return Fail(409, "Events still use this venue. Delete or move them first.");
        }
        venues.Remove(venue);
        WriteJsonArray(venuesPath, venues);
        JsonObject result = new JsonObject();
        result["deleted"] = id;
        return Ok(result);
    }
}

// PUT /api/admin/seats/{id}  { eventId, status: "blocked" | "available" }
IResult UpdateSeatStatus(string seatId, JsonNode body)
{
    if (body == null) return Fail(400, "Request body must be a JSON object.");
    string eventId = Text(body, "eventId");
    string status = Text(body, "status");
    if (status != "blocked" && status != "available") return Fail(400, "Status must be blocked or available.");

    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonNode ev = FindById(ReadJsonArray(eventsPath), "id", eventId);
        if (ev == null) return Fail(404, "Event not found.");
        JsonNode venue = FindById(ReadJsonArray(venuesPath), "id", Text(ev, "venueId"));
        bool seatExists = false;
        foreach (JsonNode seat in BuildSeatList(venue))
        {
            if (Text(seat, "id") == seatId) seatExists = true;
        }
        if (!seatExists) return Fail(404, "Seat does not exist in this venue.");

        JsonArray seatRecords = ReadJsonArray(seatsPath);
        JsonNode existing = null;
        foreach (JsonNode record in seatRecords)
        {
            if (Text(record, "eventId") == eventId && Text(record, "seatId") == seatId) existing = record;
        }
        if (existing != null && Text(existing, "status") != "blocked") return Fail(409, "This seat belongs to a booking. Cancel the booking to free it.");

        if (status == "blocked" && existing == null)
        {
            JsonObject record = new JsonObject();
            record["seatId"] = seatId;
            record["eventId"] = eventId;
            record["status"] = "blocked";
            record["bookingId"] = "";
            seatRecords.Add(record);
        }
        if (status == "available" && existing != null) seatRecords.Remove(existing);
        WriteJsonArray(seatsPath, seatRecords);

        JsonObject result = new JsonObject();
        result["seatId"] = seatId;
        result["eventId"] = eventId;
        result["status"] = status;
        return Ok(result);
    }
}

// GET /api/admin/bookings?search=&status=
IResult AdminListBookings(HttpRequest request)
{
    string search = request.Query["search"].ToString().Trim().ToLowerInvariant();
    string status = request.Query["status"].ToString().Trim();
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        List<JsonObject> matches = new List<JsonObject>();
        foreach (JsonNode booking in ReadJsonArray(bookingsPath))
        {
            JsonObject full = BuildBookingResponse(booking);
            if (status != "" && Text(full, "status") != status) continue;
            string haystack = (Text(full, "id") + " " + Text(full, "email") + " " + Text(full, "customerName") + " " + Text(full, "eventTitle")).ToLowerInvariant();
            if (search != "" && !haystack.Contains(search)) continue;
            matches.Add(full);
        }
        JsonArray result = new JsonArray();
        foreach (JsonObject item in matches.OrderByDescending(b => Text(b, "createdAt"), StringComparer.Ordinal)) result.Add(item);
        return Ok(result);
    }
}

// POST /api/admin/bookings/{id}/cancel  (admin may cancel even outside the customer window)
IResult AdminCancelBooking(string id)
{
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        string error = CancelBookingRecords(id, "", false, "Cancelled by admin");
        if (error == "Booking not found.") return Fail(404, error);
        if (error != "") return Fail(409, error);
        return Ok(BuildBookingResponse(FindById(ReadJsonArray(bookingsPath), "id", id)));
    }
}

// GET /api/admin/dashboard
IResult GetDashboard()
{
    lock (fileLock)
    {
        ReleaseExpiredReservations();
        JsonArray events = ReadJsonArray(eventsPath);
        JsonArray venues = ReadJsonArray(venuesPath);
        JsonArray bookings = ReadJsonArray(bookingsPath);
        JsonArray seatRecords = ReadJsonArray(seatsPath);

        int totalSeats = 0, upcomingEvents = 0;
        foreach (JsonNode ev in events)
        {
            JsonNode venue = FindById(venues, "id", Text(ev, "venueId"));
            if (venue != null) totalSeats += CountSeats(venue);
            if (GetEventStart(ev) > DateTime.UtcNow) upcomingEvents++;
        }
        int bookedSeats = 0, reservedSeats = 0, blockedSeats = 0;
        foreach (JsonNode record in seatRecords)
        {
            string status = Text(record, "status");
            if (status == "booked") bookedSeats++;
            if (status == "reserved") reservedSeats++;
            if (status == "blocked") blockedSeats++;
        }

        int confirmed = 0, cancelled = 0, reserved = 0;
        double revenue = 0;
        Dictionary<string, double> revenueByEvent = new Dictionary<string, double>();
        Dictionary<string, int> seatsByEvent = new Dictionary<string, int>();
        Dictionary<string, double> revenueByCategory = new Dictionary<string, double>();
        foreach (JsonNode booking in bookings)
        {
            string status = Text(booking, "status");
            if (status == "Cancelled") cancelled++;
            if (status == "Reserved") reserved++;
            if (status != "Confirmed") continue;
            confirmed++;
            string eventId = Text(booking, "eventId");
            double total = Num(booking, "total");
            revenue += total;
            revenueByEvent[eventId] = (revenueByEvent.ContainsKey(eventId) ? revenueByEvent[eventId] : 0) + total;
            seatsByEvent[eventId] = (seatsByEvent.ContainsKey(eventId) ? seatsByEvent[eventId] : 0) + booking["seats"].AsArray().Count;
            JsonNode ev = FindById(events, "id", eventId);
            string category = ev == null ? "Removed event" : Text(ev, "category");
            revenueByCategory[category] = (revenueByCategory.ContainsKey(category) ? revenueByCategory[category] : 0) + total;
        }

        JsonArray eventReport = new JsonArray();
        foreach (KeyValuePair<string, double> pair in revenueByEvent.OrderByDescending(p => p.Value))
        {
            JsonNode ev = FindById(events, "id", pair.Key);
            JsonObject row = new JsonObject();
            row["eventId"] = pair.Key;
            row["title"] = ev == null ? "Removed event" : Text(ev, "title");
            row["seatsSold"] = seatsByEvent[pair.Key];
            row["revenue"] = pair.Value;
            eventReport.Add(row);
        }
        JsonArray categoryReport = new JsonArray();
        foreach (KeyValuePair<string, double> pair in revenueByCategory.OrderByDescending(p => p.Value))
        {
            JsonObject row = new JsonObject();
            row["category"] = pair.Key;
            row["revenue"] = pair.Value;
            categoryReport.Add(row);
        }

        JsonObject result = new JsonObject();
        result["totalEvents"] = events.Count;
        result["upcomingEvents"] = upcomingEvents;
        result["totalVenues"] = venues.Count;
        result["totalBookings"] = bookings.Count;
        result["confirmedBookings"] = confirmed;
        result["cancelledBookings"] = cancelled;
        result["reservedBookings"] = reserved;
        result["totalSeats"] = totalSeats;
        result["bookedSeats"] = bookedSeats;
        result["reservedSeats"] = reservedSeats;
        result["blockedSeats"] = blockedSeats;
        result["availableSeats"] = totalSeats - bookedSeats - reservedSeats - blockedSeats;
        result["revenue"] = revenue;
        result["revenueByEvent"] = eventReport;
        result["revenueByCategory"] = categoryReport;
        return Ok(result);
    }
}

// ---------------------------------------------------------------------
// 8. MIDDLEWARE: error handling, CORS and static frontend files
// ---------------------------------------------------------------------
EnsureDataFiles();

// Any unexpected error becomes a clean JSON message instead of a crash.
app.Use(async (context, next) =>
{
    try
    {
        await next();
    }
    catch (Exception ex)
    {
        Console.WriteLine("ERROR: " + ex.Message);
        if (!context.Response.HasStarted)
        {
            context.Response.StatusCode = 500;
            context.Response.ContentType = "application/json";
            JsonObject error = new JsonObject();
            error["error"] = "Server error: " + ex.Message;
            await context.Response.WriteAsync(error.ToJsonString());
        }
    }
});
app.UseCors();

// The same backend also serves the ../Frontend folder, so one URL runs everything.
if (Directory.Exists(frontendFolder))
{
    PhysicalFileProvider frontendFiles = new PhysicalFileProvider(frontendFolder);
    app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = frontendFiles });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = frontendFiles });
}

// ---------------------------------------------------------------------
// 9. API ROUTES
// ---------------------------------------------------------------------
app.MapGet("/api/health", () =>
{
    JsonObject health = new JsonObject();
    health["ok"] = true;
    health["time"] = NowText();
    return Ok(health);
});

app.MapGet("/api/config", () =>
{
    JsonObject config = new JsonObject();
    config["googleMapsApiKey"] = googleMapsApiKey;
    config["reservationMinutes"] = reservationMinutes;
    config["cancellationHoursBefore"] = cancellationHoursBefore;
    config["maxSeatsPerBooking"] = maxSeatsPerBooking;
    config["discountMinSeats"] = discountMinSeats;
    config["discountPercent"] = discountPercent;
    return Ok(config);
});

// ----- public routes -----
app.MapGet("/api/events", (HttpRequest request) => ListEvents(request));
app.MapGet("/api/events/{id}", (string id) => GetEvent(id));
app.MapGet("/api/venues", () => ListVenues());
app.MapGet("/api/venues/{id}/seats", (string id, HttpRequest request) => GetVenueSeats(id, request));
app.MapGet("/api/bookings/{id}", (string id, HttpRequest request) => GetBooking(id, request));
app.MapGet("/api/bookings/{id}/verify", (string id) => VerifyBooking(id));
app.MapGet("/api/users/{id}/bookings", (string id) => GetUserBookings(id));
app.MapPost("/api/bookings/reserve", async (HttpRequest request) => ReserveSeats(await ReadBody(request)));
app.MapPost("/api/bookings/confirm", async (HttpRequest request) => ConfirmBooking(await ReadBody(request)));
app.MapPost("/api/bookings/cancel", async (HttpRequest request) => CancelBooking(await ReadBody(request)));

// ----- admin routes (all except login need a valid Bearer token) -----
app.MapPost("/api/admin/login", async (HttpRequest request) => AdminLogin(await ReadBody(request)));
app.MapGet("/api/admin/dashboard", (HttpRequest request) => IsAdmin(request) ? GetDashboard() : Fail(401, "Admin login required."));
app.MapGet("/api/admin/bookings", (HttpRequest request) => IsAdmin(request) ? AdminListBookings(request) : Fail(401, "Admin login required."));
app.MapPost("/api/admin/bookings/{id}/cancel", (string id, HttpRequest request) => IsAdmin(request) ? AdminCancelBooking(id) : Fail(401, "Admin login required."));
app.MapPost("/api/admin/events", async (HttpRequest request) => IsAdmin(request) ? AddEvent(await ReadBody(request)) : Fail(401, "Admin login required."));
app.MapPut("/api/admin/events/{id}", async (string id, HttpRequest request) => IsAdmin(request) ? UpdateEvent(id, await ReadBody(request)) : Fail(401, "Admin login required."));
app.MapDelete("/api/admin/events/{id}", (string id, HttpRequest request) => IsAdmin(request) ? DeleteEvent(id) : Fail(401, "Admin login required."));
app.MapPost("/api/admin/venues", async (HttpRequest request) => IsAdmin(request) ? AddVenue(await ReadBody(request)) : Fail(401, "Admin login required."));
app.MapPut("/api/admin/venues/{id}", async (string id, HttpRequest request) => IsAdmin(request) ? UpdateVenue(id, await ReadBody(request)) : Fail(401, "Admin login required."));
app.MapDelete("/api/admin/venues/{id}", (string id, HttpRequest request) => IsAdmin(request) ? DeleteVenue(id) : Fail(401, "Admin login required."));
app.MapPut("/api/admin/seats/{id}", async (string id, HttpRequest request) => IsAdmin(request) ? UpdateSeatStatus(id, await ReadBody(request)) : Fail(401, "Admin login required."));

// Unknown /api routes get a JSON 404
app.MapFallback("/api/{**path}", () => Fail(404, "API route not found."));

Console.WriteLine("EVENTRA backend started. Data folder: " + dataFolder);
Console.WriteLine("Frontend folder: " + frontendFolder);
app.Run();
