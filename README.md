# Remote Browser Control System

A mini TeamViewer for the browser. Spin up a headless Chromium instance in Docker and control it in real time from a web UI — click, scroll, type, navigate.

## Demo

Start browser → headless Chrome streams to your UI → full mouse/keyboard control.

## How It Works

```
React UI (canvas)
    ↕ WebSocket
Node.js Backend
    ↕ Dockerode
Docker Container (chromedp/headless-shell)
    └── Chromium (headless, CDP on port 9222)
```

1. You click "Start Browser" → backend calls Docker API to spin up a container
2. Puppeteer connects to Chrome via CDP (Chrome DevTools Protocol) on port 9222
3. Every 150ms → screenshot taken → encoded as base64 JPEG → sent over WebSocket
4. Frontend draws each frame on an HTML5 `<canvas>`
5. Your mouse/keyboard events → captured from canvas → sent over WebSocket → Puppeteer forwards to Chrome

## Tech Stack

| Layer | Tech |
|---|---|
| Frontend | React + Vite, HTML5 Canvas |
| Backend | Node.js, Express, ws (WebSocket) |
| Browser Control | Puppeteer-core, Chrome DevTools Protocol |
| Container | Docker, chromedp/headless-shell |
| Docker SDK | Dockerode |

## Features

- One-click browser launch (Docker container spins up automatically)
- Real-time screen streaming (~6fps JPEG over WebSocket)
- Full mouse control (click, right-click, scroll, hover)
- Keyboard input forwarding
- Address bar navigation
- Back / Forward / Refresh buttons
- Auto-cleanup on stop (no zombie containers)
- Works on Windows and Linux

## Setup

### Prerequisites
- Docker Desktop running
- Node.js 18+

### Run

**Terminal 1 — Backend**
```bash
cd backend
npm install
node server.js
```

**Terminal 2 — Frontend**
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` → click **Start Browser**.

> First run pulls the `chromedp/headless-shell` Docker image (~100MB). Takes ~1 min. Instant after that.

## Project Structure

```
remote-browser/
├── backend/
│   ├── server.js        ← Express + WebSocket server + Dockerode + Puppeteer
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── App.jsx      ← Canvas rendering + input capture + WebSocket client
│   │   ├── main.jsx
│   │   └── index.css
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── docker/
    └── Dockerfile       ← Custom Chromium image (reference)
```

## What I Learned / Got Stuck On

**Docker image selection was the hardest part.**
Tried three images before finding one that worked:
- `browserless/chrome` — manages its own session lifecycle, closes pages immediately after creation
- `zenika/alpine-chrome` — starts but never exposes CDP on port 9222
- `chromedp/headless-shell` ✅ — works perfectly, uses socat to proxy 9222→9223 internally

**Windows Docker socket path.**
On Linux/Mac, Docker uses a Unix socket at `/var/run/docker.sock`.
On Windows, it's a named pipe at `//./pipe/docker_engine`.
Had to detect the OS at runtime and switch accordingly.

**Coordinate mapping.**
The canvas renders at a different size than the actual 1280×800 viewport.
Had to map click coordinates: `browserX = (clickX / displayedWidth) * 1280` using `getBoundingClientRect()`.

## What I'd Build Next

- Binary WebSocket frames instead of base64 (lower latency, ~33% less data)
- Per-user container isolation with a `Map<sessionId, container>`
- Cursor overlay rendered on canvas showing remote cursor position
- Multi-tab support
- Authentication before exposing the control UI
