const express = require('express');
const cors = require('cors');
const http = require('http');
const WebSocket = require('ws');
const Docker = require('dockerode');
const puppeteer = require('puppeteer-core');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);
const wss = new WebSocket.Server({ noServer: true });

const isWindows = process.platform === 'win32';
const docker = new Docker(
    isWindows
        ? { socketPath: '//./pipe/docker_engine' }
        : { socketPath: '/var/run/docker.sock' }
);

let browserState = {
    container: null,
    browser: null,
    page: null,
    screenshotLoop: null,
    isRunning: false,
};

const CHROME_CDP_PORT = 9222;
const SCREENSHOT_INTERVAL_MS = 150;
const VIEWPORT = { width: 1280, height: 800 };
const IMAGE = 'chromedp/headless-shell:latest';

async function waitForChrome(host, port, maxAttempts = 30) {
    const http_module = require('http');
    for (let i = 0; i < maxAttempts; i++) {
        try {
            await new Promise((resolve, reject) => {
                const req = http_module.get(`http://${host}:${port}/json/version`, resolve);
                req.on('error', reject);
                req.setTimeout(1000, () => { req.destroy(); reject(new Error('timeout')); });
            });
            console.log(`✅ Chrome ready after ${i + 1} attempts`);
            return true;
        } catch {
            console.log(`⏳ Waiting for Chrome... attempt ${i + 1}/${maxAttempts}`);
            await new Promise(r => setTimeout(r, 500));
        }
    }
    throw new Error('Chrome did not start in time');
}

function broadcast(data) {
    const message = typeof data === 'string' ? data : JSON.stringify(data);
    wss.clients.forEach((client) => {
        if (client.readyState === WebSocket.OPEN) client.send(message);
    });
}

app.get('/health', (req, res) => {
    res.json({ status: 'ok', browserRunning: browserState.isRunning });
});

app.post('/browser/start', async (req, res) => {
    if (browserState.isRunning) {
        return res.status(400).json({ error: 'Browser already running' });
    }

    try {
        console.log('🐳 Starting Docker container...');
        broadcast({ type: 'status', message: 'Starting Docker container...' });

        // Pull image if not present
        try {
            await docker.getImage(IMAGE).inspect();
            console.log('✅ Image already present');
        } catch {
            console.log('📥 Pulling chrome image (first time, ~1 min)...');
            broadcast({ type: 'status', message: 'Pulling Chrome image (first time only, ~1 min)...' });
            await new Promise((resolve, reject) => {
                docker.pull(IMAGE, (err, stream) => {
                    if (err) return reject(err);
                    docker.modem.followProgress(stream, (err) => err ? reject(err) : resolve());
                });
            });
        }

        const container = await docker.createContainer({
            Image: IMAGE,
            ExposedPorts: { '9222/tcp': {} },
            HostConfig: {
                PortBindings: {
                    '9222/tcp': [{ HostPort: String(CHROME_CDP_PORT) }]
                },
                AutoRemove: true,
            },
        });

        await container.start();
        browserState.container = container;
        console.log('🐳 Container started');
        broadcast({ type: 'status', message: 'Container started, connecting to Chrome...' });

        await waitForChrome('localhost', CHROME_CDP_PORT);

        const browser = await puppeteer.connect({
            browserURL: `http://localhost:${CHROME_CDP_PORT}`,
            defaultViewport: VIEWPORT,
        });

        // Always open a fresh page — don't rely on existing tabs
        const page = await browser.newPage();
        await page.setViewport(VIEWPORT);
        await page.goto('https://www.google.com', { waitUntil: 'domcontentloaded', timeout: 20000 });

        browserState.browser = browser;
        browserState.page = page;
        browserState.isRunning = true;

        console.log('✅ Puppeteer connected, starting screenshot loop');
        broadcast({ type: 'status', message: 'Browser ready!' });
        broadcast({ type: 'browser_started' });

        browserState.screenshotLoop = setInterval(async () => {
            try {
                if (!browserState.page || !browserState.isRunning) return;
                const screenshot = await browserState.page.screenshot({
                    type: 'jpeg',
                    quality: 75,
                    encoding: 'base64',
                });
                const url = browserState.page.url();
                broadcast({ type: 'frame', data: screenshot, url, format: 'jpeg' });
            } catch (err) {
                if (!err.message.includes('Session closed') && !err.message.includes('Target closed')) {
                    console.error('Screenshot error:', err.message);
                }
            }
        }, SCREENSHOT_INTERVAL_MS);

        res.json({ success: true, message: 'Browser started' });

    } catch (err) {
        console.error('❌ Failed to start browser:', err.message);
        await stopBrowser();
        res.status(500).json({ error: err.message });
    }
});

