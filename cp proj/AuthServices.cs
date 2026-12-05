using System;
using cp_proj.Data;

namespace cp_proj.Services
{
    // Admin login. Same methods as before, but now the username/password come from admin.txt.
    // admin.txt format: line 1 = username, line 2 = password.
    public class AuthServices
    {
        private FileStorage storage;
        private string savedUser = "";
        private string savedPass = "";
        private bool loggedIn = false;
        private DateTime loginTime;
        private const int SessionMinutes = 30;   // the frontend also logs the admin out after 30 minutes

        // keeps your old Program.cs working: new AuthServices()
        public AuthServices() : this(new FileStorage())
        {
        }

        public AuthServices(FileStorage storage)
        {
            this.storage = storage;
            LoadCredentials();
        }

        private void LoadCredentials()
        {
            string[] lines = storage.ReadLines(FileStorage.AdminFile);

            if (lines.Length >= 2 && lines[0].Trim() != "" && lines[1].Trim() != "")
            {
                savedUser = lines[0].Trim();
                savedPass = lines[1].Trim();
            }
            else
            {
                // admin.txt is empty or missing -> create a default admin (same as the frontend demo)
                savedUser = "admin";
                savedPass = "admin2026";
                storage.WriteLines(FileStorage.AdminFile, new string[] { savedUser, savedPass });
            }
        }

        // Version with a message, used by the frontend later
        public bool AdminLogin(string username, string password, out string message)
        {
            if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
            {
                message = "Please enter both username and password.";
                return false;
            }

            // One message for both mistakes, so nobody can guess which usernames exist
            if (username.Trim() != savedUser || password.Trim() != savedPass)
            {
                message = "Invalid administrator credentials.";
                return false;
            }

            loggedIn = true;
            loginTime = DateTime.Now;
            message = "Login successful";
            return true;
        }

        // Your original version (still works)
        public bool AdminLogin(string username, string password)
        {
            string message;
            return AdminLogin(username, password, out message);
        }

        public void AdminLogout()
        {
            loggedIn = false;
        }

        // Every admin-only action should check this first.
        public bool IsLoggedIn()
        {
            if (loggedIn && DateTime.Now > loginTime.AddMinutes(SessionMinutes))
                loggedIn = false;   // session expired
            return loggedIn;
        }
    }
}
