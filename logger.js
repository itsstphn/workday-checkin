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

function appendEntry(answerText) {
  const dir = getLogDir();
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD

  const entry = { date: dateStr, timestamp: now.toISOString(), text: answerText };
  fs.appendFileSync(path.join(dir, 'entries.jsonl'), JSON.stringify(entry) + '\n');

  const readableLine = `[${dateStr}] ${answerText.replace(/\n/g, ' ')}\n`;
  fs.appendFileSync(path.join(dir, 'log.txt'), readableLine);
}

module.exports = { appendEntry, getLogDir };
