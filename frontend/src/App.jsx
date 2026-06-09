/**
 * REMOTE BROWSER FRONTEND — App.jsx
 *
 * ─── WHAT THIS FILE DOES ──────────────────────────────────────────────────────
 *
 * This is the entire frontend. It:
 *
 *  1. CONNECTS TO BACKEND via WebSocket on mount
 *  2. RECEIVES FRAMES (base64 JPEG images) and draws them on <canvas>
 *  3. CAPTURES USER INPUT (mouse, keyboard) from the canvas
 *  4. SENDS INPUT EVENTS to backend over the same WebSocket
 *  5. SHOWS UI: address bar, start/stop buttons, status bar
 *
 * ─── KEY REACT CONCEPTS USED ──────────────────────────────────────────────────
 *
 *  useRef:    For canvas and WebSocket — we don't want re-renders when these change
 *  useState:  For UI state (status messages, running/stopped, URL bar)
 *  useEffect: For WebSocket setup/teardown on component mount/unmount
 *  useCallback: For event handlers that depend on ws ref — stable references
 *
 * ─── WHAT TO STUDY ────────────────────────────────────────────────────────────
 *  - HTML5 Canvas API: drawImage, how to render images
 *  - WebSocket browser API: new WebSocket(), onmessage, send()
 *  - React hooks: when to use useRef vs useState
 *  - Event coordinates: getBoundingClientRect() for relative mouse position
 *  - Throttling: why we don't send every mousemove event (performance)
 */

import { useEffect, useRef, useState, useCallback } from 'react';
// ─── STYLED COMPONENTS ────────────────────────────────────────────────────────
// Using inline styles + a style tag for zero-dependency styling
// In your real projects, use Tailwind or styled-components

const styles = `
  .app {
    display: flex;
    flex-direction: column;
    height: 100vh;
    width: 100vw;
    background: #0a0a0f;
    font-family: 'JetBrains Mono', monospace;
  }

  /* ── TOP TOOLBAR ── */
  .toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    background: #111118;
    border-bottom: 1px solid #2a2a3a;
    flex-shrink: 0;
    z-index: 10;
  }

  .logo {
    font-family: 'Syne', sans-serif;
    font-weight: 800;
    font-size: 14px;
    color: #4f6ef7;
    white-space: nowrap;
    letter-spacing: -0.5px;
  }

  .btn {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 14px;
    border-radius: 6px;
    border: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    transition: all 0.15s ease;
    white-space: nowrap;
  }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }

  .btn-start {
    background: #4f6ef7;
    color: white;
  }
  .btn-start:hover:not(:disabled) {
    background: #3d5ce0;
    transform: translateY(-1px);
    box-shadow: 0 4px 12px rgba(79, 110, 247, 0.4);
  }

  .btn-stop {
    background: #1f1f2e;
    color: #ef4444;
    border: 1px solid #3a1f1f;
  }
  .btn-stop:hover:not(:disabled) {
    background: #2a1a1a;
    transform: translateY(-1px);
  }

  /* Address bar */
  .address-bar-wrap {
    flex: 1;
    display: flex;
    align-items: center;
    background: #0a0a0f;
    border: 1px solid #2a2a3a;
    border-radius: 6px;
    padding: 0 10px;
    gap: 8px;
    min-width: 0;
  }
  .address-bar-wrap:focus-within {
    border-color: #4f6ef7;
    box-shadow: 0 0 0 2px rgba(79, 110, 247, 0.2);
  }

  .address-icon {
    font-size: 10px;
    color: #6b6b80;
    flex-shrink: 0;
  }

  .address-input {
    flex: 1;
    background: none;
    border: none;
    outline: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 12px;
    color: #e8e8f0;
    min-width: 0;
    padding: 6px 0;
  }
  .address-input::placeholder { color: #6b6b80; }

  .go-btn {
    background: none;
    border: none;
    color: #4f6ef7;
    cursor: pointer;
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px;
    font-weight: 600;
    padding: 4px 6px;
    border-radius: 4px;
    transition: background 0.1s;
    flex-shrink: 0;
  }
  .go-btn:hover { background: rgba(79, 110, 247, 0.15); }

  /* ── BROWSER VIEWPORT AREA ── */
  .viewport-area {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    overflow: hidden;
    background: #080810;
  }

  /* Canvas — the actual browser display */
  .browser-canvas {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
    cursor: default;
    display: block;
    border-radius: 4px;
    /* Shadow makes it feel like a real monitor */
    box-shadow:
      0 0 0 1px #2a2a3a,
      0 20px 60px rgba(0, 0, 0, 0.8),
      0 0 100px rgba(79, 110, 247, 0.05);
  }

  /* Overlay when browser not started */
  .idle-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 20px;
    color: #6b6b80;
  }

  .idle-icon {
    font-size: 64px;
    opacity: 0.3;
    animation: pulse 3s ease-in-out infinite;
  }

  .idle-title {
    font-family: 'Syne', sans-serif;
    font-size: 18px;
    font-weight: 700;
    color: #3a3a4a;
  }

  .idle-sub {
    font-size: 11px;
    color: #3a3a4a;
  }

  @keyframes pulse {
    0%, 100% { opacity: 0.2; transform: scale(1); }
    50% { opacity: 0.4; transform: scale(1.05); }
  }

  /* Loading spinner overlay */
  .loading-overlay {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    background: rgba(10, 10, 15, 0.85);
    backdrop-filter: blur(4px);
  }

  .spinner {
    width: 36px;
    height: 36px;
    border: 2px solid #2a2a3a;
    border-top-color: #4f6ef7;
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }

  @keyframes spin {
    to { transform: rotate(360deg); }
  }

  .loading-text {
    font-size: 12px;
    color: #6b6b80;
    max-width: 300px;
    text-align: center;
    line-height: 1.6;
  }

  /* ── STATUS BAR ── */
  .statusbar {
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 5px 16px;
    background: #0d0d14;
    border-top: 1px solid #1a1a24;
    font-size: 10px;
    color: #6b6b80;
    flex-shrink: 0;
  }

  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }
  .status-dot.green { background: #22c55e; box-shadow: 0 0 6px #22c55e; }
  .status-dot.red { background: #ef4444; }
  .status-dot.yellow {
    background: #f59e0b;
    animation: blink 1s ease infinite;
  }

  @keyframes blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.3; }
  }

  .status-msg { flex: 1; }
  .status-fps { margin-left: auto; }

  /* ── HELP TOOLTIP ── */
  .help-bar {
    display: flex;
    align-items: center;
    gap: 20px;
    padding: 4px 16px;
    background: #0a0a10;
    border-top: 1px solid #1a1a24;
    font-size: 9px;
    color: #3a3a50;
    flex-shrink: 0;
  }
  .help-item { display: flex; gap: 5px; }
  .help-key {
    background: #1a1a24;
    border: 1px solid #2a2a3a;
    border-radius: 3px;
    padding: 1px 5px;
    color: #6b6b80;
  }
`;

