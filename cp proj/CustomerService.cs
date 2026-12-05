using System;
using cp_proj.Data;
using cp_proj.Models;

namespace cp_proj.Services
{
    // Customer records + the validation of name / phone / email.
    public class CustomerService
    {
        private Customer[] customers = new Customer[5000];
        private int count = 0;
        private FileStorage storage;

        public CustomerService(FileStorage storage)
        {
            this.storage = storage;
        }

        // ---------- loading / saving ----------

        public void LoadFromFile()
        {
            Customer[] loaded = storage.LoadArray<Customer>(FileStorage.CustomersFile);
            customers = new Customer[5000];
            count = 0;
            for (int i = 0; i < loaded.Length && count < customers.Length; i++)
            {
                customers[count] = loaded[i];
                count++;
            }
        }

        private void SaveToFile()
        {
            storage.SaveArray(FileStorage.CustomersFile, customers, count);
        }

        // ---------- validation (same rules as the frontend booking form) ----------

        public bool IsValidName(string name)
        {
            if (string.IsNullOrWhiteSpace(name))
                return false;

            string n = name.Trim();
            if (n.Length < 3)
                return false;
            if (!char.IsLetter(n[0]))
                return false;

            for (int i = 0; i < n.Length; i++)
            {
                char ch = n[i];
                bool allowed = char.IsLetter(ch) || ch == ' ' || ch == '.' || ch == '\'' || ch == '-';
                if (!allowed)
                    return false;
            }
            return true;
        }

        // Accepts 0300..., 92300..., +92 300... and turns them into "+92 3XX XXXXXXX".
        public bool NormalizePhone(string phone, out string normalized)
        {
            normalized = "";
            if (string.IsNullOrWhiteSpace(phone))
                return false;

            // keep only the digits
            string digits = "";
            for (int i = 0; i < phone.Length; i++)
                if (phone[i] >= '0' && phone[i] <= '9')
                    digits += phone[i];

            if (digits.StartsWith("92"))
                digits = digits.Substring(2);
            else if (digits.StartsWith("0"))
                digits = digits.Substring(1);

            // a Pakistani mobile number is 10 digits starting with 3
            if (digits.Length != 10 || digits[0] != '3')
                return false;

            normalized = "+92 " + digits.Substring(0, 3) + " " + digits.Substring(3);
            return true;
        }

        // Email is optional. If given it needs name@domain.xx
        public bool IsValidEmail(string email)
        {
            if (string.IsNullOrWhiteSpace(email))
                return true;

            string e = email.Trim();
            if (e.Contains(" "))
                return false;

            int at = e.IndexOf('@');
            if (at <= 0 || at != e.LastIndexOf('@'))
                return false;

            string domain = e.Substring(at + 1);
            int dot = domain.LastIndexOf('.');
            return dot > 0 && dot < domain.Length - 2;
        }

        // Checks all three fields and gives one error text per field
        // (the frontend highlights each field separately).
        public bool ValidateCustomer(string name, string phone, string email,
                                     out string nameError, out string phoneError, out string emailError)
        {
            nameError = "";
            phoneError = "";
            emailError = "";

            if (!IsValidName(name))
                nameError = "Enter a valid full name (min 3 characters).";

            string normalized;
            if (!NormalizePhone(phone, out normalized))
                phoneError = "Use +92 3XX XXXXXXX.";

            if (!IsValidEmail(email))
                emailError = "Invalid email.";

            return nameError == "" && phoneError == "" && emailError == "";
        }

        // ---------- reading ----------

        public Customer[] GetAllCustomers()
        {
            Customer[] result = new Customer[count];
            for (int i = 0; i < count; i++)
                result[i] = customers[i];
            return result;
        }

        public bool GetCustomerById(string id, out Customer found)
        {
            for (int i = 0; i < count; i++)
            {
                if (customers[i].CustomerId == id)
                {
                    found = customers[i];
                    return true;
                }
            }
            found = new Customer();
            return false;
        }

        // Works with any phone format, because it normalizes first
        public bool FindByPhone(string phone, out Customer found)
        {
            string normalized;
            if (NormalizePhone(phone, out normalized))
            {
                for (int i = 0; i < count; i++)
                {
                    if (customers[i].Phone == normalized)
                    {
                        found = customers[i];
                        return true;
                    }
                }
            }
            found = new Customer();
            return false;
        }

        // ---------- create / update ----------

        // Used by the booking flow: a returning customer (same phone) is updated,
        // a new phone number creates a new customer with a new reference ID.
        public bool SaveCustomer(string name, string phone, string email, out Customer customer, out string message)
        {
            customer = new Customer();

            string nameError, phoneError, emailError;
            if (!ValidateCustomer(name, phone, email, out nameError, out phoneError, out emailError))
            {
                message = "Please correct the highlighted fields.";
                return false;
            }

            string normalized;
            NormalizePhone(phone, out normalized);

            for (int i = 0; i < count; i++)
            {
                if (customers[i].Phone == normalized)
                {
                    // returning customer: refresh their details
                    customers[i].Name = name.Trim();
                    customers[i].Email = (email == null) ? "" : email.Trim();
                    customer = customers[i];
                    SaveToFile();
                    message = "Customer updated.";
                    return true;
                }
            }

            if (count >= customers.Length)
            {
                message = "Customer storage is full.";
                return false;
            }

            Customer c = new Customer();
            c.CustomerId = "C" + (count + 1).ToString("000");
            c.Name = name.Trim();
            c.Phone = normalized;
            c.Email = (email == null) ? "" : email.Trim();

            customers[count] = c;
            count++;
            SaveToFile();

            customer = c;
            message = "Customer created.";
            return true;
        }

        // Edit an existing customer by ID (the "lookup and update" feature)
        public bool UpdateCustomer(string id, string name, string phone, string email, out string message)
        {
            string nameError, phoneError, emailError;
            if (!ValidateCustomer(name, phone, email, out nameError, out phoneError, out emailError))
            {
                message = "Please correct the highlighted fields.";
                return false;
            }

            string normalized;
            NormalizePhone(phone, out normalized);

            int index = -1;
            for (int i = 0; i < count; i++)
                if (customers[i].CustomerId == id)
                    index = i;

            if (index == -1)
            {
                message = "Customer not found.";
                return false;
            }

            // the new phone must not belong to somebody else
            for (int i = 0; i < count; i++)
            {
                if (i != index && customers[i].Phone == normalized)
                {
                    message = "That phone number belongs to another customer.";
                    return false;
                }
            }

            customers[index].Name = name.Trim();
            customers[index].Phone = normalized;
            customers[index].Email = (email == null) ? "" : email.Trim();
            SaveToFile();

            message = "Customer updated.";
            return true;
        }
    }
}
