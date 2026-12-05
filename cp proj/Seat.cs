using System;

namespace cp_proj.Models
{
    // One seat in the 2D seating grid (see SeatMap).
    public struct Seat
    {
        public string SeatId;       // "R01-C05", "RAMPS-VIP-01" or "HUT-03" (same formats as the frontend)
        public string RowLabel;     // "A", "Ramp B", "Lane A"
        public int SeatNumber;      // 1, 2, 3...
        public int RowIndex;        // position in the 2D array
        public int ColIndex;
        public string Tier;         // "REGULAR", "VIP", "RAMP" or "HUT"
        public string Status;       // "AVAILABLE", "BOOKED" or "DISABLED"
        public double Price;
    }

    // A seat that is temporarily reserved for someone who is still checking out (9 minutes).
    // Not saved to a file - holds only matter while the app is running.
    public struct SeatHold
    {
        public string EventID;
        public string SeatId;
        public string SessionId;    // who is holding it (the frontend sends a session id)
        public DateTime ExpiresAt;
    }
}