// ─── CONSTANTS ────────────────────────────────────────────────────────────────

const WS_URL = 'ws://localhost:4000'; // Direct WS to backend
const API_BASE = 'http://localhost:4000'; // HTTP API base
const VIEWPORT_W = 1280;
const VIEWPORT_H = 800;

// Throttle mousemove — don't send every pixel movement
// WHY: Canvas fires hundreds of events/second. Backend/network can't keep up.
function throttle(fn, delay) {
  let lastCall = 0;
  return (...args) => {
    const now = Date.now();
    if (now - lastCall >= delay) {
      lastCall = now;
      fn(...args);
    }
  };
}

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

export default function App() {
  // ── State ──
  const [browserRunning, setBrowserRunning] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('Browser not started');
  const [statusType, setStatusType] = useState('red'); // 'red' | 'yellow' | 'green'
  const [urlBar, setUrlBar] = useState('https://www.google.com');
  const [fps, setFps] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);

  // ── Refs ──
  // useRef for things that shouldn't cause re-renders
  const canvasRef = useRef(null);
  const wsRef = useRef(null);
  const frameCountRef = useRef(0);
  const fpsTimerRef = useRef(null);
  const imgRef = useRef(new Image()); // Reusable Image object for canvas drawing

  // ─── FPS COUNTER ─────────────────────────────────────────────────────────────
  // Count frames received per second — shows if streaming is working
  useEffect(() => {
    fpsTimerRef.current = setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);
    return () => clearInterval(fpsTimerRef.current);
  }, []);

  // ─── WEBSOCKET SETUP ──────────────────────────────────────────────────────────
  /**
   * WHY useEffect WITH EMPTY DEPS []?
   * This runs once when component mounts (like componentDidMount in class components).
   * The cleanup function runs on unmount (like componentWillUnmount).
   * Perfect for setting up a persistent WebSocket connection.
   *
   * WHY useRef FOR ws?
   * If we stored ws in useState, every ws.send() or ws.onmessage update
   * would trigger a re-render. useRef stores the value without causing renders.
   */
  useEffect(() => {
    connectWebSocket();
    return () => {
      // Cleanup: close WS when component unmounts
      if (wsRef.current) {
        wsRef.current.close();
      }
    };
  }, []);

  function connectWebSocket() {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log('✅ WebSocket connected');
      setWsConnected(true);
    };

    /**
     * RECEIVING MESSAGES FROM BACKEND
     *
     * We handle two types:
     * 1. 'frame' → base64 JPEG image data → draw on canvas
     * 2. 'status' / 'browser_started' / 'browser_stopped' → update UI state
     */
    ws.onmessage = (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      switch (msg.type) {
        case 'frame':
          /**
           * DRAWING A FRAME ON CANVAS
           *
           * 1. Create a data URL from base64 (browser understands this)
           * 2. Set it as the src of an Image object
           * 3. When image loads, draw it on canvas
           *
           * WHY NOT use <img> tag directly?
           * Canvas gives us pixel-perfect control and we can capture mouse coords
           * relative to canvas. An <img> tag would need complex position math.
           *
           * WHY reuse imgRef.current?
           * Creating new Image() every frame = massive garbage collection pressure.
           * Reusing one Image object is much more memory efficient.
           */
          frameCountRef.current++;
          const dataUrl = `data:image/${msg.format};base64,${msg.data}`;
          imgRef.current.onload = () => {
            const canvas = canvasRef.current;
            if (!canvas) return;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(imgRef.current, 0, 0, VIEWPORT_W, VIEWPORT_H);
          };
          imgRef.current.src = dataUrl;

          // Update address bar with current URL from backend
          if (msg.url && msg.url !== 'about:blank') {
            setUrlBar(msg.url);
          }
          break;

        case 'status':
          setStatusMsg(msg.message);
          if (msg.isRunning !== undefined) {
            setBrowserRunning(msg.isRunning);
            setStatusType(msg.isRunning ? 'green' : 'red');
          }
          break;

        case 'browser_started':
          setBrowserRunning(true);
          setIsLoading(false);
          setStatusType('green');
          setStatusMsg('Browser running — click to interact');
          break;

        case 'browser_stopped':
          setBrowserRunning(false);
          setStatusType('red');
          setStatusMsg('Browser stopped');
          // Clear canvas
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, VIEWPORT_W, VIEWPORT_H);
          }
          break;

        default:
          break;
      }
    };

    ws.onclose = () => {
      console.log('WebSocket closed, reconnecting in 2s...');
      setWsConnected(false);
      // Auto-reconnect after 2 seconds
      // WHY? Network hiccups happen. Auto-reconnect = better UX.
      setTimeout(connectWebSocket, 2000);
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
    };
  }

  // ─── SEND TO BACKEND VIA WEBSOCKET ───────────────────────────────────────────
  const sendEvent = useCallback((data) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data));
    }
  }, []);

  // ─── BROWSER CONTROLS ─────────────────────────────────────────────────────────

  const startBrowser = async () => {
    setIsLoading(true);
    setStatusType('yellow');
    setStatusMsg('Starting browser...');
    try {
      const res = await fetch(`${API_BASE}/browser/start`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      // Status updates come via WebSocket (browser_started event)
    } catch (err) {
      setIsLoading(false);
      setStatusType('red');
      setStatusMsg(`Error: ${err.message}`);
    }
  };

  const stopBrowser = async () => {
    try {
      await fetch(`${API_BASE}/browser/stop`, { method: 'POST' });
      // Status updates come via WebSocket (browser_stopped event)
    } catch (err) {
      setStatusMsg(`Error: ${err.message}`);
    }
  };

  const navigate = () => {
    sendEvent({ type: 'navigate', url: urlBar });
  };

  // ─── CANVAS INPUT HANDLERS ────────────────────────────────────────────────────
  /**
   * COORDINATE MAPPING
   *
   * The canvas might be scaled (CSS max-width/max-height shrinks it on small screens).
   * But the browser inside always runs at VIEWPORT_W x VIEWPORT_H (1280x800).
   *
   * So we need to map:
   * "User clicked at pixel 400,300 on the DISPLAYED canvas"
   * → "That corresponds to pixel 640,480 in the ACTUAL 1280x800 browser"
   *
   * Formula:
   * browserX = (clickX / displayedCanvasWidth) * VIEWPORT_W
   * browserY = (clickY / displayedCanvasHeight) * VIEWPORT_H
   *
   * getBoundingClientRect() gives us the displayed size and position.
   */
  const getCanvasCoords = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEWPORT_W / rect.width;
    const scaleY = VIEWPORT_H / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const handleCanvasClick = (e) => {
    if (!browserRunning) return;
    const { x, y } = getCanvasCoords(e);
    sendEvent({ type: 'click', x, y, button: 'left' });
  };

  const handleContextMenu = (e) => {
    e.preventDefault(); // Prevent browser's own right-click menu
    if (!browserRunning) return;
    const { x, y } = getCanvasCoords(e);
    sendEvent({ type: 'click', x, y, button: 'right' });
  };

  // Throttled to 30ms (~33 events/sec max instead of hundreds)
  const handleMouseMove = useCallback(
      throttle((e) => {
        if (!browserRunning) return;
        const { x, y } = getCanvasCoords(e);
        sendEvent({ type: 'mousemove', x, y });
      }, 30),
      [browserRunning, sendEvent]
  );

  const handleWheel = (e) => {
    e.preventDefault();
    if (!browserRunning) return;
    sendEvent({ type: 'scroll', deltaX: e.deltaX, deltaY: e.deltaY });
  };

  /**
   * KEYBOARD INPUT ON CANVAS
   *
   * Canvas doesn't receive keyboard events by default.
   * WHY? It's not a "focusable" element normally.
   * Fix: add tabIndex={0} to canvas → makes it focusable → keyboard events fire.
   */
  const handleKeyDown = (e) => {
    if (!browserRunning) return;
    // Don't intercept browser shortcuts
    if (e.ctrlKey && ['r', 'l', 't', 'w', 'n'].includes(e.key.toLowerCase())) return;
    e.preventDefault(); // Prevent default browser behavior for everything else
    sendEvent({ type: 'keydown', key: e.key });
  };

  // ─── RENDER ──────────────────────────────────────────────────────────────────

  return (
      <>
        <style>{styles}</style>
        <div className="app">

          {/* ── TOOLBAR ── */}
          <div className="toolbar">
            <div className="logo">⬡ RBCS</div>

            {!browserRunning ? (
                <button
                    className="btn btn-start"
                    onClick={startBrowser}
                    disabled={isLoading}
                >
                  <span>▶</span>
                  {isLoading ? 'Starting...' : 'Start Browser'}
                </button>
            ) : (
                <button className="btn btn-stop" onClick={stopBrowser}>
                  <span>■</span> Stop
                </button>
            )}

            {/* Nav Buttons */}
            <button className="nav-btn" disabled={!browserRunning} onClick={() => sendEvent({ type: 'goback' })} title="Back">&#9664;</button>
            <button className="nav-btn" disabled={!browserRunning} onClick={() => sendEvent({ type: 'goforward' })} title="Forward">&#9654;</button>
            <button className="nav-btn" disabled={!browserRunning} onClick={() => sendEvent({ type: 'reload' })} title="Refresh">&#8635;</button>

            {/* Address Bar */}
            <div className="address-bar-wrap">
            <span className="address-icon">
              {urlBar.startsWith('https') ? '🔒' : '🌐'}
            </span>
              <input
                  className="address-input"
                  value={urlBar}
                  onChange={(e) => setUrlBar(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && navigate()}
                  placeholder="Enter URL and press Enter..."
                  spellCheck={false}
              />
              <button className="go-btn" onClick={navigate}>GO →</button>
            </div>
          </div>

          {/* ── VIEWPORT ── */}
          <div className="viewport-area">

            {/* Canvas — always rendered, hidden behind overlays when not running */}
            <canvas
                ref={canvasRef}
                width={VIEWPORT_W}
                height={VIEWPORT_H}
                className="browser-canvas"
                style={{ display: browserRunning ? 'block' : 'none' }}
                onClick={handleCanvasClick}
                onContextMenu={handleContextMenu}
                onMouseMove={handleMouseMove}
                onWheel={handleWheel}
                onKeyDown={handleKeyDown}
                tabIndex={0} // Makes canvas focusable for keyboard events
            />

            {/* Idle state — browser not started */}
            {!browserRunning && !isLoading && (
                <div className="idle-overlay">
                  <div className="idle-icon">⬡</div>
                  <div className="idle-title">Remote Browser Control</div>
                  <div className="idle-sub">Click "Start Browser" to launch a headless Chrome instance</div>
                </div>
            )}

            {/* Loading state */}
            {isLoading && (
                <div className="loading-overlay">
                  <div className="spinner" />
                  <div className="loading-text">{statusMsg}</div>
                </div>
            )}

          </div>

          {/* ── STATUS BAR ── */}
          <div className="statusbar">
            <div className={`status-dot ${statusType}`} />
            <span className="status-msg">{statusMsg}</span>
            {browserRunning && (
                <>
                  <span>|</span>
                  <span className="status-fps">{fps} fps</span>
                  <span>|</span>
                  <span>1280×800</span>
                </>
            )}
            <span style={{ marginLeft: 'auto', color: wsConnected ? '#22c55e' : '#ef4444' }}>
            {wsConnected ? '● WS connected' : '○ WS disconnected'}
          </span>
          </div>

          {/* ── HELP BAR ── */}
          <div className="help-bar">
          <span className="help-item">
            <span className="help-key">Click</span> interact
          </span>
            <span className="help-item">
            <span className="help-key">Scroll</span> scroll page
          </span>
            <span className="help-item">
            <span className="help-key">Type</span> (click canvas first)
          </span>
            <span className="help-item">
            <span className="help-key">Enter URL</span> in address bar
          </span>
          </div>

        </div>
      </>
  );
}