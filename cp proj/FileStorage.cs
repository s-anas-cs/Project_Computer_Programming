using System;
using System.IO;
using System.Text.Json;

namespace cp_proj.Data
{
    // The ONLY class that touches files. Services never read or write files directly,
    // they ask FileStorage. All files live in the "DataFiles" folder next to the .exe.
    public class FileStorage
    {
        // file names from your proposal (section 9)
        public const string EventsFile = "events.json";
        public const string CustomersFile = "customers.json";
        public const string BookingsFile = "bookings.json";
        public const string CancellationsFile = "cancellations.json";
        public const string SettingsFile = "settings.json";
        public const string AdminFile = "admin.txt";

        private string folder;
        private JsonSerializerOptions options;

        // If something goes wrong, the reason is stored here (useful for debugging)
        public string LastError = "";

        public FileStorage()
        {
            folder = Path.Combine(AppContext.BaseDirectory, "DataFiles");
            options = new JsonSerializerOptions();
            options.IncludeFields = true;   // IMPORTANT: our structs use fields, not properties
            options.WriteIndented = true;   // makes the JSON files readable
        }

        public string FolderPath
        {
            get { return folder; }
        }

        public string BackupFolder
        {
            get { return Path.Combine(folder, "backups"); }
        }

        public string GetPath(string fileName)
        {
            return Path.Combine(folder, fileName);
        }

        // Reads a JSON file that contains a list of items (events, bookings...).
        // Missing file, empty file or broken file all return an empty array instead of crashing.
        public T[] LoadArray<T>(string fileName)
        {
            string path = GetPath(fileName);
            try
            {
                if (!File.Exists(path))
                    return new T[0];

                string text = File.ReadAllText(path);
                if (string.IsNullOrWhiteSpace(text))
                    return new T[0];           // your files start out empty

                T[] data = JsonSerializer.Deserialize<T[]>(text, options);
                if (data == null)
                    return new T[0];
                return data;
            }
            catch (Exception ex)
            {
                LastError = "Could not read " + fileName + ": " + ex.Message;
                KeepCorruptCopy(path);
                return new T[0];
            }
        }

        // Saves the first 'count' items of an array. Our arrays have spare empty slots,
        // so we copy only the filled part before writing.
        public bool SaveArray<T>(string fileName, T[] data, int count)
        {
            try
            {
                T[] exact = new T[count];
                Array.Copy(data, exact, count);
                string json = JsonSerializer.Serialize(exact, options);
                return WriteText(fileName, json);
            }
            catch (Exception ex)
            {
                LastError = "Could not save " + fileName + ": " + ex.Message;
                return false;
            }
        }

        // For files that hold ONE object (settings.json)
        public T LoadObject<T>(string fileName, T defaultValue)
        {
            string path = GetPath(fileName);
            try
            {
                if (!File.Exists(path))
                    return defaultValue;
                string text = File.ReadAllText(path);
                if (string.IsNullOrWhiteSpace(text))
                    return defaultValue;
                return JsonSerializer.Deserialize<T>(text, options);
            }
            catch (Exception ex)
            {
                LastError = "Could not read " + fileName + ": " + ex.Message;
                KeepCorruptCopy(path);
                return defaultValue;
            }
        }

        public bool SaveObject<T>(string fileName, T value)
        {
            try
            {
                string json = JsonSerializer.Serialize(value, options);
                return WriteText(fileName, json);
            }
            catch (Exception ex)
            {
                LastError = "Could not save " + fileName + ": " + ex.Message;
                return false;
            }
        }

        // ---------- plain text files (admin.txt, reports) ----------

        public string[] ReadLines(string fileName)
        {
            try
            {
                string path = GetPath(fileName);
                if (!File.Exists(path))
                    return new string[0];
                return File.ReadAllLines(path);
            }
            catch (Exception ex)
            {
                LastError = "Could not read " + fileName + ": " + ex.Message;
                return new string[0];
            }
        }

        public bool WriteLines(string fileName, string[] lines)
        {
            return WriteText(fileName, string.Join(Environment.NewLine, lines));
        }

        public bool WriteText(string fileName, string text)
        {
            try
            {
                Directory.CreateDirectory(folder);
                string path = GetPath(fileName);
                // write to a temporary file first, then swap it in,
                // so a crash in the middle never leaves a half-written data file
                string temp = path + ".tmp";
                File.WriteAllText(temp, text);
                File.Move(temp, path, true);
                return true;
            }
            catch (Exception ex)
            {
                LastError = "Could not write " + fileName + ": " + ex.Message;
                return false;
            }
        }

        // If a data file is damaged we keep a copy (.bad) so the next save does not destroy it
        private void KeepCorruptCopy(string path)
        {
            try
            {
                if (File.Exists(path))
                    File.Copy(path, path + ".bad", true);
            }
            catch (Exception)
            {
                // nothing more we can do
            }
        }
    }
}
