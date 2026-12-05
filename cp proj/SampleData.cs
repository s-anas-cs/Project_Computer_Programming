using cp_proj.Models;

namespace cp_proj.Services
{
    // Fills events.json with the same 12 demo events the frontend shows,
    // but ONLY if there are no events yet. Dates are counted from today.
    public class SampleData
    {
        public void FillIfEmpty(EventService eventService)
        {
            if (eventService.GetEventCount() > 0)
                return;

            Add(eventService, "PSL 2026: Karachi Kings vs Lahore Qalandars", "Sports", 6, "7:00 PM", "National Stadium Karachi", "Stadium Road, Karachi", "Karachi", 24.8924, 67.0822, "Gate B - VIP North", 6, 28, 3500, 15000, "The Karachi derby under floodlights. Curved bowl seating across five tiers.");
            Add(eventService, "PSL 2026 Grand Final", "Sports", 24, "7:30 PM", "Gaddafi Stadium", "Ferozepur Road, Lahore", "Lahore", 31.5135, 74.3330, "Gate 3 - Pavilion VIP", 7, 32, 5000, 25000, "The season decider at the home of cricket in Lahore.");
            Add(eventService, "National Football Championship Final", "Sports", 15, "5:00 PM", "Jinnah Sports Stadium", "Kashmir Highway, Islamabad", "Islamabad", 33.7114, 73.0764, "Gate A - Main West", 5, 24, 800, 4000, "The country’s top football clubs battle for the national title.");
            Add(eventService, "Sufi & Qawwali Night", "Concert", 9, "8:30 PM", "Alhamra Arts Council", "The Mall, Lahore", "Lahore", 31.5519, 74.3358, "Gate 2 - Mall Road VIP", 5, 10, 2500, 9000, "A soulful evening of Sufi kalam and Qawwali. Stand on the VIP front pit or general ramps.");
            Add(eventService, "Sound of Karachi Live – Open Air Concert", "Concert", 18, "8:00 PM", "Expo Center Karachi", "University Road, Karachi", "Karachi", 24.8996, 67.0752, "Gate C - Artist Entry North", 6, 12, 3000, 12000, "Pakistan’s biggest indie, fusion and pop acts on one stage.");
            Add(eventService, "National Tech Summit 2026", "Seminar", 21, "9:30 AM", "Pak-China Friendship Centre", "Constitution Avenue, Islamabad", "Islamabad", 33.7005, 73.0816, "Gate 1 - Delegates Lobby", 9, 14, 1500, 6000, "Keynotes on AI, fintech and the digital economy of Pakistan.");
            Add(eventService, "AI & Cloud Engineering Workshop", "Workshop", 13, "10:00 AM", "Arfa Software Technology Park", "Ferozepur Road, Lahore", "Lahore", 31.4985, 74.3300, "Gate B - Tower Lobby", 6, 10, 2000, 5000, "Hands-on, project-based workshop for engineers and founders.");
            Add(eventService, "Ghalib: The Stage Play", "Theatre", 8, "7:30 PM", "NAPA – National Academy of Performing Arts", "Frere Town, Karachi", "Karachi", 24.8397, 67.0382, "Gate A - Main Foyer", 8, 12, 1800, 5500, "A lyrical retelling of Mirza Ghalib’s life in Urdu.");
            Add(eventService, "Anarkali – Musical Drama", "Theatre", 30, "8:00 PM", "Alhamra Hall 1", "The Mall, Lahore", "Lahore", 31.5548, 74.3345, "Gate 1 - Hall Entrance", 7, 12, 1500, 4500, "A grand musical production in the heart of Lahore.");
            Add(eventService, "Karachi Art & Craft Exhibition", "Festival", 12, "11:00 AM", "Expo Center Karachi", "University Road, Karachi", "Karachi", 24.9005, 67.0768, "Gate A - Exhibitor North", 4, 6, 4000, 12000, "Book a family hut at Pakistan’s largest art, truck-art and craft showcase.");
            Add(eventService, "Peshawar Heritage & Food Mela", "Festival", 16, "4:00 PM", "Jinnah Park Peshawar", "Khyber Road, Peshawar", "Peshawar", 34.0080, 71.5640, "Gate B - Heritage Arch", 4, 7, 3500, 10000, "Chapli kebab, kahwa and folk music under the stars — VIP and general huts for groups.");
            Add(eventService, "Faisalabad Folk & Culture Mela", "Festival", 27, "3:00 PM", "Jinnah Gardens (Company Bagh)", "Canal Road, Faisalabad", "Faisalabad", 31.4290, 73.0970, "Gate 2 - Clock Tower Side", 5, 6, 3000, 9000, "Punjabi folk, bhangra and artisan stalls across open grounds.");
        }

        private void Add(EventService service, string title, string category, int daysAhead, string time,
                         string venue, string address, string city, double lat, double lng, string gate,
                         int rows, int cols, double regularPrice, double vipPrice, string description)
        {
            Event e = new Event();
            e.Title = title;
            e.Category = category;
            e.Description = description;
            e.Date = DateHelper.DaysFromToday(daysAhead);
            e.Time = time;
            e.Venue = venue;
            e.Address = address;
            e.City = city;
            e.Latitude = lat;
            e.Longitude = lng;
            e.EntryGate = gate;
            e.Rows = rows;
            e.Columns = cols;
            e.RegularPrice = regularPrice;
            e.VipPrice = vipPrice;

            string message;
            service.AddEvent(e, out message);
        }
    }
}
