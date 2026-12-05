namespace cp_proj.Models
{
    // A discount code, e.g. PAK2026 = 15% off.
    public struct PromoCode
    {
        public string Code;
        public string Type;             // "pct" (percentage) or "flat" (fixed amount off)
        public double Value;            // 15 means 15% for "pct", 500 means Rs. 500 for "flat"
        public string Label;
        public string[] Categories;     // empty = valid for every category
    }

    // The price lines shown at checkout.
    public struct PriceBreakdown
    {
        public double Subtotal;
        public double Discount;
        public double Tax;
        public double Total;
        public string PromoCodeUsed;    // "" if none
    }
}
