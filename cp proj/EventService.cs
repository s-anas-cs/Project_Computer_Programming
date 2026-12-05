using System;
using System.Globalization;
using cp_proj.Data;
using cp_proj.Models;

namespace cp_proj.Services
{
    // All event CRUD: add, view, update, delete, search.
    // Events live in a 1D array; seatMaps[i] is the 2D seat grid of events[i].
    public class EventService
    {
        private Event[] events = new Event[200];
        private SeatMap[] seatMaps = new SeatMap[200];
        private int count = 0;
        private FileStorage storage;

        private string[] categories = { "Concert", "Sports", "Seminar", "Workshop", "Theatre", "Festival" };

        public EventService(FileStorage storage)
        {
            this.storage = storage;
        }

        // ---------- loading / saving ----------

        // Reads events.json into the array and builds a seat grid for every event.
        // (Booked seats are added afterwards by BookingService.LoadFromFiles.)
        public void LoadFromFile()
        {
            Event[] loaded = storage.LoadArray<Event>(FileStorage.EventsFile);
            events = new Event[200];
            seatMaps = new SeatMap[200];
            count = 0;

            for (int i = 0; i < loaded.Length && count < events.Length; i++)
            {
                events[count] = loaded[i];
                seatMaps[count] = BuildSeatMap(loaded[i]);
                count++;
            }
        }

        public void SaveToFile()
        {
            storage.SaveArray(FileStorage.EventsFile, events, count);
        }

        private SeatMap BuildSeatMap(Event e)
        {
            return new SeatMap(e.LayoutType, e.Rows, e.Columns, e.RegularPrice, e.VipPrice, e.DisabledSeatIds);
        }

        // ---------- reading ----------

        public int GetEventCount()
        {
            return count;
        }

        public Event[] GetAllEvents()
        {
            Event[] result = new Event[count];
            for (int i = 0; i < count; i++)
                result[i] = events[i];
            return result;
        }

        public bool GetEventById(string id, out Event found)
        {
            for (int i = 0; i < count; i++)
            {
                if (events[i].EventID == id)
                {
                    found = events[i];
                    return true;
                }
            }
            found = new Event();
            return false;
        }

        // The seat grid of an event (null if the event does not exist)
        public SeatMap GetSeatMap(string eventId)
        {
            for (int i = 0; i < count; i++)
            {
                if (events[i].EventID == eventId)
                    return seatMaps[i];
            }
            return null;
        }

        public Event[] GetEventsByCategory(string category)
        {
            int matches = 0;
            for (int i = 0; i < count; i++)
                if (events[i].Category == category)
                    matches++;

            Event[] result = new Event[matches];
            int index = 0;
            for (int i = 0; i < count; i++)
            {
                if (events[i].Category == category)
                {
                    result[index] = events[i];
                    index++;
                }
            }
            return result;
        }

        // Searches title, category, venue, city and address (not case sensitive)
        public Event[] SearchEvents(string text)
        {
            if (string.IsNullOrWhiteSpace(text))
                return GetAllEvents();

            text = text.Trim();
            int matches = 0;
            for (int i = 0; i < count; i++)
                if (EventMatches(events[i], text))
                    matches++;

            Event[] result = new Event[matches];
            int index = 0;
            for (int i = 0; i < count; i++)
            {
                if (EventMatches(events[i], text))
                {
                    result[index] = events[i];
                    index++;
                }
            }
            return result;
        }

        private bool EventMatches(Event e, string text)
        {
            return Has(e.Title, text) || Has(e.Category, text) || Has(e.Venue, text)
                || Has(e.City, text) || Has(e.Address, text);
        }

        private static bool Has(string source, string text)
        {
            return source != null && source.IndexOf(text, StringComparison.OrdinalIgnoreCase) >= 0;
        }

        // ---------- rules ----------

        // The category decides which 3D layout the frontend draws
        public string GetLayoutType(string category)
        {
            switch (category)
            {
                case "Concert": return "concert";
                case "Sports": return "stadium";
                case "Festival": return "festival";
                default: return "auditorium";
            }
        }

