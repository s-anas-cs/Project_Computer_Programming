using System;
using cp_proj.Models;

namespace cp_proj.Services
{
    // Promo codes, discount and tax. Uses the same codes and 16% tax as the frontend.
    public class PricingService
    {
        public const double TaxRate = 0.16;

        private PromoCode[] promos;

        public PricingService()
        {
            promos = new PromoCode[4];
            promos[0] = MakePromo("PAK2026", "pct", 15, "Pakistan 2026 — 15% off", new string[0]);
            promos[1] = MakePromo("WELCOME500", "flat", 500, "Welcome — Rs. 500 off", new string[0]);
            promos[2] = MakePromo("PSLFAN", "pct", 10, "PSL Fan — 10% off Sports", new string[] { "Sports" });
            promos[3] = MakePromo("QAWWALI20", "pct", 20, "Culture Pass — 20% off", new string[] { "Concert", "Festival", "Theatre" });
        }

        private PromoCode MakePromo(string code, string type, double value, string label, string[] categories)
        {
            PromoCode p = new PromoCode();
            p.Code = code;
            p.Type = type;
            p.Value = value;
            p.Label = label;
            p.Categories = categories;
            return p;
        }

        // Checks a code the customer typed in. 'category' is the category of the event they are booking.
        public bool ValidatePromo(string code, string category, out PromoCode promo, out string message)
        {
            promo = new PromoCode();
            string c = (code == null) ? "" : code.Trim().ToUpper();

            for (int i = 0; i < promos.Length; i++)
            {
                if (promos[i].Code == c)
                {
                    // some codes only work for certain categories
                    if (promos[i].Categories.Length > 0)
                    {
                        bool allowed = false;
                        for (int j = 0; j < promos[i].Categories.Length; j++)
                            if (promos[i].Categories[j] == category)
                                allowed = true;

                        if (!allowed)
                        {
                            message = c + " is not valid for " + category + " events.";
                            return false;
                        }
                    }

                    promo = promos[i];
                    message = promos[i].Label;
                    return true;
                }
            }

            message = "Invalid or expired promo code.";
            return false;
        }

        // subtotal -> discount -> tax -> total
        public PriceBreakdown Calculate(double subtotal, bool hasPromo, PromoCode promo)
        {
            double discount = 0;
            if (hasPromo)
            {
                if (promo.Type == "pct")
                    discount = Math.Round(subtotal * promo.Value / 100, MidpointRounding.AwayFromZero);
                else
                    discount = Math.Min(promo.Value, subtotal);
            }

            double tax = Math.Round((subtotal - discount) * TaxRate, MidpointRounding.AwayFromZero);

            PriceBreakdown result = new PriceBreakdown();
            result.Subtotal = subtotal;
            result.Discount = discount;
            result.Tax = tax;
            result.Total = subtotal - discount + tax;
            result.PromoCodeUsed = hasPromo ? promo.Code : "";
            return result;
        }

        // For the checkout panel: price of the chosen seats BEFORE booking.
        // seatIds come from the frontend, the prices come from our own seat map (never trust the frontend's prices).
        public bool PreviewTotal(SeatMap map, string category, string[] seatIds, string promoCode,
                                 out PriceBreakdown breakdown, out string message)
        {
            breakdown = new PriceBreakdown();

            if (map == null || seatIds == null || seatIds.Length == 0)
            {
                message = "No seats selected.";
                return false;
            }

            double subtotal = 0;
            for (int i = 0; i < seatIds.Length; i++)
            {
                Seat seat;
                if (!map.FindSeat(seatIds[i], out seat))
                {
                    message = "Seat " + seatIds[i] + " does not exist.";
                    return false;
                }
                subtotal += seat.Price;
            }

            PromoCode promo = new PromoCode();
            bool hasPromo = false;
            if (!string.IsNullOrWhiteSpace(promoCode))
            {
                if (!ValidatePromo(promoCode, category, out promo, out message))
                    return false;
                hasPromo = true;
            }

            breakdown = Calculate(subtotal, hasPromo, promo);
            message = "OK";
            return true;
        }
    }
}