app.post('/browser/stop', async (req, res) => {
    try {
        await stopBrowser();
        broadcast({ type: 'browser_stopped' });
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/browser/navigate', async (req, res) => {
    const { url } = req.body;
    if (!browserState.page || !browserState.isRunning) {
        return res.status(400).json({ error: 'Browser not running' });
    }
    try {
        const fullUrl = url.startsWith('http') ? url : `https://${url}`;
        await browserState.page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
        res.json({ success: true, url: browserState.page.url() });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

async function stopBrowser() {
    console.log('🛑 Stopping browser...');
    if (browserState.screenshotLoop) {
        clearInterval(browserState.screenshotLoop);
        browserState.screenshotLoop = null;
    }
    if (browserState.browser) {
        try { await browserState.browser.disconnect(); } catch {}
        browserState.browser = null;
    }
    if (browserState.container) {
        try { await browserState.container.stop(); } catch {}
        browserState.container = null;
    }
    browserState.page = null;
    browserState.isRunning = false;
    console.log('✅ Browser stopped');
}

wss.on('connection', (ws) => {
    console.log('🔌 Frontend connected via WebSocket');
    ws.send(JSON.stringify({
        type: 'status',
        message: browserState.isRunning ? 'Browser is running' : 'Browser not started',
        isRunning: browserState.isRunning,
    }));

    ws.on('message', async (rawMessage) => {
        let event;
        try { event = JSON.parse(rawMessage.toString()); }
        catch { return; }

        if (!browserState.page || !browserState.isRunning) return;

        try {
            switch (event.type) {
                case 'click':
                    await browserState.page.mouse.click(event.x, event.y, { button: event.button || 'left' });
                    break;
                case 'mousemove':
                    await browserState.page.mouse.move(event.x, event.y);
                    break;
                case 'scroll':
                    await browserState.page.evaluate(
                        ({ dx, dy }) => window.scrollBy(dx, dy),
                        { dx: event.deltaX || 0, dy: event.deltaY || 0 }
                    );
                    break;
                case 'keydown':
                    const specialKeys = ['Enter','Backspace','Delete','Tab','Escape',
                        'ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','End','PageUp','PageDown','F5'];
                    if (specialKeys.includes(event.key)) {
                        await browserState.page.keyboard.press(event.key);
                    } else if (event.key.length === 1) {
                        await browserState.page.keyboard.type(event.key);
                    }
                    break;
                case 'navigate':
                    const url = event.url.startsWith('http') ? event.url : `https://${event.url}`;
                    broadcast({ type: 'status', message: `Navigating to ${url}...` });
                    await browserState.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
                    break;
                case 'goback':
                    await browserState.page.goBack({ waitUntil: 'domcontentloaded' });
                    break;
                case 'goforward':
                    await browserState.page.goForward({ waitUntil: 'domcontentloaded' });
                    break;
                case 'reload':
                    await browserState.page.reload({ waitUntil: 'domcontentloaded' });
                    break;
                default:
                    break;
            }
        } catch (err) {
            // Silently ignore session-closed errors during navigation
            if (!err.message.includes('Session closed') && !err.message.includes('Target closed')) {
                console.error(`Error handling ${event.type}:`, err.message);
            }
        }
    });

    ws.on('close', () => console.log('🔌 Frontend disconnected'));
    ws.on('error', (err) => console.error('WS error:', err.message));
});

server.on('upgrade', (request, socket, head) => {
    wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
    });
});

process.on('SIGTERM', async () => { await stopBrowser(); process.exit(0); });
process.on('SIGINT', async () => { await stopBrowser(); process.exit(0); });

const PORT = process.env.PORT || 4000;
server.listen(PORT, () => {
    console.log(`
╔══════════════════════════════════════╗
║   Remote Browser Backend Running     ║
║   HTTP  → http://localhost:${PORT}      ║
║   WS    → ws://localhost:${PORT}        ║
╚══════════════════════════════════════╝
  `);
});