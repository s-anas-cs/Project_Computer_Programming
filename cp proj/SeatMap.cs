using System;
using cp_proj.Models;

namespace cp_proj.Services
{
    // The seating grid of ONE event. This is your 2D array (rows x columns).
    // It builds the same seat IDs / tiers / prices as the frontend, so they always match.
    public class SeatMap
    {
        private Seat[,] seats;
        private int rows;
        private int columns;

        public SeatMap(string layoutType, int rows, int columns, double regularPrice, double vipPrice, string[] disabledSeatIds)
        {
            this.rows = rows;
            this.columns = columns;
            seats = new Seat[rows, columns];

            int vipCounter = 0;
            int generalCounter = 0;

            // stadiums with fewer than 5 rows only have 1 VIP row, every other layout has 2
            int stadiumVipRows = 2;
            if (layoutType == "stadium" && rows < 5)
                stadiumVipRows = 1;

            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < columns; c++)
                {
                    Seat s = new Seat();
                    bool isVip;

                    if (layoutType == "concert")
                    {
                        // standing ramps: first 2 rows are the VIP front pit
                        isVip = r < 2;
                        s.Tier = "RAMP";
                        s.RowLabel = "Ramp " + RowLetter(r);
                        if (isVip)
                        {
                            vipCounter++;
                            s.SeatId = "RAMPS-VIP-" + Pad(vipCounter);
                        }
                        else
                        {
                            generalCounter++;
                            s.SeatId = "RAMPS-GEN-" + Pad(generalCounter);
                        }
                    }
                    else if (layoutType == "festival")
                    {
                        // huts: first lane is VIP
                        isVip = r == 0;
                        s.Tier = "HUT";
                        s.RowLabel = "Lane " + RowLetter(r);
                        if (isVip)
                        {
                            vipCounter++;
                            s.SeatId = "HUT-VIP-" + Pad(vipCounter);
                        }
                        else
                        {
                            generalCounter++;
                            s.SeatId = "HUT-" + Pad(generalCounter);
                        }
                    }
                    else
                    {
                        // stadium and auditorium: normal rows and seats
                        isVip = r < stadiumVipRows;
                        if (isVip)
                            s.Tier = "VIP";
                        else
                            s.Tier = "REGULAR";
                        s.RowLabel = RowLetter(r);
                        s.SeatId = "R" + Pad(r + 1) + "-C" + Pad(c + 1);
                    }

                    s.SeatNumber = c + 1;
                    s.RowIndex = r;
                    s.ColIndex = c;
                    s.Status = "AVAILABLE";
                    if (isVip)
                        s.Price = vipPrice;
                    else
                        s.Price = regularPrice;

                    seats[r, c] = s;
                }
            }

