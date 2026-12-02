namespace cp_proj.Services
{
    public class AuthServices
    {
        private string savedUser = "test";
        private string savedPass = "1234";
        private bool loggedIn = false;

        public bool AdminLogin(string username, string password)
        {
            if (username == savedUser && password == savedPass)
            {
                loggedIn = true;
                return true;
            }
            return false;
        }

        public void AdminLogout()
        {
            loggedIn = false;
        }

        public bool IsLoggedIn()
        {
            return loggedIn;
        }
    }
}