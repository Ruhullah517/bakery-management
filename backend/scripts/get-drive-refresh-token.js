/**
 * One-time script to get a Google Drive refresh token for backup.
 * Run: node scripts/get-drive-refresh-token.js
 * Prerequisites: In .env set GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET.
 * Then add the printed GOOGLE_DRIVE_REFRESH_TOKEN to .env and set GOOGLE_DRIVE_FOLDER_ID.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const http = require('http');
const { google } = require('googleapis');

const CLIENT_ID = process.env.GOOGLE_DRIVE_CLIENT_ID;
const CLIENT_SECRET = process.env.GOOGLE_DRIVE_CLIENT_SECRET;
const REDIRECT_URI = 'http://localhost:3333/oauth2callback';
const SCOPE = 'https://www.googleapis.com/auth/drive';

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Missing GOOGLE_DRIVE_CLIENT_ID or GOOGLE_DRIVE_CLIENT_SECRET in .env');
  console.error('Create OAuth 2.0 credentials in Google Cloud Console (Desktop app) and add them to backend/.env');
  process.exit(1);
}

const oauth2Client = new google.auth.OAuth2(CLIENT_ID, CLIENT_SECRET, REDIRECT_URI);
const authUrl = oauth2Client.generateAuthUrl({
  access_type: 'offline',
  scope: [SCOPE],
  prompt: 'consent'
});

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '', 'http://localhost:3333');
  if (url.pathname !== '/oauth2callback') {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const code = url.searchParams.get('code');
  if (!code) {
    res.writeHead(400);
    res.end('Missing code. Try again.');
    return;
  }
  try {
    const tokenResponse = await oauth2Client.getToken(code);
    const tokens = tokenResponse.tokens || tokenResponse.credentials || tokenResponse;
    const refreshToken = tokens.refresh_token;
    if (!refreshToken) {
      const msg = 'Google did not return a refresh token. Go to https://myaccount.google.com/permissions and remove access for this app, then run the script again and sign in once more.';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<h1>No refresh token</h1><p>' + msg + '</p>');
      console.error('\n' + msg + '\n');
      server.close();
      return;
    }
    oauth2Client.setCredentials(tokens);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
      <h1>Success</h1>
      <p>Add this line to your backend/.env file:</p>
      <pre style="background:#eee;padding:10px;overflow:auto;">GOOGLE_DRIVE_REFRESH_TOKEN=${refreshToken}</pre>
      <p>Then create a folder in Google Drive (e.g. "Bakery DB Backups"), open it, copy the folder ID from the URL, and add:</p>
      <pre style="background:#eee;padding:10px;">GOOGLE_DRIVE_FOLDER_ID=YOUR_FOLDER_ID</pre>
      <p>You can close this tab and stop the script (Ctrl+C).</p>
    `);
    console.log('\nRefresh token received. Add to .env:\n');
    console.log('GOOGLE_DRIVE_REFRESH_TOKEN=' + refreshToken);
    console.log('\nThen set GOOGLE_DRIVE_FOLDER_ID to your Drive folder ID (see BACKUP.md).\n');
  } catch (e) {
    res.writeHead(500);
    res.end('Error: ' + e.message);
  }
  server.close();
});

server.listen(3333, () => {
  console.log('Open this URL in your browser to sign in with Google:');
  console.log(authUrl);
  console.log('\nAfter signing in you will be redirected back and the refresh token will be shown.\n');
});
