using System;
using cp_proj.Data;
using cp_proj.Models;

namespace cp_proj.Services
{
    // The booking engine: confirm bookings, search them, cancel them.
    // NOTE: this REPLACES the BookingService I gave you earlier. The frontend books several seats
    // under ONE ticket and shows tax / discount lines, so the old one-seat version no longer fits.
    public class BookingService
    {
        private Booking[] bookings = new Booking[5000];
        private Cancellation[] cancellations = new Cancellation[5000];
        private int bookingCount = 0;
        private int cancellationCount = 0;

        private FileStorage storage;
        private EventService eventService;
        private CustomerService customerService;
        private PricingService pricingService;
        private SeatHoldService holdService;

        private Random random = new Random();

        public const double RefundRate = 0.90;   // customers get 90% back when they cancel

        public BookingService(FileStorage storage, EventService eventService, CustomerService customerService,
                              PricingService pricingService, SeatHoldService holdService)
        {
            this.storage = storage;
            this.eventService = eventService;
            this.customerService = customerService;
            this.pricingService = pricingService;
            this.holdService = holdService;
        }

        // ---------- loading / saving ----------

        // Call this AFTER eventService.LoadFromFile().
        public void LoadFromFiles()
        {
            Booking[] loadedBookings = storage.LoadArray<Booking>(FileStorage.BookingsFile);
            bookings = new Booking[5000];
            bookingCount = 0;
            for (int i = 0; i < loadedBookings.Length && bookingCount < bookings.Length; i++)
            {
                bookings[bookingCount] = loadedBookings[i];
                bookingCount++;
            }

            Cancellation[] loadedCancellations = storage.LoadArray<Cancellation>(FileStorage.CancellationsFile);
            cancellations = new Cancellation[5000];
            cancellationCount = 0;
            for (int i = 0; i < loadedCancellations.Length && cancellationCount < cancellations.Length; i++)
            {
                cancellations[cancellationCount] = loadedCancellations[i];
                cancellationCount++;
            }

            RestoreBookedSeats();
        }

        // The seat grids are rebuilt every time the app starts, so we mark the seats of every
        // CONFIRMED booking as BOOKED again. This is what prevents double-booking after a restart.
        // (Also call this again after a backup restore.)
        public void RestoreBookedSeats()
        {
            for (int i = 0; i < bookingCount; i++)
            {
                if (bookings[i].Status != "CONFIRMED" || bookings[i].Seats == null)
                    continue;

                SeatMap map = eventService.GetSeatMap(bookings[i].EventID);
                if (map == null)
                    continue;

                for (int j = 0; j < bookings[i].Seats.Length; j++)
                    map.BookSeat(bookings[i].Seats[j].SeatId);
            }
        }

        private void SaveBookings()
        {
            storage.SaveArray(FileStorage.BookingsFile, bookings, bookingCount);
        }

        private void SaveCancellations()
        {
            storage.SaveArray(FileStorage.CancellationsFile, cancellations, cancellationCount);
        }

        // ---------- booking ----------

