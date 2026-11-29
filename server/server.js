const path = require('path');
const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const https = require('https');
const fs = require('fs');
const { config } = require('./config');

// Routers
const chatRouter = require('./routes/chat');
const quoteRouter = require('./routes/quote');
const newsRouter = require('./routes/news');
const redditRouter = require('./routes/reddit');
const searchRouter = require('./routes/search');
const modelsRouter = require('./routes/models');
const settingsRouter = require('./routes/settings');
const spreadsheetRouter = require('./routes/spreadsheet');
const { createAgentRuntime } = require('./lib/agent/runtime');
const { createAgentRouter } = require('./routes/agent');

const app = express();
const staticDir = path.resolve(__dirname, '..', 'app');
const agentRuntime = createAgentRuntime({ config });

const THEMES = ['matrix', 'dark', 'dark-black', 'aurora', 'light', 'bright-white', 'nyan-cat', 'rainbow', 'bumblebee', 'orangeade', 'sky-blue', 'usa', '90s'];

function normalizeTheme(value) {
  const theme = String(value == null ? '' : value).trim();
  return THEMES.includes(theme) ? theme : 'matrix';
}

function renderIndexHtml() {
  const theme = normalizeTheme(config.userSettings && config.userSettings.theme);
  const indexPath = path.join(staticDir, 'index.html');
  return fs.readFileSync(indexPath, 'utf8')
    .replace(/<body\s+data-theme="[^"]*">/, `<body data-theme="${theme}">`);
}

function sendIndexHtml(req, res, next) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
    res.type('html').send(renderIndexHtml());
  } catch (err) {
    next(err);
  }
}

// CORS allowlist
// Always allow our own server origin in addition to configured allowlist
const allowed = new Set([
  ...(config.cors.allowedOrigins || []),
  `http://localhost:${config.server.port}`,
  `https://localhost:${config.server.port}`
]);
const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser clients (no Origin header)
    if (!origin) return callback(null, true);
    // Allow everything if '*' is in allowedOrigins
    if (allowed.has('*')) return callback(null, true);
    if (allowed.has(origin)) return callback(null, true);
    // Fallback: explicitly allow our own origin computed above
    try {
      const oursHttp = `http://localhost:${config.server.port}`;
      const oursHttps = `https://localhost:${config.server.port}`;
      if (origin === oursHttp || origin === oursHttps) {
        return callback(null, true);
      }
    } catch {}
    return callback(new Error('Not allowed by CORS'), false);
  },
  credentials: true
};
app.use(cors(corsOptions));

// Basic rate limiter (per IP)
const limiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests/minute
});
app.use('/api', limiter);

// JSON body parsing
app.use('/api/chat', express.json({ limit: '32mb' }));
app.use('/api/spreadsheet', express.json({ limit: '64mb' }));
app.use(express.json({ limit: '1mb' }));

// API routes
app.use('/api/chat', chatRouter);
app.use('/api/quote', quoteRouter);
app.use('/api/news', newsRouter);
app.use('/api/websearch', searchRouter);
app.use('/api/reddit', redditRouter);
app.use('/api/models', modelsRouter);
app.use('/api/settings', settingsRouter);
app.use('/api/spreadsheet', spreadsheetRouter);
app.use('/api/agent', createAgentRouter({ runtime: agentRuntime, config }));

// Serve SPA static assets
app.get(['/', '/index.html'], sendIndexHtml);
// Never serve secrets.json even if misplaced
app.use((req, res, next) => {
  let requestPath = req.path;
  try { requestPath = decodeURIComponent(requestPath); } catch {}
  if (/secrets\.json$/i.test(requestPath)) return res.status(404).end();
  next();
});
app.use(express.static(staticDir, {
  setHeaders: (res) => {
    // Security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  }
}));

// SPA fallback to index.html for unknown routes (non-API)
app.get(/^(?!\/api\/).*/, sendIndexHtml);

// Centralized error handler
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[error]', err.message || err);
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  res.status(status).json({
    error: {
      message: status === 500 ? 'Internal Server Error' : err.message,
    }
  });
});

// Server startup
const port = config.server.port || 8787;
const httpsConfig = config.server.https;

let httpServer;
let httpsServer;
let shutdownPromise;

function closeServer(server) {
  if (!server || !server.listening) return Promise.resolve();
  return new Promise(resolve => server.close(resolve));
}

async function shutdown(signal) {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    console.log(`[server] ${signal} received; shutting down.`);
    const servers = [httpServer, httpsServer].filter(Boolean);
    const closingServers = servers.map(closeServer);
    await agentRuntime.close();
    for (const server of servers) server.closeAllConnections?.();
    await Promise.all(closingServers);
  })().catch(error => {
    console.error('[server] Shutdown failed:', error);
    process.exitCode = 1;
  });
  return shutdownPromise;
}

async function startServers() {
  await agentRuntime.initialize();

  httpServer = app.listen(port, () => {
    console.log(`HTTP server listening on http://localhost:${port}`);
  });

  // Start HTTPS server if enabled and certificates are provided
  if (httpsConfig.enabled && httpsConfig.key && httpsConfig.cert) {
    try {
      // Check if certificate files exist
      if (fs.existsSync(httpsConfig.key) && fs.existsSync(httpsConfig.cert)) {
        const httpsOptions = {
          key: fs.readFileSync(httpsConfig.key),
          cert: fs.readFileSync(httpsConfig.cert)
        };

        const httpsPort = httpsConfig.port;
        httpsServer = https.createServer(httpsOptions, app);

        httpsServer.listen(httpsPort, () => {
          console.log(`HTTPS server listening on https://localhost:${httpsPort}`);
        });

        console.log(`SSL certificates loaded from ${httpsConfig.key} and ${httpsConfig.cert}`);
      } else {
        console.warn('HTTPS enabled but certificate files not found. HTTPS server not started.');
        console.warn(`Expected key: ${httpsConfig.key}`);
        console.warn(`Expected cert: ${httpsConfig.cert}`);
      }
    } catch (error) {
      console.error('Error starting HTTPS server:', error.message);
    }
  } else if (httpsConfig.enabled) {
    console.warn('HTTPS enabled but key or cert not configured. HTTPS server not started.');
  }
}

process.once('SIGINT', () => { void shutdown('SIGINT'); });
process.once('SIGTERM', () => { void shutdown('SIGTERM'); });

void startServers().catch(async error => {
  console.error('[server] Startup failed:', error);
  process.exitCode = 1;
  await agentRuntime.close();
});

module.exports = { app, agentRuntime, shutdown, startServers };
