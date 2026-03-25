# Google Drive backup – one-time setup (OAuth)

The app backs up your database (a single file) to **your** Google Drive when you launch the app and every 12 hours while it runs. We use **OAuth 2.0** (you sign in once with your Google account). This works with personal Gmail accounts; Service Accounts no longer work for uploading to personal Drive.

---

## How data works (development and production)

- **Where data lives:** All app data is stored in **one file** on the same machine: **`data/bakery.db`** inside the app folder (e.g. `backend/data/bakery.db` or, when installed, wherever the app is installed). That file is the only place the app reads and writes. No MySQL or other server is needed.
- **What backup does:** The backup job **copies that file**, compresses it (`.db.gz`), and **uploads it to Google Drive**. So Drive gets a copy of your data file.
- **On a customer’s laptop:** When you install the app on someone else’s laptop, they use the app as usual. Data is saved in **`data/bakery.db`** on that laptop. If you complete the one-time Google Drive setup on that laptop, that **same file** is backed up to Drive on app start and every 12 hours.

### Migrating old data from MySQL (one-time)

If you had data in MySQL before switching to SQLite, you can copy it into `bakery.db` once:

1. Make sure **MySQL is still running** and your **`.env`** has the MySQL settings (e.g. `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`). If you removed them, add them back temporarily.
2. From the **backend** folder run:  
   **`node scripts/migrate-mysql-to-sqlite.js`**
3. The script will create/use `data/bakery.db`, copy all tables from MySQL into it, and print how many rows were migrated. After that you can stop MySQL and use the app with SQLite only.

---

## Production: installing on a customer’s laptop

For each laptop where the app is installed:

1. **No MySQL needed.** The app uses a single database file: **`data/bakery.db`** inside the app folder. The app creates this file automatically on first run.

2. **Google Drive backup (optional):**
   - **Option A – Backups go to the customer’s Drive:** On that laptop, do the one-time OAuth setup (sections 1–6 below); sign in with the **customer’s** Google account and set `GOOGLE_DRIVE_REFRESH_TOKEN` and `GOOGLE_DRIVE_FOLDER_ID` in that install’s `.env`. Backups will go to the customer’s Drive.
   - **Option B – Backups go to your Drive:** Use **your** OAuth Client ID, Client secret, and refresh token in every install’s `.env`. Create a **separate folder** in your Drive for each customer and set `GOOGLE_DRIVE_FOLDER_ID` to that folder’s ID for that laptop.

3. **Restore (simple):** If a customer gets a new laptop or loses data, they (or you) **download the latest backup from Drive, decompress it, and replace the file `data/bakery.db`** in the app folder with that file. Then restart the app. No commands needed—see **Restore: replace one file** below.

---

## 1. Create a Google Cloud project and enable Drive API

1. Go to [Google Cloud Console](https://console.cloud.google.com/).
2. Create a new project (e.g. “Bakery backup”) or select an existing one.
3. Go to **APIs & Services** → **Library**.
4. Search for **Google Drive API**, open it, and click **Enable**.

## 2. Create OAuth 2.0 credentials (Desktop app)

1. Go to **APIs & Services** → **Credentials**.
2. Click **Create credentials** → **OAuth client ID**.
3. If asked, configure the **OAuth consent screen**: choose **External** (or Internal if you use Workspace), add your email as developer, add scope `https://www.googleapis.com/auth/drive`, and add yourself as a test user (your Gmail address).
4. Back under **Credentials**, create **OAuth client ID** again. Application type: **Desktop app**. Name it (e.g. “Bakery backup”). Click **Create**.
5. Copy the **Client ID** and **Client secret** (you can download the JSON if you prefer).

## 3. Add Client ID and Client secret to .env

In your **backend** `.env` file add:

```env
GOOGLE_DRIVE_CLIENT_ID=your-client-id.apps.googleusercontent.com
GOOGLE_DRIVE_CLIENT_SECRET=your-client-secret
```

## 4. Get your refresh token (one-time)

1. From the **backend** folder run:
   ```bash
   node scripts/get-drive-refresh-token.js
   ```
2. A long URL will be printed. **Open that URL in your browser**.
3. Sign in with the **Google account** whose Drive you want to use for backups.
4. If you see “Google hasn’t verified this app”, click **Advanced** → **Go to … (unsafe)** (your app is safe; it’s just not verified by Google).
5. Click **Allow**. You will be redirected to a local page that shows your **refresh token**.
6. Copy the line that looks like `GOOGLE_DRIVE_REFRESH_TOKEN=1//...` and add it to your **backend** `.env` file.

## 5. Create a folder and get its ID

1. Open [Google Drive](https://drive.google.com/) in your browser (same Google account).
2. Create a new folder (e.g. “Bakery DB Backups”) in **My Drive**.
3. Open that folder. The URL will look like: `https://drive.google.com/drive/folders/1ABC...xyz`
4. The part after `folders/` is the **Folder ID**. Copy it.
5. Add to `.env`:
   ```env
   GOOGLE_DRIVE_FOLDER_ID=1ABC...xyz
   ```

## 6. Restart the backend

Restart the app. On startup you should see “Backup uploaded to Google Drive: bakery-backup-…”. Backups run once at launch and then every 12 hours while the app is running.

## Retention

Only the **last 7** backup files are kept in the Drive folder. Older ones are deleted automatically.

## Restore: replace one file (no commands)

Use this when a customer gets a new laptop or needs to bring back data from a backup. **No commands—just download, decompress, and replace one file.**

### Where is the database file?

Inside the app folder there is a **`data`** folder. The database file is:

- **`data/bakery.db`**

(e.g. `C:\...\Bakery App\backend\data\bakery.db` or wherever your app is installed.)

### Steps for the customer (or you)

1. **Close the app** (so the file is not in use).

2. **Open Google Drive** and go to the **Bakery DB Backups** folder. Download the **latest** backup file (newest = latest data). The file name looks like `bakery-backup-2026-02-16T10-30-00.000Z.db.gz`.

3. **Decompress the file** to get a single file (e.g. `bakery-backup-2026-02-16T10-30-00.000Z.db`):
   - **Windows:** Right‑click the `.db.gz` file → **Open with** → 7-Zip (or similar) → **Extract here**. Rename the extracted file to **`bakery.db`** if it has a long name.
   - **Mac:** Double‑click the `.db.gz` file, or use a decompress tool. Rename the result to **`bakery.db`**.

4. **Replace the old database file:**
   - Go to the app folder on the laptop → open the **`data`** folder.
   - **Replace** the existing **`bakery.db`** with the file you just downloaded and decompressed (the one you renamed to `bakery.db`). You can delete or move the old `bakery.db` first, then copy the new one in.

5. **Start the app again.** The app will now show the restored data.

That’s it. No commands, no MySQL—just one file replaced.
