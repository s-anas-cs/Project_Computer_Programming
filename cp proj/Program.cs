using System;
using cp_proj.Data;
using cp_proj.Models;
using cp_proj.Services;

// Console test menu. It is ONLY for testing the logic before the frontend is connected.
// All the real work happens inside the services - this file just asks questions and prints answers.
// When we connect the frontend, this file is replaced by the WebView2 bridge.
class Program
{
    // one object of each service, shared by the whole menu
    static FileStorage storage = new FileStorage();
    static AuthServices auth = new AuthServices(storage);
    static EventService events = new EventService(storage);
    static CustomerService customers = new CustomerService(storage);
    static PricingService pricing = new PricingService();
    static SeatHoldService holds = new SeatHoldService();
    static BookingService bookings = new BookingService(storage, events, customers, pricing, holds);
    static ReportService reports = new ReportService(storage, events, bookings);
    static SettingsService settings = new SettingsService(storage);

    static void Main(string[] args)
    {
        // Load order matters: events first, then customers, then bookings
        // (bookings re-book their seats in the event seat grids)
        events.LoadFromFile();
        new SampleData().FillIfEmpty(events);     // adds the demo events the first time only
        customers.LoadFromFile();
        bookings.LoadFromFiles();

        Console.WriteLine("Data folder: " + storage.FolderPath);

        bool running = true;
        while (running)
        {
            Console.WriteLine();
            Console.WriteLine("===== SMART EVENT TICKETING (test menu) =====");
            Console.WriteLine("1  Admin login / logout");
            Console.WriteLine("2  List events");
            Console.WriteLine("3  Show seat map");
            Console.WriteLine("4  Book seats");
            Console.WriteLine("5  Search bookings");
            Console.WriteLine("6  Cancel booking");
            Console.WriteLine("7  Dashboard (admin)");
            Console.WriteLine("8  Export report (admin)");
            Console.WriteLine("9  Backup data (admin)");
            Console.WriteLine("0  Exit");

            string choice = Ask("Choose: ");
            switch (choice)
            {
                case "1": DoLogin(); break;
                case "2": ShowEvents(); break;
                case "3": ShowSeatMap(); break;
                case "4": DoBooking(); break;
                case "5": DoSearch(); break;
                case "6": DoCancel(); break;
                case "7": ShowDashboard(); break;
                case "8": DoExport(); break;
                case "9": DoBackup(); break;
                case "0": running = false; break;
                default: Console.WriteLine("Unknown option."); break;
            }
        }
    }

    // asks a question and returns the typed text (never null)
    static string Ask(string question)
    {
        Console.Write(question);
        string text = Console.ReadLine();
        if (text == null)
            return "";
        return text.Trim();
    }

    // admin-only features call this first
    static bool NeedAdmin()
    {
        if (auth.IsLoggedIn())
            return true;
        Console.WriteLine("Admin login required (option 1).");
        return false;
    }

    static void DoLogin()
    {
        if (auth.IsLoggedIn())
        {
            auth.AdminLogout();
            Console.WriteLine("Logged out.");
            return;
        }

        for (int attempt = 1; attempt <= 3; attempt++)
        {
            string user = Ask("Username: ");
            string pass = Ask("Password: ");
            string message;
            if (auth.AdminLogin(user, pass, out message))
            {
                Console.WriteLine(message);
                return;
            }
            Console.WriteLine(message + " (attempt " + attempt + " of 3)");
        }
    }

    static void ShowEvents()
    {
        string search = Ask("Search text (empty = all): ");
        Event[] list = events.SearchEvents(search);

        for (int i = 0; i < list.Length; i++)
        {
            SeatMap map = events.GetSeatMap(list[i].EventID);
            Console.WriteLine(list[i].EventID + " | " + list[i].Title + " | " + list[i].Category
                + " | " + list[i].Date + " " + list[i].Time + " | " + list[i].City
                + " | Rs." + list[i].RegularPrice + "/" + list[i].VipPrice
                + " | free seats: " + map.CountAvailable());
        }
        Console.WriteLine(list.Length + " event(s).");
    }

    static void ShowSeatMap()
    {
        string eventId = Ask("Event ID (e.g. EVT-1001): ").ToUpper();
        SeatMap map = events.GetSeatMap(eventId);
        if (map == null)
        {
            Console.WriteLine("Event not found.");
            return;
        }

        Console.WriteLine("o = free   V = free VIP   X = booked   # = disabled");
        for (int r = 0; r < map.GetRows(); r++)
        {
            for (int c = 0; c < map.GetColumns(); c++)
            {
                Seat s = map.GetSeat(r, c);
                char symbol = 'o';
                if (s.Status == "BOOKED") symbol = 'X';
                else if (s.Status == "DISABLED") symbol = '#';
                else if (SeatMap.IsVipSeat(s)) symbol = 'V';
                Console.Write(symbol + " ");
            }
            Console.WriteLine();
        }

        // print a few free seat IDs so you know what to type when booking
        Seat[] all = map.GetAllSeats();
        string sample = "";
        int shown = 0;
        for (int i = 0; i < all.Length && shown < 6; i++)
        {
            if (all[i].Status == "AVAILABLE")
            {
                sample += all[i].SeatId + "  ";
                shown++;
            }
        }
        Console.WriteLine("Free seat IDs, e.g.: " + sample);
    }

