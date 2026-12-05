using System;
using System.Globalization;

namespace cp_proj.Services
{
    // Small helper so every date in the system is written the same way ("2026-12-05T19:30:00").
    // InvariantCulture makes sure the format never changes with the PC's language settings.
    public static class DateHelper
    {
        public static string Now()
        {
            return DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss", CultureInfo.InvariantCulture);
        }

        public static string Today()
        {
            return DateTime.Now.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }

        public static string DaysFromToday(int days)
        {
            return DateTime.Now.AddDays(days).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        }
    }
}
