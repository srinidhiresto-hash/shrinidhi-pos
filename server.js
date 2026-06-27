// ─────────────────────────────────────────────────────────────────────────
// Shri Nidhi POS — Local Sync Server
// Serves the billing app and keeps every connected device in sync in
// real time over Socket.IO. Works on the restaurant WiFi with zero internet
// dependency; pair with a Cloudflare Tunnel (see README) for remote access.
// ─────────────────────────────────────────────────────────────────────────
const express = require('express');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const DEFAULT_FILE = path.join(DATA_DIR, 'data.default.json');

// ── Load (or create) the restaurant's live data file ──────────────────────
function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    }
  } catch (err) {
    console.error('⚠️  Could not read data.json — starting from defaults:', err.message);
  }
  // First run: seed from the bundled defaults
  const defaults = JSON.parse(fs.readFileSync(DEFAULT_FILE, 'utf8'));
  return defaults;
}

let DATA = loadData();

function persist() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(DATA, null, 2));
}
persist(); // make sure data.json exists from the very first boot

// ── Web server ──────────────────────────────────────────────────────────
const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const io = new Server(server);

io.on('connection', socket => {
  console.log(`🔌 Device connected  (${socket.id})  — total online: ${io.engine.clientsCount}`);

  // Send the full current state immediately so the device renders up to date
  socket.emit('state', DATA);

  // A device saved something — update our copy, persist it, tell everyone else
  socket.on('save', ({ field, value }) => {
    if (typeof field !== 'string') return;
    DATA[field] = value;
    persist();
    socket.broadcast.emit('fieldUpdate', { field, value });
  });

  socket.on('disconnect', () => {
    console.log(`🔌 Device disconnected (${socket.id}) — total online: ${io.engine.clientsCount}`);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('🍛  Shri Nidhi POS sync server is running');
  console.log('───────────────────────────────────────────');
  console.log(`   On this PC:     http://localhost:${PORT}`);

  // Give Windows a few seconds to finish connecting to WiFi after login —
  // matters most when this starts automatically right after a restart.
  setTimeout(() => {
    const addresses = [];
    const nets = os.networkInterfaces();
    for (const name of Object.keys(nets)) {
      for (const net of nets[name]) {
        if (net.family === 'IPv4' && !net.internal) {
          addresses.push(net.address);
        }
      }
    }
    if (addresses.length === 0) {
      console.log('   ⚠️  No WiFi/network connection detected yet.');
      console.log('       Make sure this PC is connected to the restaurant WiFi,');
      console.log('       then close this window and double-click start-server.bat again.');
    } else {
      addresses.forEach(addr => {
        console.log(`   On restaurant WiFi (use this on other devices): http://${addr}:${PORT}`);
      });
    }
    console.log('───────────────────────────────────────────');
    console.log('   Keep this window open — closing it stops the sync server.');
    console.log('');
  }, 3000);
});