    static void DoBooking()
    {
        string eventId = Ask("Event ID: ").ToUpper();
        string seatText = Ask("Seat IDs (separated by commas): ");
        string[] seatIds = seatText.Split(',');
        for (int i = 0; i < seatIds.Length; i++)
            seatIds[i] = seatIds[i].Trim().ToUpper();

        string name = Ask("Full name: ");
        string phone = Ask("Phone (e.g. 0300 1234567): ");
        string email = Ask("Email (optional): ");
        string promo = Ask("Promo code (optional, try PAK2026): ");

        // In the real app the frontend sends a session id. Here we just use a fixed one.
        string sessionId = "console";

        // step 1: hold the seats (like clicking them on the seat map)
        DateTime expires;
        string message;
        if (!holds.HoldSeats(eventId, sessionId, seatIds, events.GetSeatMap(eventId), out expires, out message))
        {
            Console.WriteLine("Could not hold seats: " + message);
            return;
        }

        // step 2: confirm the booking (like pressing the pay button)
        Booking b;
        if (!bookings.ConfirmBooking(eventId, sessionId, seatIds, name, phone, email, promo, "card", out b, out message))
        {
            Console.WriteLine("Booking failed: " + message);
            holds.ReleaseAllForSession(eventId, sessionId);
            return;
        }

        Console.WriteLine();
        Console.WriteLine("---------- TICKET ----------");
        Console.WriteLine("Ticket ID : " + b.TicketId);
        Console.WriteLine("Event     : " + b.EventTitle + " (" + b.EventDate + " " + b.EventTime + ")");
        Console.WriteLine("Venue     : " + b.Venue + ", " + b.City);
        Console.WriteLine("Customer  : " + b.CustomerName + " " + b.CustomerPhone);
        for (int i = 0; i < b.Seats.Length; i++)
            Console.WriteLine("Seat      : " + b.Seats[i].SeatId + " (" + b.Seats[i].Tier + ") Rs." + b.Seats[i].Price);
        Console.WriteLine("Subtotal  : " + b.Subtotal);
        Console.WriteLine("Discount  : " + b.Discount + " " + b.PromoCodeUsed);
        Console.WriteLine("Tax (16%) : " + b.Tax);
        Console.WriteLine("TOTAL     : Rs." + b.Total);
        Console.WriteLine("----------------------------");
    }

    static void DoSearch()
    {
        string term = Ask("Search (ticket ID, name, phone or event): ");
        Booking[] found = bookings.SearchBookings(term, "all");
        for (int i = 0; i < found.Length; i++)
        {
            Console.WriteLine(found[i].TicketId + " | " + found[i].CustomerName + " | " + found[i].EventTitle
                + " | seats: " + found[i].Seats.Length + " | Rs." + found[i].Total + " | " + found[i].Status);
        }
        Console.WriteLine(found.Length + " result(s).");
    }

    static void DoCancel()
    {
        string ticketId = Ask("Ticket ID to cancel: ");
        Booking cancelled;
        string message;
        bookings.CancelBooking(ticketId, out cancelled, out message);
        Console.WriteLine(message);
    }

    static void ShowDashboard()
    {
        if (!NeedAdmin())
            return;

        DashboardStats stats = reports.GetDashboardStats();
        Console.WriteLine("Events: " + stats.TotalEvents + " | Tickets sold: " + stats.TicketsSold
            + " | Free seats: " + stats.AvailableSeats + " | Cancellations: " + stats.Cancellations
            + " | Revenue: Rs." + stats.Revenue + " | Utilization: " + stats.Utilization + "%");

        string[] alerts = reports.GetLowCapacityAlerts();
        for (int i = 0; i < alerts.Length; i++)
            Console.WriteLine("ALERT: " + alerts[i]);

        Console.WriteLine("Recent activity:");
        for (int i = 0; i < stats.Feed.Length; i++)
            Console.WriteLine("  " + stats.Feed[i].At + "  " + stats.Feed[i].Text + "  Rs." + stats.Feed[i].Amount);
    }

    static void DoExport()
    {
        if (!NeedAdmin())
            return;

        string type = Ask("Report type (daily / event / booking): ");
        string format = Ask("Format (txt / csv): ");
        string fileName;
        string message;
        reports.ExportReport(type, format, out fileName, out message);
        Console.WriteLine(message);
    }

    static void DoBackup()
    {
        if (!NeedAdmin())
            return;

        string name;
        string message;
        settings.BackupData(out name, out message);
        Console.WriteLine(message);
    }
}