        // Books ALL the seats under one ticket. Everything is checked first, and only if all checks
        // pass do we change anything - so a failed booking never leaves half-booked seats.
        // The seats must already be held by 'sessionId' (see SeatHoldService.HoldSeats).
        public bool ConfirmBooking(string eventId, string sessionId, string[] seatIds,
                                   string customerName, string customerPhone, string customerEmail,
                                   string promoCode, string paymentMethod,
                                   out Booking booking, out string message)
        {
            booking = new Booking();

            // 1. event
            Event ev;
            if (!eventService.GetEventById(eventId, out ev))
            {
                message = "Event not found.";
                return false;
            }

            // 2. seats chosen?
            if (seatIds == null || seatIds.Length == 0)
            {
                message = "No seats selected.";
                return false;
            }
            if (bookingCount >= bookings.Length)
            {
                message = "Booking storage is full.";
                return false;
            }

            // 3. customer details
            string nameError, phoneError, emailError;
            if (!customerService.ValidateCustomer(customerName, customerPhone, customerEmail,
                                                  out nameError, out phoneError, out emailError))
            {
                message = "Please correct the highlighted fields.";
                return false;
            }

            // 4. every seat must exist, be AVAILABLE and be held by this customer
            SeatMap map = eventService.GetSeatMap(eventId);
            BookedSeat[] chosen = new BookedSeat[seatIds.Length];
            double subtotal = 0;

            for (int i = 0; i < seatIds.Length; i++)
            {
                for (int j = 0; j < i; j++)
                {
                    if (seatIds[j] == seatIds[i])
                    {
                        message = "The same seat was selected twice.";
                        return false;
                    }
                }

                Seat seat;
                if (!map.FindSeat(seatIds[i], out seat)
                    || seat.Status != "AVAILABLE"
                    || !holdService.IsHeldBy(eventId, seatIds[i], sessionId))
                {
                    message = "Your seat hold expired or a seat was taken. Please reselect.";
                    return false;
                }

                BookedSeat bs = new BookedSeat();
                bs.SeatId = seat.SeatId;
                bs.RowLabel = seat.RowLabel;
                bs.SeatNumber = seat.SeatNumber;
                bs.RowIndex = seat.RowIndex;
                bs.ColIndex = seat.ColIndex;
                bs.Tier = seat.Tier;
                bs.Price = seat.Price;
                chosen[i] = bs;
                subtotal += seat.Price;
            }

            // 5. promo code (optional)
            PromoCode promo = new PromoCode();
            bool hasPromo = false;
            if (!string.IsNullOrWhiteSpace(promoCode))
            {
                if (!pricingService.ValidatePromo(promoCode, ev.Category, out promo, out message))
                    return false;
                hasPromo = true;
            }

            // 6. save / update the customer record
            Customer customer;
            if (!customerService.SaveCustomer(customerName, customerPhone, customerEmail, out customer, out message))
                return false;

            // ---- everything is valid: now we change data ----
            PriceBreakdown price = pricingService.Calculate(subtotal, hasPromo, promo);

            for (int i = 0; i < seatIds.Length; i++)
                map.BookSeat(seatIds[i]);
            holdService.RemoveAfterBooking(eventId, seatIds);

            Booking b = new Booking();
            b.TicketId = GenerateTicketId();
            b.EventID = ev.EventID;
            b.EventTitle = ev.Title;
            b.EventCategory = ev.Category;
            b.EventDate = ev.Date;
            b.EventTime = ev.Time;
            b.Venue = ev.Venue;
            b.City = ev.City;
            b.CustomerId = customer.CustomerId;
            b.CustomerName = customer.Name;
            b.CustomerPhone = customer.Phone;
            b.CustomerEmail = customer.Email;
            b.Seats = chosen;
            b.Subtotal = price.Subtotal;
            b.Discount = price.Discount;
            b.Tax = price.Tax;
            b.Total = price.Total;
            b.PromoCodeUsed = price.PromoCodeUsed;
            b.PaymentMethod = string.IsNullOrWhiteSpace(paymentMethod) ? "card" : paymentMethod;
            b.Status = "CONFIRMED";
            b.CreatedAt = DateHelper.Now();
            b.CancelledAt = "";
            b.Refund = 0;

            bookings[bookingCount] = b;
            bookingCount++;
            SaveBookings();

            booking = b;
            message = "Booking confirmed.";
            return true;
        }

        // TKT-PK26-A1B2C3 (6 random hex digits, checked so it is never used twice)
        private string GenerateTicketId()
        {
            string id;
            do
            {
                id = "TKT-PK26-" + random.Next(0, 0x1000000).ToString("X6");
            } while (TicketExists(id));
            return id;
        }

        private bool TicketExists(string id)
        {
            for (int i = 0; i < bookingCount; i++)
                if (bookings[i].TicketId == id)
                    return true;
            return false;
        }

        // ---------- reading / searching ----------

        public int GetBookingCount()
        {
            return bookingCount;
        }

        public Booking[] GetAllBookings()
        {
            Booking[] result = new Booking[bookingCount];
            for (int i = 0; i < bookingCount; i++)
                result[i] = bookings[i];
            return result;
        }

        public Cancellation[] GetAllCancellations()
        {
            Cancellation[] result = new Cancellation[cancellationCount];
            for (int i = 0; i < cancellationCount; i++)
                result[i] = cancellations[i];
            return result;
        }

        public bool GetBookingByTicketId(string ticketId, out Booking found)
        {
            found = new Booking();
            if (string.IsNullOrWhiteSpace(ticketId))
                return false;

            string id = ticketId.Trim().ToUpper();
            for (int i = 0; i < bookingCount; i++)
            {
                if (bookings[i].TicketId == id)
                {
                    found = bookings[i];
                    return true;
                }
            }
            return false;
        }

        // All bookings of one phone number, newest first (the "Your passbook" list)
        public Booking[] GetBookingsByPhone(string phone)
        {
            string normalized;
            if (!customerService.NormalizePhone(phone, out normalized))
                return new Booking[0];

            int matches = 0;
            for (int i = 0; i < bookingCount; i++)
                if (bookings[i].CustomerPhone == normalized)
                    matches++;

            Booking[] result = new Booking[matches];
            int index = 0;
            for (int i = bookingCount - 1; i >= 0; i--)      // newest first
            {
                if (bookings[i].CustomerPhone == normalized)
                {
                    result[index] = bookings[i];
                    index++;
                }
            }
            return result;
        }

