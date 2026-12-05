using System;
using System.Globalization;
using System.IO;
using cp_proj.Data;
using cp_proj.Models;

namespace cp_proj.Services
{
    // Theme (light / dark) and local backup / restore of the data files.
    public class SettingsService
    {
        private FileStorage storage;
        private AppSettings settings;

        // the files that make up the "database"
        private string[] dataFiles =
        {
            FileStorage.EventsFile,
            FileStorage.CustomersFile,
            FileStorage.BookingsFile,
            FileStorage.CancellationsFile,
            FileStorage.SettingsFile
        };

        public SettingsService(FileStorage storage)
        {
            this.storage = storage;
            LoadSettings();
        }

        private void LoadSettings()
        {
            AppSettings defaults = new AppSettings();
            defaults.Theme = "dark";
            defaults.LastBackup = "";

            settings = storage.LoadObject<AppSettings>(FileStorage.SettingsFile, defaults);
            if (string.IsNullOrEmpty(settings.Theme))
                settings.Theme = "dark";
        }

        public AppSettings GetSettings()
        {
            return settings;
        }

        public bool SetTheme(string theme, out string message)
        {
            if (theme != "dark" && theme != "light")
            {
                message = "Theme must be dark or light.";
                return false;
            }

            settings.Theme = theme;
            storage.SaveObject(FileStorage.SettingsFile, settings);
            message = "Theme saved.";
            return true;
        }

        // Copies all data files into DataFiles/backups/backup_yyyyMMdd_HHmmss
        public bool BackupData(out string backupName, out string message)
        {
            backupName = "backup_" + DateTime.Now.ToString("yyyyMMdd_HHmmss", CultureInfo.InvariantCulture);
            try
            {
                string target = Path.Combine(storage.BackupFolder, backupName);
                Directory.CreateDirectory(target);

                for (int i = 0; i < dataFiles.Length; i++)
                {
                    string source = storage.GetPath(dataFiles[i]);
                    if (File.Exists(source))
                        File.Copy(source, Path.Combine(target, dataFiles[i]), true);
                }

                settings.LastBackup = backupName;
                storage.SaveObject(FileStorage.SettingsFile, settings);

                message = "Backup created: " + backupName;
                return true;
            }
            catch (Exception ex)
            {
                message = "Backup failed: " + ex.Message;
                return false;
            }
        }

        // Names of all backups, so the admin can choose one to restore
        public string[] GetBackupNames()
        {
            try
            {
                if (!Directory.Exists(storage.BackupFolder))
                    return new string[0];

                string[] folders = Directory.GetDirectories(storage.BackupFolder);
                string[] names = new string[folders.Length];
                for (int i = 0; i < folders.Length; i++)
                    names[i] = Path.GetFileName(folders[i]);
                return names;
            }
            catch (Exception)
            {
                return new string[0];
            }
        }

        // Copies a backup back over the data files.
        // AFTER this, reload everything in this order:
        //   eventService.LoadFromFile(); customerService.LoadFromFile(); bookingService.LoadFromFiles();
        public bool RestoreData(string backupName, out string message)
        {
            // safety: the name must be a plain folder name, not a path like "..\..\Windows"
            if (string.IsNullOrWhiteSpace(backupName) || backupName.Contains("..")
                || backupName.Contains("/") || backupName.Contains("\\"))
            {
                message = "Invalid backup name.";
                return false;
            }

            try
            {
                string source = Path.Combine(storage.BackupFolder, backupName);
                if (!Directory.Exists(source))
                {
                    message = "Backup not found.";
                    return false;
                }

                for (int i = 0; i < dataFiles.Length; i++)
                {
                    string from = Path.Combine(source, dataFiles[i]);
                    if (File.Exists(from))
                        File.Copy(from, storage.GetPath(dataFiles[i]), true);
                }

                LoadSettings();
                message = "Backup restored. Reload the data now.";
                return true;
            }
            catch (Exception ex)
            {
                message = "Restore failed: " + ex.Message;
                return false;
            }
        }
    }
}