        // Same rules as the frontend form
        public bool ValidateEvent(Event e, out string message)
        {
            if (string.IsNullOrWhiteSpace(e.Title))
            {
                message = "Title is required.";
                return false;
            }

            bool validCategory = false;
            for (int i = 0; i < categories.Length; i++)
                if (categories[i] == e.Category)
                    validCategory = true;
            if (!validCategory)
            {
                message = "Invalid category.";
                return false;
            }

            DateTime parsed;
            if (!DateTime.TryParseExact(e.Date, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out parsed))
            {
                message = "Invalid date (use yyyy-MM-dd).";
                return false;
            }

            if (string.IsNullOrWhiteSpace(e.Time))
            {
                message = "Time is required.";
                return false;
            }
            if (string.IsNullOrWhiteSpace(e.Venue) || string.IsNullOrWhiteSpace(e.City))
            {
                message = "Venue name and city are required.";
                return false;
            }
            if (e.Rows < 3 || e.Rows > 14)
            {
                message = "Rows must be 3-14.";
                return false;
            }
            if (e.Columns < 4 || e.Columns > 40)
            {
                message = "Columns must be 4-40.";
                return false;
            }
            if (e.RegularPrice <= 0 || e.VipPrice <= 0)
            {
                message = "Prices must be positive PKR amounts.";
                return false;
            }

            message = "";
            return true;
        }

        // Next ID: EVT-1001, EVT-1002...
        private string GenerateEventId()
        {
            int max = 1000;
            for (int i = 0; i < count; i++)
            {
                string id = events[i].EventID;
                if (id != null && id.StartsWith("EVT-"))
                {
                    int number;
                    if (int.TryParse(id.Substring(4), out number) && number > max)
                        max = number;
                }
            }
            return "EVT-" + (max + 1);
        }

        // ---------- create / update / delete (admin only - the caller checks AuthServices.IsLoggedIn) ----------

        public bool AddEvent(Event e, out string message)
        {
            if (count >= events.Length)
            {
                message = "Event storage is full.";
                return false;
            }
            if (!ValidateEvent(e, out message))
                return false;

            e.EventID = GenerateEventId();
            e.Title = e.Title.Trim();
            e.LayoutType = GetLayoutType(e.Category);

            // build a temporary grid just to pick which seats are disabled
            SeatMap temp = new SeatMap(e.LayoutType, e.Rows, e.Columns, e.RegularPrice, e.VipPrice, null);
            e.DisabledSeatIds = temp.PickRandomDisabled(e.LayoutType);

            events[count] = e;
            seatMaps[count] = BuildSeatMap(e);
            count++;

            SaveToFile();
            message = "Event added.";
            return true;
        }

        // hasActiveBookings = true if the event already has confirmed bookings
        // (ask BookingService.HasActiveBookings). Then the grid size cannot change.
        public bool UpdateEvent(string id, Event newData, bool hasActiveBookings, out string message)
        {
            int index = -1;
            for (int i = 0; i < count; i++)
                if (events[i].EventID == id)
                    index = i;

            if (index == -1)
            {
                message = "Event not found.";
                return false;
            }
            if (!ValidateEvent(newData, out message))
                return false;

            Event old = events[index];
            newData.EventID = old.EventID;
            newData.Title = newData.Title.Trim();
            newData.LayoutType = GetLayoutType(newData.Category);

            bool gridChanged = newData.Rows != old.Rows
                            || newData.Columns != old.Columns
                            || newData.LayoutType != old.LayoutType;

            if (gridChanged && hasActiveBookings)
            {
                message = "Grid size / category layout cannot change while confirmed bookings exist.";
                return false;
            }

            if (gridChanged)
            {
                // brand new grid
                SeatMap temp = new SeatMap(newData.LayoutType, newData.Rows, newData.Columns, newData.RegularPrice, newData.VipPrice, null);
                newData.DisabledSeatIds = temp.PickRandomDisabled(newData.LayoutType);
                events[index] = newData;
                seatMaps[index] = BuildSeatMap(newData);
            }
            else
            {
                // same grid: keep the disabled seats, only update the prices
                newData.DisabledSeatIds = old.DisabledSeatIds;
                events[index] = newData;
                seatMaps[index].UpdatePrices(newData.RegularPrice, newData.VipPrice);
            }

            SaveToFile();
            message = "Event updated.";
            return true;
        }

        // Call BookingService.CancelAllForEvent(id) BEFORE this, so customers get refunded.
        public bool DeleteEvent(string id, out string message)
        {
            int index = -1;
            for (int i = 0; i < count; i++)
                if (events[i].EventID == id)
                    index = i;

            if (index == -1)
            {
                message = "Event not found.";
                return false;
            }

            // shift everything after it one place to the left
            for (int i = index; i < count - 1; i++)
            {
                events[i] = events[i + 1];
                seatMaps[i] = seatMaps[i + 1];
            }
            count--;
            events[count] = new Event();
            seatMaps[count] = null;

            SaveToFile();
            message = "Event deleted.";
            return true;
        }
    }
}