            // mark the seats that were saved as disabled
            if (disabledSeatIds != null)
            {
                for (int i = 0; i < disabledSeatIds.Length; i++)
                    DisableSeat(disabledSeatIds[i]);
            }
        }

        // ---------- helpers ----------

        // 0 -> "A", 1 -> "B" ... 26 -> "BA"
        private static string RowLetter(int i)
        {
            if (i < 26)
                return ((char)(65 + i)).ToString();
            return ((char)(64 + i / 26)).ToString() + ((char)(65 + i % 26)).ToString();
        }

        // 5 -> "05"
        private static string Pad(int n)
        {
            return n.ToString("00");
        }

        // Finds the grid position of a seat ID like "R01-C05"
        private bool Locate(string seatId, out int row, out int col)
        {
            row = -1;
            col = -1;
            if (string.IsNullOrEmpty(seatId))
                return false;

            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < columns; c++)
                {
                    if (seats[r, c].SeatId == seatId)
                    {
                        row = r;
                        col = c;
                        return true;
                    }
                }
            }
            return false;
        }

        // VIP seats are the ones with tier VIP, or "VIP" in their ID (ramps and huts)
        public static bool IsVipSeat(Seat s)
        {
            return s.Tier == "VIP" || s.SeatId.Contains("VIP");
        }

        // ---------- reading ----------

        public int GetRows()
        {
            return rows;
        }

        public int GetColumns()
        {
            return columns;
        }

        public Seat GetSeat(int row, int col)
        {
            return seats[row, col];
        }

        public bool FindSeat(string seatId, out Seat seat)
        {
            int r, c;
            if (Locate(seatId, out r, out c))
            {
                seat = seats[r, c];
                return true;
            }
            seat = new Seat();
            return false;
        }

        public bool IsAvailable(string seatId)
        {
            Seat s;
            if (!FindSeat(seatId, out s))
                return false;
            return s.Status == "AVAILABLE";
        }

        // All seats as one flat list, row by row (the frontend draws from this)
        public Seat[] GetAllSeats()
        {
            Seat[] all = new Seat[rows * columns];
            int index = 0;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < columns; c++)
                {
                    all[index] = seats[r, c];
                    index++;
                }
            }
            return all;
        }

        // ---------- changing seats ----------

        // Your double-booking protection: only an AVAILABLE seat can be booked
        public bool BookSeat(string seatId)
        {
            int r, c;
            if (!Locate(seatId, out r, out c))
                return false;
            if (seats[r, c].Status != "AVAILABLE")
                return false;
            seats[r, c].Status = "BOOKED";
            return true;
        }

        // Used by cancellations: only a BOOKED seat can be released
        public bool ReleaseSeat(string seatId)
        {
            int r, c;
            if (!Locate(seatId, out r, out c))
                return false;
            if (seats[r, c].Status != "BOOKED")
                return false;
            seats[r, c].Status = "AVAILABLE";
            return true;
        }

        public bool DisableSeat(string seatId)
        {
            int r, c;
            if (!Locate(seatId, out r, out c))
                return false;
            if (seats[r, c].Status != "AVAILABLE")
                return false;
            seats[r, c].Status = "DISABLED";
            return true;
        }

        // When the admin changes ticket prices: update every seat that is not booked yet.
        // Booked seats keep the price the customer already paid.
        public void UpdatePrices(double regularPrice, double vipPrice)
        {
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < columns; c++)
                {
                    if (seats[r, c].Status == "BOOKED")
                        continue;
                    if (IsVipSeat(seats[r, c]))
                        seats[r, c].Price = vipPrice;
                    else
                        seats[r, c].Price = regularPrice;
                }
            }
        }

        // For new events: picks about 2% of seats to be disabled (broken / reserved).
        // Concert ramps and festival huts have none.
        public string[] PickRandomDisabled(string layoutType)
        {
            if (layoutType == "concert" || layoutType == "festival")
                return new string[0];

            Random rnd = new Random();
            string[] temp = new string[rows * columns];
            int n = 0;
            for (int r = 0; r < rows; r++)
            {
                for (int c = 0; c < columns; c++)
                {
                    if (rnd.NextDouble() < 0.02)
                    {
                        temp[n] = seats[r, c].SeatId;
                        n++;
                    }
                }
            }
            string[] result = new string[n];
            Array.Copy(temp, result, n);
            return result;
        }

        // ---------- counting ----------

        // seats that can ever be booked (disabled seats are not counted)
        public int CountUsable()
        {
            int total = 0;
            for (int r = 0; r < rows; r++)
                for (int c = 0; c < columns; c++)
                    if (seats[r, c].Status != "DISABLED")
                        total++;
            return total;
        }

        public int CountBooked()
        {
            int total = 0;
            for (int r = 0; r < rows; r++)
                for (int c = 0; c < columns; c++)
                    if (seats[r, c].Status == "BOOKED")
                        total++;
            return total;
        }

        public int CountAvailable()
        {
            int total = 0;
            for (int r = 0; r < rows; r++)
                for (int c = 0; c < columns; c++)
                    if (seats[r, c].Status == "AVAILABLE")
                        total++;
            return total;
        }
    }
}
