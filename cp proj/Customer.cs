namespace cp_proj.Models
{
    // One customer. Saved in customers.json.
    public struct Customer
    {
        public string CustomerId;   // "C001"
        public string Name;
        public string Phone;        // stored in the format "+92 3XX XXXXXXX"
        public string Email;        // optional
    }
}
