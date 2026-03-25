/**
 * Copies the current Node.js executable so electron-builder can pack it.
 * Run on Windows when building the exe (so the target gets a Windows node.exe).
 */
const fs = require('fs');
const path = require('path');

const nodeExe = process.execPath;
const outDir = path.join(__dirname, '..', 'resources');
const outPath = path.join(outDir, 'node.exe');

if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}
fs.copyFileSync(nodeExe, outPath);
console.log('Copied', nodeExe, '->', outPath);
