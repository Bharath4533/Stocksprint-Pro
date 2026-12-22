const fs = require('fs');
const path = require('path');

/**
 * Lightweight zero-dependency .env loader so the backend and scripts
 * automatically pick up root .env values regardless of how node is invoked.
 */
function loadEnv(envPath = path.resolve(__dirname, '../../.env')) {
  try {
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('⚠️ Could not load .env file:', err.message);
  }
}

loadEnv();

module.exports = { loadEnv };
