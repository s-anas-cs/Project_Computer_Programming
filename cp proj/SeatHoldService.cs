using System;
using cp_proj.Models;

namespace cp_proj.Services
{
    // "Seat holds": when a customer clicks seats, they are reserved for 9 minutes so nobody else
    // can take them while the customer fills in the booking form.
    // Holds are only kept in memory (not saved to a file).
    public class SeatHoldService
    {
        public const int HoldMinutes = 9;
        public const int MaxSeats = 8;      // max seats one customer can hold

        private SeatHold[] holds = new SeatHold[2000];
        private int count = 0;

        // Removes holds whose 9 minutes are over (we keep only the valid ones)
        private void PurgeExpired()
        {
            int kept = 0;
            for (int i = 0; i < count; i++)
            {
                if (holds[i].ExpiresAt > DateTime.Now)
                {
                    holds[kept] = holds[i];
                    kept++;
                }
            }
            count = kept;
        }

        // Is this seat held by this session?
        public bool IsHeldBy(string eventId, string seatId, string sessionId)
        {
            PurgeExpired();
            for (int i = 0; i < count; i++)
                if (holds[i].EventID == eventId && holds[i].SeatId == seatId && holds[i].SessionId == sessionId)
                    return true;
            return false;
        }

        // Is this seat held by somebody else?
        public bool IsHeldByOther(string eventId, string seatId, string sessionId)
        {
            PurgeExpired();
            for (int i = 0; i < count; i++)
                if (holds[i].EventID == eventId && holds[i].SeatId == seatId && holds[i].SessionId != sessionId)
                    return true;
            return false;
        }

        // Seat IDs held by this session (heldByThisSession = true) or by everybody else (false).
        // The frontend shows "mine" as Selected and "others" as unavailable.
        public string[] GetHeldSeatIds(string eventId, string sessionId, bool heldByThisSession)
        {
            PurgeExpired();
            int matches = 0;
            for (int i = 0; i < count; i++)
                if (holds[i].EventID == eventId && (holds[i].SessionId == sessionId) == heldByThisSession)
                    matches++;

            string[] result = new string[matches];
            int index = 0;
            for (int i = 0; i < count; i++)
            {
                if (holds[i].EventID == eventId && (holds[i].SessionId == sessionId) == heldByThisSession)
                {
                    result[index] = holds[i].SeatId;
                    index++;
                }
            }
            return result;
        }

        // Tries to hold the seats. All seats must be free, otherwise nothing is held.
        public bool HoldSeats(string eventId, string sessionId, string[] seatIds, SeatMap map,
                              out DateTime expiresAt, out string message)
        {
            expiresAt = DateTime.Now;
            PurgeExpired();

            if (map == null)
            {
                message = "Event not found.";
                return false;
            }
            if (string.IsNullOrEmpty(sessionId) || seatIds == null || seatIds.Length == 0)
            {
                message = "seatIds and sessionId are required.";
                return false;
            }

            string[] ids = RemoveDuplicates(seatIds);

            // how many seats does this session already hold, and when do they expire?
            int ownCount = 0;
            bool hasOwn = false;
            DateTime ownExpiry = DateTime.Now;
            for (int i = 0; i < count; i++)
            {
                if (holds[i].EventID == eventId && holds[i].SessionId == sessionId)
                {
                    ownCount++;
                    if (!hasOwn)
                    {
                        ownExpiry = holds[i].ExpiresAt;
                        hasOwn = true;
                    }
                }
            }

            // how many of the requested seats are new holds?
            int newOnes = 0;
            for (int i = 0; i < ids.Length; i++)
                if (!IsHeldBy(eventId, ids[i], sessionId))
                    newOnes++;

            if (ownCount + newOnes > MaxSeats)
            {
                message = "You can hold at most " + MaxSeats + " seats.";
                return false;
            }
            if (count + newOnes > holds.Length)
            {
                message = "Too many active holds, try again shortly.";
                return false;
            }

            // check every seat before holding any of them
            string problems = "";
            for (int i = 0; i < ids.Length; i++)
            {
                Seat seat;
                if (!map.FindSeat(ids[i], out seat))
                    problems += ids[i] + " (not found) ";
                else if (seat.Status == "BOOKED")
                    problems += ids[i] + " (booked) ";
                else if (seat.Status != "AVAILABLE")
                    problems += ids[i] + " (unavailable) ";
                else if (IsHeldByOther(eventId, ids[i], sessionId))
                    problems += ids[i] + " (held by someone else) ";
            }
            if (problems != "")
            {
                message = "One or more seats are no longer available: " + problems.Trim();
                return false;
            }

            // all good: new holds share the expiry of the existing ones, or start a fresh 9 minutes
            if (hasOwn)
                expiresAt = ownExpiry;
            else
                expiresAt = DateTime.Now.AddMinutes(HoldMinutes);

            for (int i = 0; i < ids.Length; i++)
            {
                if (!IsHeldBy(eventId, ids[i], sessionId))
                {
                    SeatHold h = new SeatHold();
                    h.EventID = eventId;
                    h.SeatId = ids[i];
                    h.SessionId = sessionId;
                    h.ExpiresAt = expiresAt;
                    holds[count] = h;
                    count++;
                }
            }

            message = "Seats held.";
            return true;
        }

        // Customer un-clicked some seats
        public void ReleaseSeats(string eventId, string sessionId, string[] seatIds)
        {
            RemoveMatching(eventId, sessionId, seatIds);
        }

        // Customer left the checkout page / cancelled
        public void ReleaseAllForSession(string eventId, string sessionId)
        {
            RemoveMatching(eventId, sessionId, null);
        }

        // Called by BookingService once the seats are really booked
        public void RemoveAfterBooking(string eventId, string[] seatIds)
        {
            RemoveMatching(eventId, null, seatIds);
        }

        // Called when an event is deleted
        public void RemoveAllForEvent(string eventId)
        {
            RemoveMatching(eventId, null, null);
        }

        // Removes holds of an event. sessionId = null means "any session", seatIds = null means "any seat".
        private void RemoveMatching(string eventId, string sessionId, string[] seatIds)
        {
            int kept = 0;
            for (int i = 0; i < count; i++)
            {
                bool match = holds[i].EventID == eventId;
                if (match && sessionId != null)
                    match = holds[i].SessionId == sessionId;
                if (match && seatIds != null)
                    match = ArrayContains(seatIds, holds[i].SeatId);

                if (!match)
                {
                    holds[kept] = holds[i];
                    kept++;
                }
            }
            count = kept;
        }

        private static bool ArrayContains(string[] list, string value)
        {
            for (int i = 0; i < list.Length; i++)
                if (list[i] == value)
                    return true;
            return false;
        }

        private static string[] RemoveDuplicates(string[] list)
        {
            string[] temp = new string[list.Length];
            int n = 0;
            for (int i = 0; i < list.Length; i++)
            {
                bool seen = false;
                for (int j = 0; j < n; j++)
                    if (temp[j] == list[i])
                        seen = true;
                if (!seen)
                {
                    temp[n] = list[i];
                    n++;
                }
            }
            string[] result = new string[n];
            Array.Copy(temp, result, n);
            return result;
        }
    }
}
