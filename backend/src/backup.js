const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const os = require('os');
const { getDbPath } = require('./db');

const KEEP_BACKUPS = 7;
const CLIENT_ID = process.env.GOOGLE_DRIVE_CLIENT_ID || '';
const CLIENT_SECRET = process.env.GOOGLE_DRIVE_CLIENT_SECRET || '';
const REFRESH_TOKEN = process.env.GOOGLE_DRIVE_REFRESH_TOKEN || '';
const FOLDER_ID = process.env.GOOGLE_DRIVE_FOLDER_ID || '';

function isBackupConfigured() {
  return !!(CLIENT_ID && CLIENT_SECRET && REFRESH_TOKEN && FOLDER_ID);
}

function getOAuth2Client() {
  const { google } = require('googleapis');
  const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, 'http://localhost:3333/oauth2callback');
  oauth2Client.setCredentials({ refresh_token: REFRESH_TOKEN });
  return oauth2Client;
}

function createBackupFile() {
  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    throw new Error('Database file not found at ' + dbPath);
  }
  const outPath = path.join(os.tmpdir(), `bakery-backup-${Date.now()}.db`);
  fs.copyFileSync(dbPath, outPath);
  return outPath;
}

function gzipFile(inputPath) {
  const gzPath = inputPath + '.gz';
  return new Promise((resolve, reject) => {
    const src = fs.createReadStream(inputPath);
    const dest = fs.createWriteStream(gzPath);
    const gzip = zlib.createGzip();
    src.pipe(gzip).pipe(dest);
    dest.on('finish', () => resolve(gzPath));
    dest.on('error', reject);
    src.on('error', reject);
  });
}

async function uploadToDrive(localPath, filename) {
  const { google } = require('googleapis');
  const auth = getOAuth2Client();
  const drive = google.drive({ version: 'v3', auth });
  const res = await drive.files.create({
    requestBody: {
      name: filename,
      parents: [FOLDER_ID]
    },
    media: {
      body: fs.createReadStream(localPath),
      mimeType: 'application/gzip'
    }
  });
  return res.data.id;
}

async function listAndPruneBackups() {
  const { google } = require('googleapis');
  const auth = getOAuth2Client();
  const drive = google.drive({ version: 'v3', auth });
  const { data } = await drive.files.list({
    q: `'${FOLDER_ID}' in parents and name contains 'bakery-backup'`,
    orderBy: 'createdTime desc',
    fields: 'files(id, name, createdTime)'
  });
  const files = data.files || [];
  if (files.length <= KEEP_BACKUPS) return;
  const toDelete = files.slice(KEEP_BACKUPS);
  for (const f of toDelete) {
    await drive.files.delete({ fileId: f.id });
  }
}

async function runBackup() {
  if (!isBackupConfigured()) {
    console.log('Backup skipped: set GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET, GOOGLE_DRIVE_REFRESH_TOKEN and GOOGLE_DRIVE_FOLDER_ID in .env (see BACKUP.md).');
    return;
  }
  let dbPath;
  let gzPath;
  try {
    dbPath = createBackupFile();
    gzPath = await gzipFile(dbPath);
    const filename = `bakery-backup-${new Date().toISOString().replace(/[:.]/g, '-')}.db.gz`;
    await uploadToDrive(gzPath, filename);
    await listAndPruneBackups();
    console.log('Backup uploaded to Google Drive:', filename);
  } catch (err) {
    console.error('Backup error:', err.message);
  } finally {
    if (dbPath && fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    if (gzPath && fs.existsSync(gzPath)) fs.unlinkSync(gzPath);
  }
}

module.exports = {
  isBackupConfigured,
  runBackup
};
