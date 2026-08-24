const { app } = require('electron');
const path = require('path');
const fs = require('fs');

// Everything lands in ~/Documents/WorkdayCheckins/
// - entries.jsonl : one JSON object per line, the "real" structured data.
//   This is what we'll point the Google Sheets sync at later — easy to parse.
// - log.txt       : same data, human-readable, so you can just open and skim it.
function getLogDir() {
  const dir = path.join(app.getPath('documents'), 'WorkdayCheckins');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getLastLoggedDate(entriesPath) {
  if (!fs.existsSync(entriesPath)) return null;
  const lines = fs.readFileSync(entriesPath, 'utf8').split('\n').filter(Boolean);
  if (lines.length === 0) return null;
  try {
    return JSON.parse(lines[lines.length - 1]).date;
  } catch {
    return null;
  }
}

function appendEntry(answerText) {
  const dir = getLogDir();
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
  const entriesPath = path.join(dir, 'entries.jsonl');

  // Only show the date in log.txt for the first entry of a given day —
  // repeated same-day dates just add visual noise when skimming.
  const isFirstEntryOfDay = getLastLoggedDate(entriesPath) !== dateStr;
  const datePrefix = isFirstEntryOfDay ? `[${dateStr}]` : ' '.repeat(dateStr.length + 2);

  const entry = { date: dateStr, timestamp: now.toISOString(), text: answerText };
  fs.appendFileSync(entriesPath, JSON.stringify(entry) + '\n');

  const readableLine = `${datePrefix} ${answerText.replace(/\n/g, ' ')}\n`;
  fs.appendFileSync(path.join(dir, 'log.txt'), readableLine);
}

module.exports = { appendEntry, getLogDir };
