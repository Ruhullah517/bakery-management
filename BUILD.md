# Building the installer (exe) for another laptop

Build on **Windows** so the packaged app includes a Windows Node and works on other Windows PCs.

## Prerequisites

- **Node.js** installed (e.g. from [nodejs.org](https://nodejs.org/)) – the same Node is bundled so the backend can run.
- **Backend dependencies** installed: from the project root run  
  `cd backend && npm install && cd ..`

## Steps

1. **Install root dependencies** (if not already):
   ```bash
   npm install
   ```

2. **Build the Windows installer**:
   ```bash
   npm run build
   ```
   (Code signing is disabled so the exe is unsigned; that’s fine for installing on your own or customer PCs. If the build fails with a “symbolic link” or “winCodeSign” error, run:  
   `set CSC_IDENTITY_AUTO_DISCOVERY=false` then `npm run build` again, or use the same in PowerShell before building.)

   This will:
   - Copy your current Node executable into `resources/node.exe` (used to run the backend on the target PC).
   - Build the frontend (React) into `frontend/dist`.
   - Run electron-builder to create the installer.

3. **Find the installer**  
   After the build finishes, the installer is in:
   ```text
   dist/Bakery Management Setup 1.0.0.exe
   ```
   (Exact name may include version and architecture.)

## Installing on another laptop

1. Copy **`Bakery Management Setup 1.0.0.exe`** (or the generated name) to the other laptop (USB, network share, etc.).
2. Run the exe and follow the installer (you can choose the install folder).
3. Launch **Bakery Management** from the Start menu or desktop shortcut.
4. On first run the app will create the database in the user’s App Data folder. No MySQL or Node install is needed on that laptop.

## Data and backup

- **Database:** Stored under the current user’s App Data (e.g. `C:\Users\<name>\AppData\Roaming\Bakery Management\bakery.db`). Reinstalling or updating the app keeps this file.
- **Google Drive backup:** To enable backup on that laptop, complete the one-time OAuth setup (see `backend/BACKUP.md`) and add the same env vars. For a packaged app you’d need to place a `.env` in the backend folder inside the install directory, or use another way to inject config (e.g. a settings file in userData). For now, backup can be configured when running in dev; packaged backup support can be added later if needed.

## Troubleshooting

- **“Backend did not start”:** Ensure you built on Windows and that `resources/node.exe` was created (run `npm run copy-node` then `npm run build`). Antivirus may block the bundled Node; add an exception if needed.
- **Blank window:** Wait a few seconds for the backend to start, or check that port 3001 is free on the target PC.
- **Large installer:** The app includes Node and the backend with `node_modules`, so the installer can be 150–250 MB.
