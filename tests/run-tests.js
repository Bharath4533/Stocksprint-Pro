// Master Test Runner for StockSprint Pro

const { spawn } = require('child_process');
const http = require('http');
const path = require('path');

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function ping() {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode === 200) return resolve();
        retry();
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    }
    function retry() {
      if (Date.now() - start >= timeoutMs) {
        return reject(new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`));
      }
      setTimeout(ping, 250);
    }
    ping();
  });
}

console.log('🚀 Starting StockSprint Pro Test Suite...');

// 1. Run Unit Tests synchronously
const unit = spawn(process.execPath, [path.join(__dirname, 'unit.test.js')], { stdio: 'inherit' });

unit.on('close', async (unitCode) => {
  if (unitCode !== 0) {
    console.error('Unit tests failed with exit code', unitCode);
    process.exit(unitCode);
  }

  // 2. Start Backend Server for Integration Tests
  const server = spawn(process.execPath, [path.join(__dirname, '../backend/server.js')], {
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, PORT: 3000 }
  });

  let serverExited = false;
  server.on('exit', () => { serverExited = true; });

  try {
    await waitForServer('http://127.0.0.1:3000/api/health', 15000);
  } catch (err) {
    if (!serverExited) server.kill();
    console.error(err.message);
    process.exit(1);
  }

  // 3. Run Integration Tests
  const integration = spawn(process.execPath, [path.join(__dirname, 'integration.test.js')], { stdio: 'inherit' });

  integration.on('close', (intCode) => {
    if (!serverExited) server.kill();
    if (intCode === 0) {
      console.log('🎉 ALL TESTS PASSED SUCCESSFULLY! (100% PASS RATE)');
    } else {
      console.error('Integration tests failed with exit code', intCode);
    }
    process.exit(intCode);
  });
});