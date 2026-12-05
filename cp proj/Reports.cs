namespace cp_proj.Models
{
    // Sales numbers for one event.
    public struct EventReport
    {
        public string EventID;
        public string Title;
        public string City;
        public int Sold;
        public int Capacity;            // seats that can be booked (disabled seats not counted)
        public double OccupancyPercent;
        public double Revenue;          // confirmed bookings only
        public int Cancelled;
    }

    // One line in the "recent activity" feed on the dashboard.
    public struct ActivityItem
    {
        public string Type;             // "booked" or "cancelled"
        public string At;
        public string Text;
        public double Amount;
        public string TicketId;
    }

    // Everything the admin dashboard shows.
    public struct DashboardStats
    {
        public int TotalEvents;
        public int TicketsSold;
        public int Capacity;
        public int AvailableSeats;
        public double Utilization;      // percent of seats sold
        public double Revenue;
        public int Cancellations;
        public EventReport[] PerEvent;
        public ActivityItem[] Feed;
    }
}
