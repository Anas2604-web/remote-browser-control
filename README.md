# Remote Browser Control System

## Prerequisites
- Docker Desktop running
- Node.js 18+

## Setup & Run

### Terminal 1 — Backend
```bash
cd backend
npm install
node server.js
```

### Terminal 2 — Frontend
```bash
cd frontend
npm install
npm run dev
```

### Open browser
Go to: http://localhost:3000

Click **Start Browser** → wait ~10-15 seconds for Docker + Chrome to boot → interact.

---

## How it works
- Backend spins up a `browserless/chrome` Docker container
- Puppeteer connects to Chrome via CDP (port 9222)
- Screenshots stream over WebSocket every 150ms → drawn on canvas
- Your clicks/keyboard → sent over WebSocket → Puppeteer forwards to Chrome

## File structure
```
remote-browser/
├── backend/
│   ├── server.js       ← Express + WebSocket + Dockerode + Puppeteer
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx     ← Canvas rendering + input capture
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── docker/
    └── Dockerfile      ← Custom Chromium image (optional, uses browserless/chrome)
```
