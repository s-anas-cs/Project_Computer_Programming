namespace cp_proj.Models
{
    // A seat inside a booking (copied at booking time, so the ticket never changes later).
    public struct BookedSeat
    {
        public string SeatId;
        public string RowLabel;
        public int SeatNumber;
        public int RowIndex;
        public int ColIndex;
        public string Tier;
        public double Price;
    }

    // One booking = one Ticket ID, can contain several seats. Saved in bookings.json.
    public struct Booking
    {
        public string TicketId;         // "TKT-PK26-A1B2C3"
        public string EventID;
        // event details copied at booking time
        public string EventTitle;
        public string EventCategory;
        public string EventDate;
        public string EventTime;
        public string Venue;
        public string City;
        // customer details
        public string CustomerId;
        public string CustomerName;
        public string CustomerPhone;
        public string CustomerEmail;
        // seats and money
        public BookedSeat[] Seats;
        public double Subtotal;
        public double Discount;
        public double Tax;
        public double Total;
        public string PromoCodeUsed;    // "" if none
        public string PaymentMethod;
        // status
        public string Status;           // "CONFIRMED" or "CANCELLED"
        public string CreatedAt;        // "2026-12-05T19:30:00"
        public string CancelledAt;      // "" until cancelled
        public double Refund;
    }

    // One line of the cancellation log. Saved in cancellations.json.
    public struct Cancellation
    {
        public string TicketId;
        public string EventID;
        public string CustomerName;
        public string[] SeatIds;        // seats that were released
        public string CancelledAt;
        public double Refund;
        public string Reason;           // "Customer cancellation" or "Event deleted"
    }
}
