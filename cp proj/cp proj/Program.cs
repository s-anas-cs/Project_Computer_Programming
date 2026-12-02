using cp_proj.Services;

class Program
{
    static void Main(string[] args)
    {
        AuthServices auth = new AuthServices();

        for (int attempt = 1; attempt <= 3; attempt++)
        {
            Console.Write("Username: ");
            string user = Console.ReadLine();
            Console.Write("Password: ");
            string pass = Console.ReadLine();

            if (auth.AdminLogin(user, pass))
            {
                Console.WriteLine("Login successful");
                break;
            }
            Console.WriteLine("Wrong details. Attempt " + attempt + " of 3");
        }

        Console.WriteLine("Logged in? " + auth.IsLoggedIn());
    }
}