using System;
using System.Text;
using cp_proj.Data;
using cp_proj.Models;

namespace cp_proj.Services
{
    // Dashboard numbers, per-event sales, alerts and TXT / CSV export.
    // These are admin-only features - the caller checks AuthServices.IsLoggedIn first.
    public class ReportService
    {
        private FileStorage storage;
        private EventService eventService;
        private BookingService bookingService;

        public ReportService(FileStorage storage, EventService eventService, BookingService bookingService)
        {
            this.storage = storage;
            this.eventService = eventService;
            this.bookingService = bookingService;
        }

        // ---------- numbers ----------

        public EventReport GetEventReport(Event ev)
        {
            EventReport r = new EventReport();
            r.EventID = ev.EventID;
            r.Title = ev.Title;
            r.City = ev.City;

            SeatMap map = eventService.GetSeatMap(ev.EventID);
            r.Capacity = map.CountUsable();
            r.Sold = map.CountBooked();
            if (r.Capacity > 0)
                r.OccupancyPercent = Math.Round(r.Sold * 100.0 / r.Capacity, 1);

            Booking[] all = bookingService.GetAllBookings();
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i].EventID != ev.EventID)
                    continue;
                if (all[i].Status == "CONFIRMED")
                    r.Revenue += all[i].Total;
                else if (all[i].Status == "CANCELLED")
                    r.Cancelled++;
            }
            return r;
        }

        // Everything for the admin dashboard in one go
        public DashboardStats GetDashboardStats()
        {
            Event[] events = eventService.GetAllEvents();
            Booking[] bookings = bookingService.GetAllBookings();

            DashboardStats stats = new DashboardStats();
            stats.TotalEvents = events.Length;
            stats.PerEvent = new EventReport[events.Length];

            for (int i = 0; i < events.Length; i++)
            {
                EventReport r = GetEventReport(events[i]);
                stats.PerEvent[i] = r;
                stats.TicketsSold += r.Sold;
                stats.Capacity += r.Capacity;
                stats.Revenue += r.Revenue;
            }

            stats.AvailableSeats = stats.Capacity - stats.TicketsSold;
            if (stats.Capacity > 0)
                stats.Utilization = Math.Round(stats.TicketsSold * 100.0 / stats.Capacity, 1);

            for (int i = 0; i < bookings.Length; i++)
                if (bookings[i].Status == "CANCELLED")
                    stats.Cancellations++;

            stats.Feed = BuildFeed(bookings);
            return stats;
        }

        // The 15 most recent things that happened (bookings and cancellations)
        private ActivityItem[] BuildFeed(Booking[] bookings)
        {
            ActivityItem[] all = new ActivityItem[bookings.Length * 2];
            int n = 0;

            for (int i = 0; i < bookings.Length; i++)
            {
                ActivityItem booked = new ActivityItem();
                booked.Type = "booked";
                booked.At = bookings[i].CreatedAt;
                booked.Text = bookings[i].CustomerName + " booked " + bookings[i].Seats.Length + " × " + bookings[i].EventTitle;
                booked.Amount = bookings[i].Total;
                booked.TicketId = bookings[i].TicketId;
                all[n] = booked;
                n++;

                if (!string.IsNullOrEmpty(bookings[i].CancelledAt))
                {
                    ActivityItem cancelled = new ActivityItem();
                    cancelled.Type = "cancelled";
                    cancelled.At = bookings[i].CancelledAt;
                    cancelled.Text = bookings[i].CustomerName + " cancelled " + bookings[i].TicketId;
                    cancelled.Amount = -bookings[i].Refund;
                    cancelled.TicketId = bookings[i].TicketId;
                    all[n] = cancelled;
                    n++;
                }
            }

            ActivityItem[] items = new ActivityItem[n];
            Array.Copy(all, items, n);

            // newest first (the dates are written so that text order = time order)
            Array.Sort(items, (x, y) => string.Compare(y.At, x.At, StringComparison.Ordinal));

            int take = Math.Min(15, n);
            ActivityItem[] feed = new ActivityItem[take];
            Array.Copy(items, feed, take);
            return feed;
        }

        // Low-capacity warnings: events with 20% or less of their seats left
        public string[] GetLowCapacityAlerts()
        {
            Event[] events = eventService.GetAllEvents();
            string[] temp = new string[events.Length];
            int n = 0;

            for (int i = 0; i < events.Length; i++)
            {
                SeatMap map = eventService.GetSeatMap(events[i].EventID);
                int usable = map.CountUsable();
                int available = map.CountAvailable();
                if (usable == 0)
                    continue;

                if (available == 0)
                {
                    temp[n] = events[i].Title + " is SOLD OUT";
                    n++;
                }
                else if (available * 100.0 / usable <= 20)
                {
                    temp[n] = events[i].Title + " - only " + available + " seats left";
                    n++;
                }
            }

            string[] result = new string[n];
            Array.Copy(temp, result, n);
            return result;
        }

        // ---------- export ----------

        // reportType: "daily", "event" or "booking"      format: "txt" or "csv"
        // Saves to DataFiles/reports.txt or DataFiles/reports.csv (as in your proposal).
        public bool ExportReport(string reportType, string format, out string fileName, out string message)
        {
            fileName = "";

            if (format != "txt" && format != "csv")
            {
                message = "Format must be txt or csv.";
                return false;
            }
            bool csv = (format == "csv");

            StringBuilder sb = new StringBuilder();
            if (reportType == "daily")
                WriteDailyReport(sb, csv);
            else if (reportType == "event")
                WriteEventReport(sb, csv);
            else if (reportType == "booking")
                WriteBookingReport(sb, csv);
            else
            {
                message = "Report type must be daily, event or booking.";
                return false;
            }

            fileName = csv ? "reports.csv" : "reports.txt";
            if (!storage.WriteText(fileName, sb.ToString()))
            {
                message = "Could not write " + fileName + ".";
                return false;
            }

            message = "Report saved: " + storage.GetPath(fileName);
            return true;
        }

        private void WriteDailyReport(StringBuilder sb, bool csv)
        {
            string today = DateHelper.Today();
            if (!csv)
                sb.AppendLine("DAILY REPORT - " + today);

            sb.AppendLine(Row(new string[] { "Ticket", "Event", "Customer", "Seats", "Total", "Status" }, csv));

            Booking[] all = bookingService.GetAllBookings();
            int seatsSold = 0;
            double revenue = 0;
            for (int i = 0; i < all.Length; i++)
            {
                if (all[i].CreatedAt == null || !all[i].CreatedAt.StartsWith(today))
                    continue;

                sb.AppendLine(Row(new string[] {
                    all[i].TicketId, all[i].EventTitle, all[i].CustomerName,
                    all[i].Seats.Length.ToString(), all[i].Total.ToString(), all[i].Status }, csv));

                if (all[i].Status == "CONFIRMED")
                {
                    seatsSold += all[i].Seats.Length;
                    revenue += all[i].Total;
                }
            }
            sb.AppendLine(Row(new string[] { "TOTAL (confirmed)", "", "", seatsSold.ToString(), revenue.ToString(), "" }, csv));
        }

        private void WriteEventReport(StringBuilder sb, bool csv)
        {
            if (!csv)
                sb.AppendLine("EVENT-WISE REPORT - " + DateHelper.Today());

            sb.AppendLine(Row(new string[] { "Event ID", "Title", "City", "Sold", "Capacity", "Occupancy %", "Revenue", "Cancelled" }, csv));

            DashboardStats stats = GetDashboardStats();
            int cancelledTotal = 0;
            for (int i = 0; i < stats.PerEvent.Length; i++)
            {
                EventReport r = stats.PerEvent[i];
                sb.AppendLine(Row(new string[] {
                    r.EventID, r.Title, r.City, r.Sold.ToString(), r.Capacity.ToString(),
                    r.OccupancyPercent.ToString(), r.Revenue.ToString(), r.Cancelled.ToString() }, csv));
                cancelledTotal += r.Cancelled;
            }
            sb.AppendLine(Row(new string[] {
                "TOTAL", "", "", stats.TicketsSold.ToString(), stats.Capacity.ToString(),
                stats.Utilization.ToString(), stats.Revenue.ToString(), cancelledTotal.ToString() }, csv));
        }

        private void WriteBookingReport(StringBuilder sb, bool csv)
        {
            if (!csv)
                sb.AppendLine("BOOKING SUMMARY - " + DateHelper.Today());

            sb.AppendLine(Row(new string[] { "Ticket", "Event", "Customer", "Phone", "Seats", "Subtotal", "Discount", "Tax", "Total", "Status", "Created" }, csv));

            Booking[] all = bookingService.GetAllBookings();
            for (int i = 0; i < all.Length; i++)
            {
                string seatList = "";
                for (int j = 0; j < all[i].Seats.Length; j++)
                    seatList += all[i].Seats[j].SeatId + " ";

                sb.AppendLine(Row(new string[] {
                    all[i].TicketId, all[i].EventTitle, all[i].CustomerName, all[i].CustomerPhone,
                    seatList.Trim(), all[i].Subtotal.ToString(), all[i].Discount.ToString(),
                    all[i].Tax.ToString(), all[i].Total.ToString(), all[i].Status, all[i].CreatedAt }, csv));
            }
        }

        // Turns a list of cells into one line. CSV: "a","b","c"   TXT: a | b | c
        private string Row(string[] cells, bool csv)
        {
            if (!csv)
                return string.Join(" | ", cells);

            string[] quoted = new string[cells.Length];
            for (int i = 0; i < cells.Length; i++)
            {
                string cell = (cells[i] == null) ? "" : cells[i];
                quoted[i] = "\"" + cell.Replace("\"", "\"\"") + "\"";
            }
            return string.Join(",", quoted);
        }
    }
}
