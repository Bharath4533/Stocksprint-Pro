const { getDefaultConfig } = require('expo/metro-config');
const http = require('http');

const config = getDefaultConfig(__dirname);

// Optimize file watcher on macOS when watchman is not present
config.watchFolders = [__dirname];

// Block watching parent directories and root node_modules
config.resolver.blockList = [
  /.*\/node_modules\/.*\/node_modules\/.*/,
  /\.git\/.*/,
];

// Proxy /api requests through Metro so `expo start --tunnel` reaches the local backend on port 3000
const prevEnhance = config.server?.enhanceMiddleware;
config.server = {
  ...config.server,
  enhanceMiddleware: (metroMiddleware, metroServer) => {
    const baseMiddleware = prevEnhance
      ? prevEnhance(metroMiddleware, metroServer)
      : metroMiddleware;

    return (req, res, next) => {
      if (req.url && req.url.startsWith('/api')) {
        const apiPort = parseInt(process.env.API_PORT || '3000', 10);
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port: apiPort,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              host: `127.0.0.1:${apiPort}`,
            },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res, { end: true });
          }
        );

        proxyReq.on('error', (err) => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: `Backend API unavailable on port ${apiPort}. Start the backend with "npm start".`,
              details: err.message,
            }));
          }
        });

        req.pipe(proxyReq, { end: true });
        return;
      }

      return baseMiddleware(req, res, next);
    };
  },
};

module.exports = config;