        // field: "all", "ticketId", "name", "phone" or "event". Newest first, max 40 results.
        public Booking[] SearchBookings(string term, string field)
        {
            if (string.IsNullOrWhiteSpace(term))
                return new Booking[0];

            term = term.Trim();
            Booking[] temp = new Booking[40];
            int n = 0;

            for (int i = bookingCount - 1; i >= 0 && n < 40; i--)     // newest first
            {
                if (BookingMatches(bookings[i], term, field))
                {
                    temp[n] = bookings[i];
                    n++;
                }
            }

            Booking[] result = new Booking[n];
            Array.Copy(temp, result, n);
            return result;
        }

        private bool BookingMatches(Booking b, string term, string field)
        {
            bool byTicket = Has(b.TicketId, term);
            bool byName = Has(b.CustomerName, term);
            bool byEvent = Has(b.EventTitle, term);

            // phone search only starts after 4 digits, and ignores spaces and "+"
            bool byPhone = false;
            string digits = DigitsOnly(term);
            if (digits.Length >= 4)
                byPhone = DigitsOnly(b.CustomerPhone).Contains(digits);

            switch (field)
            {
                case "ticketId": return byTicket;
                case "name": return byName;
                case "phone": return byPhone;
                case "event": return byEvent;
                default: return byTicket || byName || byPhone || byEvent;
            }
        }

        private static bool Has(string source, string text)
        {
            return source != null && source.IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        private static string DigitsOnly(string text)
        {
            if (text == null)
                return "";
            string result = "";
            for (int i = 0; i < text.Length; i++)
                if (text[i] >= '0' && text[i] <= '9')
                    result += text[i];
            return result;
        }

        // ---------- cancellation ----------

        // Verifies the ticket, releases its seats, refunds 90% and writes the cancellation log.
        public bool CancelBooking(string ticketId, out Booking cancelled, out string message)
        {
            cancelled = new Booking();

            if (string.IsNullOrWhiteSpace(ticketId))
            {
                message = "Please enter a Ticket ID.";
                return false;
            }

            string id = ticketId.Trim().ToUpper();
            for (int i = 0; i < bookingCount; i++)
            {
                if (bookings[i].TicketId != id)
                    continue;

                if (bookings[i].Status == "CANCELLED")
                {
                    message = "This booking is already cancelled.";
                    return false;
                }

                // give the seats back
                SeatMap map = eventService.GetSeatMap(bookings[i].EventID);
                if (map != null)
                {
                    for (int j = 0; j < bookings[i].Seats.Length; j++)
                        map.ReleaseSeat(bookings[i].Seats[j].SeatId);
                }

                bookings[i].Status = "CANCELLED";
                bookings[i].CancelledAt = DateHelper.Now();
                bookings[i].Refund = Math.Round(bookings[i].Total * RefundRate, MidpointRounding.AwayFromZero);

                LogCancellation(bookings[i], "Customer cancellation");
                SaveBookings();
                SaveCancellations();

                cancelled = bookings[i];
                message = "Booking cancelled. Refund: Rs. " + bookings[i].Refund;
                return true;
            }

            message = "Ticket not found.";
            return false;
        }

        // When an admin deletes an event, every confirmed booking of it is cancelled with a FULL refund.
        // Call this BEFORE EventService.DeleteEvent. (The seats do not need releasing - the event is going away.)
        // Returns how many bookings were cancelled.
        public int CancelAllForEvent(string eventId)
        {
            int cancelledCount = 0;
            for (int i = 0; i < bookingCount; i++)
            {
                if (bookings[i].EventID == eventId && bookings[i].Status == "CONFIRMED")
                {
                    bookings[i].Status = "CANCELLED";
                    bookings[i].CancelledAt = DateHelper.Now();
                    bookings[i].Refund = bookings[i].Total;
                    LogCancellation(bookings[i], "Event deleted");
                    cancelledCount++;
                }
            }

            if (cancelledCount > 0)
            {
                SaveBookings();
                SaveCancellations();
            }
            return cancelledCount;
        }

        // true if the event still has confirmed bookings (used by EventService.UpdateEvent)
        public bool HasActiveBookings(string eventId)
        {
            for (int i = 0; i < bookingCount; i++)
                if (bookings[i].EventID == eventId && bookings[i].Status == "CONFIRMED")
                    return true;
            return false;
        }

        private void LogCancellation(Booking b, string reason)
        {
            if (cancellationCount >= cancellations.Length)
                return;

            string[] seatIds = new string[b.Seats.Length];
            for (int i = 0; i < b.Seats.Length; i++)
                seatIds[i] = b.Seats[i].SeatId;

            Cancellation c = new Cancellation();
            c.TicketId = b.TicketId;
            c.EventID = b.EventID;
            c.CustomerName = b.CustomerName;
            c.SeatIds = seatIds;
            c.CancelledAt = b.CancelledAt;
            c.Refund = b.Refund;
            c.Reason = reason;

            cancellations[cancellationCount] = c;
            cancellationCount++;
        }
    }
}
