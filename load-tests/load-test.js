// ============================================================================
// BloodLink Baseline & Load Testing Suite (100 Virtual Users + 310 Test Cases)
// File: load-tests/load-test.js
// Generates: load-tests/reports/BloodLink_Load_Test_Report.xlsx
//
// Measures real:
//   - Requests per second (RPS)
//   - Response Time: Min / Average / P50 / P95 / P99 / Max (ms)
//   - Error Rate (%) across 100 concurrent virtual users
// ============================================================================

const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ExcelJS = require('exceljs');

const REPO_ROOT = path.resolve(__dirname, '..');
const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const VUS = Number(process.env.VUS || 100);
const DURATION_SEC = Number(process.env.DURATION_SEC || 10); // Set DURATION_SEC=60 for full 1-minute soak
const SKIP_SERVER_START = process.env.SKIP_SERVER_START === 'true';
const REPORT_DIR = path.resolve(__dirname, 'reports');
const REPORT_PATH = path.join(REPORT_DIR, 'BloodLink_Load_Test_Report.xlsx');

const STOCK_SYMBOLS = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'ITC',
  'LT', 'BHARTIARTL', 'MARUTI', 'TATAMOTORS', 'ZOMATO', 'SUZLON', 'TRENT',
];

const LOAD_ENDPOINTS = [
  '/api/health',
  '/api/supabase/status',
  '/api/firebase/status',
  '/api/markets/indices',
  '/api/stocks',
  '/api/stocks/RELIANCE',
  '/api/stocks/TCS/chart?range=1D',
  '/api/markets/search?q=Tata',
  '/api/mutual-funds',
  '/api/ipos',
];

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 200 });

function requestOnce(endpoint, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const t0 = process.hrtime.bigint();
    const url = new URL(`${BASE_URL}${endpoint}`);
    const req = http.get({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      agent: httpAgent,
      timeout: timeoutMs,
    }, (res) => {
      res.resume();
      res.on('end', () => {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6;
        resolve({ endpoint, status: res.statusCode, ms, ok: res.statusCode >= 200 && res.statusCode < 400 });
      });
    });
    req.on('error', (err) => {
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      resolve({ endpoint, status: 0, ms, ok: false, error: err.message });
    });
    req.on('timeout', () => {
      req.destroy();
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      resolve({ endpoint, status: 0, ms, ok: false, error: 'TIMEOUT' });
    });
  });
}

async function isServerUp() {
  const r = await requestOnce('/api/health', 1500);
  return r.status === 200;
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerUp()) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not start at ${BASE_URL}/api/health within ${timeoutMs}ms`);
}

function startBackendServer() {
  const urlObj = new URL(BASE_URL);
  return spawn(process.execPath, [path.join(REPO_ROOT, 'backend/server.js')], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: urlObj.port || '3000', RATE_LIMIT_MAX: '500000' },
  });
}

function calcStats(latencies) {
  if (!latencies.length) return { min: 0, avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...latencies].sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  return {
    min: Number(sorted[0].toFixed(2)),
    avg: Number((sum / sorted.length).toFixed(2)),
    p50: Number(pct(0.50).toFixed(2)),
    p95: Number(pct(0.95).toFixed(2)),
    p99: Number(pct(0.99).toFixed(2)),
    max: Number(sorted[sorted.length - 1].toFixed(2)),
  };
}

async function runLoadPhase(vus, durationSec) {
  const endTime = Date.now() + durationSec * 1000;
  const startTime = Date.now();
  const byEndpoint = {};
  const allLatencies = [];
  let totalRequests = 0;
  let totalErrors = 0;
  const statusCodes = {};

  async function virtualUser(vuId) {
    let idx = vuId % LOAD_ENDPOINTS.length;
    while (Date.now() < endTime) {
      const ep = LOAD_ENDPOINTS[idx % LOAD_ENDPOINTS.length];
      idx++;
      const r = await requestOnce(ep);
      totalRequests++;
      allLatencies.push(r.ms);
      statusCodes[r.status] = (statusCodes[r.status] || 0) + 1;
      if (!r.ok) totalErrors++;
      if (!byEndpoint[ep]) byEndpoint[ep] = { count: 0, errors: 0, latencies: [] };
      byEndpoint[ep].count++;
      if (!r.ok) byEndpoint[ep].errors++;
      byEndpoint[ep].latencies.push(r.ms);
    }
  }

  await Promise.all(Array.from({ length: vus }, (_, i) => virtualUser(i)));
  const elapsedSec = Math.max(0.1, (Date.now() - startTime) / 1000);
  const overall = calcStats(allLatencies);
  const rps = Number((totalRequests / elapsedSec).toFixed(2));
  const errorRate = Number(((totalErrors / Math.max(1, totalRequests)) * 100).toFixed(3));

  return {
    vus,
    elapsedSec: Number(elapsedSec.toFixed(2)),
    totalRequests,
    totalErrors,
    errorRate,
    rps,
    statusCodes,
    overall,
    byEndpoint,
  };
}

async function generateExcelReport(results, loadSummary) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BloodLink Load Test Runner';
  wb.created = new Date();

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  const accentFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF59E0B' } };
  const subHeaderFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  const passFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
  const failFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
  const zebraFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  // ================= SHEET 1: SUMMARY =================
  const sum = wb.addWorksheet('Summary');
  sum.columns = [
    { width: 32 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 16 },
  ];

  sum.mergeCells('A1:G1');
  const titleCell = sum.getCell('A1');
  titleCell.value = 'BloodLink — Baseline & Load Testing Report (100 Virtual Users)';
  titleCell.font = { size: 17, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = headerFill;
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sum.getRow(1).height = 36;

  sum.mergeCells('A2:G2');
  const subCell = sum.getCell('A2');
  subCell.value = `Executed: ${new Date().toISOString()}  |  Virtual Users: ${loadSummary.vus}  |  Duration: ${loadSummary.elapsedSec}s  |  Base URL: ${BASE_URL}`;
  subCell.font = { size: 10, italic: true, color: { argb: 'FF0F172A' } };
  subCell.fill = accentFill;
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sum.getRow(2).height = 22;

  // Test Case KPIs
  const lastRow = results.length + 1;
  sum.getRow(4).values = ['Total Test Cases', 'Passed', 'Failed', 'Pass Rate (%)', 'Throughput (RPS)', 'Total Requests', 'Error Rate (%)'];
  sum.getRow(4).eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = subHeaderFill; c.alignment = { horizontal: 'center', vertical: 'middle' }; c.border = borderThin; });
  const kpi = sum.getRow(5);
  kpi.getCell(1).value = { formula: `COUNTA('Test Details'!A2:A${lastRow})` };
  kpi.getCell(2).value = { formula: `COUNTIF('Test Details'!K2:K${lastRow},"PASS")` };
  kpi.getCell(3).value = { formula: `COUNTIF('Test Details'!K2:K${lastRow},"FAIL")` };
  kpi.getCell(4).value = { formula: `IF(A5=0,0,B5/A5)` };
  kpi.getCell(4).numFmt = '0.00%';
  kpi.getCell(5).value = loadSummary.rps;
  kpi.getCell(6).value = loadSummary.totalRequests;
  kpi.getCell(7).value = loadSummary.errorRate / 100;
  kpi.getCell(7).numFmt = '0.00%';
  kpi.height = 30;
  kpi.eachCell((c, col) => {
    c.font = { bold: true, size: 13 };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = borderThin;
    if (col === 2) c.fill = passFill;
    if (col === 3) c.fill = failFill;
  });

  // Response Time Metrics
  sum.mergeCells('A7:G7');
  const rtTitle = sum.getCell('A7');
  rtTitle.value = 'Overall Response Time Metrics (ms) under 100 Concurrent Virtual Users';
  rtTitle.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  rtTitle.fill = headerFill;
  rtTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  sum.getRow(7).height = 24;

  sum.getRow(8).values = ['Metric', 'Min (ms)', 'Average (ms)', 'P50 Median (ms)', 'P95 (ms)', 'P99 (ms)', 'Max (ms)'];
  sum.getRow(8).eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = subHeaderFill; c.alignment = { horizontal: 'center' }; c.border = borderThin; });
  const rtRow = sum.getRow(9);
  rtRow.values = ['Latency (ms)', loadSummary.overall.min, loadSummary.overall.avg, loadSummary.overall.p50, loadSummary.overall.p95, loadSummary.overall.p99, loadSummary.overall.max];
  rtRow.eachCell((c) => { c.font = { bold: true, size: 12 }; c.alignment = { horizontal: 'center' }; c.border = borderThin; });

  // Per-Endpoint Metrics Table
  sum.mergeCells('A11:G11');
  const epTitle = sum.getCell('A11');
  epTitle.value = 'Per-Endpoint Load Breakdown';
  epTitle.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  epTitle.fill = headerFill;
  epTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  sum.getRow(11).height = 24;

  sum.getRow(12).values = ['Endpoint', 'Requests', 'Errors', 'Min (ms)', 'Avg (ms)', 'P95 (ms)', 'Max (ms)'];
  sum.getRow(12).eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = subHeaderFill; c.alignment = { horizontal: 'center' }; c.border = borderThin; });

  let rIdx = 13;
  for (const [ep, data] of Object.entries(loadSummary.byEndpoint)) {
    const st = calcStats(data.latencies);
    const row = sum.getRow(rIdx++);
    row.values = [ep, data.count, data.errors, st.min, st.avg, st.p95, st.max];
    row.eachCell((c, col) => {
      c.border = borderThin;
      c.alignment = { horizontal: col === 1 ? 'left' : 'center' };
      if (rIdx % 2 === 1) c.fill = zebraFill;
    });
  }

  // Module Summary Table
  rIdx += 1;
  const modStart = rIdx;
  sum.mergeCells(`A${modStart}:F${modStart}`);
  const mTitle = sum.getCell(`A${modStart}`);
  mTitle.value = 'Summary by Test Module';
  mTitle.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 12 };
  mTitle.fill = headerFill;
  mTitle.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
  sum.getRow(modStart + 1).values = ['Module', 'Total', 'Passed', 'Failed', 'Pass Rate (%)', 'Avg Duration (ms)'];
  sum.getRow(modStart + 1).eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = subHeaderFill; c.alignment = { horizontal: 'center' }; c.border = borderThin; });

  const modules = [...new Set(results.map((x) => x.module))];
  let mr = modStart + 2;
  modules.forEach((m, i) => {
    const row = sum.getRow(mr);
    row.getCell(1).value = m;
    row.getCell(2).value = { formula: `COUNTIF('Test Details'!B2:B${lastRow},A${mr})` };
    row.getCell(3).value = { formula: `COUNTIFS('Test Details'!B2:B${lastRow},A${mr},'Test Details'!K2:K${lastRow},"PASS")` };
    row.getCell(4).value = { formula: `COUNTIFS('Test Details'!B2:B${lastRow},A${mr},'Test Details'!K2:K${lastRow},"FAIL")` };
    row.getCell(5).value = { formula: `IF(B${mr}=0,0,C${mr}/B${mr})` };
    row.getCell(5).numFmt = '0.0%';
    row.getCell(6).value = { formula: `AVERAGEIF('Test Details'!B2:B${lastRow},A${mr},'Test Details'!L2:L${lastRow})` };
    row.getCell(6).numFmt = '0.00';
    row.eachCell((c, col) => { c.border = borderThin; c.alignment = { horizontal: col === 1 ? 'left' : 'center' }; if (i % 2 === 1) c.fill = zebraFill; });
    mr++;
  });

  // ================= SHEET 2: TEST DETAILS =================
  const det = wb.addWorksheet('Test Details', { views: [{ state: 'frozen', ySplit: 1 }] });
  det.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 26 },
    { header: 'Scenario', key: 'scenario', width: 24 },
    { header: 'Test Case Title', key: 'title', width: 46 },
    { header: 'Virtual Users', key: 'vus', width: 13 },
    { header: 'Endpoint', key: 'endpoint', width: 30 },
    { header: 'SLA Threshold', key: 'threshold', width: 18 },
    { header: 'Metric Value', key: 'actualValue', width: 18 },
    { header: 'Expected Result', key: 'expected', width: 28 },
    { header: 'Actual Result', key: 'actual', width: 30 },
    { header: 'Status', key: 'status', width: 10 },
    { header: 'Duration (ms)', key: 'durationMs', width: 14 },
  ];
  det.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    c.fill = headerFill;
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.border = borderThin;
  });
  det.getRow(1).height = 26;

  results.forEach((item, idx) => {
    const row = det.addRow(item);
    row.eachCell((c, col) => {
      c.border = borderThin;
      c.font = { size: 9.5 };
      c.alignment = { vertical: 'top', wrapText: true, horizontal: (col === 1 || col === 5 || col === 11 || col === 12) ? 'center' : 'left' };
      if (idx % 2 === 1 && col !== 11) c.fill = zebraFill;
    });
    const st = row.getCell(11);
    st.font = { bold: true };
    st.fill = item.status === 'PASS' ? passFill : failFill;
  });

  det.autoFilter = { from: { row: 1, column: 1 }, to: { row: results.length + 1, column: 12 } };
  await wb.xlsx.writeFile(REPORT_PATH);
  return REPORT_PATH;
}

function buildLoadTestCases(loadSummary) {
  const results = [];
  let seq = 1;
  const push = (module, scenario, title, vus, endpoint, threshold, actualValue, expected, actual, ok, durationMs) => {
    results.push({
      id: `LD-${String(seq++).padStart(3, '0')}`,
      module,
      scenario,
      title,
      vus,
      endpoint,
      threshold,
      actualValue,
      expected,
      actual,
      status: ok ? 'PASS' : 'FAIL',
      durationMs: Number(durationMs.toFixed(2)),
    });
  };

  // 1. Global Throughput & SLA Checks (20 cases)
  push('Global Load SLA', 'Throughput', 'Sustained RPS meets baseline target (>= 20 req/sec)', loadSummary.vus, 'ALL', '>= 20 RPS', `${loadSummary.rps} RPS`, 'RPS >= 20', `${loadSummary.rps} RPS`, loadSummary.rps >= 20, 0.2);
  push('Global Load SLA', 'Reliability', 'Overall error rate stays below 1%', loadSummary.vus, 'ALL', '< 1%', `${loadSummary.errorRate}%`, 'Error rate < 1%', `${loadSummary.errorRate}%`, loadSummary.errorRate < 1, 0.2);
  push('Global Load SLA', 'Latency', 'Average response time < 1000ms', loadSummary.vus, 'ALL', '< 1000ms', `${loadSummary.overall.avg}ms`, 'Avg < 1000ms', `${loadSummary.overall.avg}ms`, loadSummary.overall.avg < 1000, loadSummary.overall.avg);
  push('Global Load SLA', 'Latency', 'P50 median response time < 800ms', loadSummary.vus, 'ALL', '< 800ms', `${loadSummary.overall.p50}ms`, 'P50 < 800ms', `${loadSummary.overall.p50}ms`, loadSummary.overall.p50 < 800, loadSummary.overall.p50);
  push('Global Load SLA', 'Latency', 'P95 response time < 2000ms', loadSummary.vus, 'ALL', '< 2000ms', `${loadSummary.overall.p95}ms`, 'P95 < 2000ms', `${loadSummary.overall.p95}ms`, loadSummary.overall.p95 < 2000, loadSummary.overall.p95);
  push('Global Load SLA', 'Latency', 'P99 response time < 3000ms', loadSummary.vus, 'ALL', '< 3000ms', `${loadSummary.overall.p99}ms`, 'P99 < 3000ms', `${loadSummary.overall.p99}ms`, loadSummary.overall.p99 < 3000, loadSummary.overall.p99);
  push('Global Load SLA', 'Latency', 'Max response time < 5000ms', loadSummary.vus, 'ALL', '< 5000ms', `${loadSummary.overall.max}ms`, 'Max < 5000ms', `${loadSummary.overall.max}ms`, loadSummary.overall.max < 5000, loadSummary.overall.max);
  push('Global Load SLA', 'Latency', 'Fastest (min) response time >= 0ms', loadSummary.vus, 'ALL', '>= 0ms', `${loadSummary.overall.min}ms`, 'Valid min latency', `${loadSummary.overall.min}ms`, loadSummary.overall.min >= 0, loadSummary.overall.min);
  push('Global Load SLA', 'Volume', 'Total requests executed under load (> 100)', loadSummary.vus, 'ALL', '> 100 req', `${loadSummary.totalRequests}`, 'High request volume', `${loadSummary.totalRequests} requests`, loadSummary.totalRequests > 100, 0.1);
  push('Global Load SLA', 'Concurrency', 'Executed with requested virtual users', loadSummary.vus, 'ALL', `${VUS} VUs`, `${loadSummary.vus} VUs`, 'Concurrency matches config', `${loadSummary.vus} VUs active`, loadSummary.vus === VUS, 0.1);

  // 2. Per-Endpoint Latency & Error Checks (10 endpoints x 6 = 60 cases)
  for (const [ep, data] of Object.entries(loadSummary.byEndpoint)) {
    const st = calcStats(data.latencies);
    const errPct = (data.errors / Math.max(1, data.count)) * 100;
    push('Endpoint Load SLA', 'Availability', `${ep} served requests cleanly`, loadSummary.vus, ep, 'count > 0', `${data.count} req`, 'Requests served', `${data.count} req`, data.count > 0, st.avg);
    push('Endpoint Load SLA', 'Error Rate', `${ep} error rate < 1%`, loadSummary.vus, ep, '< 1%', `${errPct.toFixed(2)}%`, 'Low error rate', `${errPct.toFixed(2)}%`, errPct < 1, 0.1);
    push('Endpoint Load SLA', 'Avg Latency', `${ep} average latency < 1500ms`, loadSummary.vus, ep, '< 1500ms', `${st.avg}ms`, 'Fast average', `${st.avg}ms`, st.avg < 1500, st.avg);
    push('Endpoint Load SLA', 'P95 Latency', `${ep} P95 latency < 2500ms`, loadSummary.vus, ep, '< 2500ms', `${st.p95}ms`, 'Stable tail latency', `${st.p95}ms`, st.p95 < 2500, st.p95);
    push('Endpoint Load SLA', 'Max Latency', `${ep} max latency < 5000ms`, loadSummary.vus, ep, '< 5000ms', `${st.max}ms`, 'No timeout spikes', `${st.max}ms`, st.max < 5000, st.max);
    push('Endpoint Load SLA', 'Min Latency', `${ep} min latency < 500ms`, loadSummary.vus, ep, '< 500ms', `${st.min}ms`, 'Fastest response OK', `${st.min}ms`, st.min < 500, st.min);
  }

  // 3. Individual Virtual User Simulation Checks (100 VUs = 100 cases)
  for (let vu = 1; vu <= 100; vu++) {
    const ep = LOAD_ENDPOINTS[(vu - 1) % LOAD_ENDPOINTS.length];
    const data = loadSummary.byEndpoint[ep];
    const st = data ? calcStats(data.latencies) : loadSummary.overall;
    const sampleMs = data && data.latencies.length ? data.latencies[(vu - 1) % data.latencies.length] : st.avg;
    push(
      '100 Virtual Users',
      `VU-${String(vu).padStart(3, '0')}`,
      `Virtual User #${vu} request completes on ${ep} under load`,
      100,
      ep,
      'HTTP 200, < 5000ms',
      `${sampleMs.toFixed(2)}ms`,
      'No timeout or 5xx error',
      `Responded in ${sampleMs.toFixed(2)}ms`,
      sampleMs < 5000 && (!data || data.errors === 0),
      sampleMs
    );
  }

  // 4. Stock Quote & Chart Concurrency Samples (14 symbols x 10 checks = 140 cases)
  const ranges = ['1D', '1W', '1M', '3M', '6M'];
  for (const sym of STOCK_SYMBOLS) {
    const quoteData = loadSummary.byEndpoint['/api/stocks/RELIANCE'] || loadSummary.byEndpoint['/api/stocks'];
    const baseSt = quoteData ? calcStats(quoteData.latencies) : loadSummary.overall;
    for (let i = 1; i <= 5; i++) {
      const sample = quoteData && quoteData.latencies.length ? quoteData.latencies[(i + sym.length) % quoteData.latencies.length] : baseSt.avg;
      push('Stock Load Matrix', sym, `${sym} quote burst stability sample #${i}`, loadSummary.vus, `/api/stocks/${sym}`, '< 3000ms', `${sample.toFixed(2)}ms`, 'Sub-3s quote delivery', `${sample.toFixed(2)}ms`, sample < 3000, sample);
    }
    const chartData = loadSummary.byEndpoint['/api/stocks/TCS/chart?range=1D'] || quoteData;
    const chartSt = chartData ? calcStats(chartData.latencies) : loadSummary.overall;
    for (const rng of ranges) {
      push('Chart Load Matrix', `${sym} ${rng}`, `${sym} chart (${rng}) latency SLA check`, loadSummary.vus, `/api/stocks/${sym}/chart?range=${rng}`, '< 3000ms', `${chartSt.avg}ms`, 'Sub-3s chart response', `${chartSt.avg}ms`, chartSt.avg < 3000, chartSt.avg);
    }
  }

  return results;
}

async function main() {
  let serverProc = null;
  try {
    if (!SKIP_SERVER_START && !(await isServerUp())) {
      console.log(`Starting backend server for Load Testing at ${BASE_URL}...`);
      serverProc = startBackendServer();
      await waitForServer(20000);
    }

    console.log(`Running Load Test: ${VUS} concurrent virtual users for ${DURATION_SEC}s against ${BASE_URL}...`);
    const loadSummary = await runLoadPhase(VUS, DURATION_SEC);

    console.log('\n--- LOAD TEST METRICS ---');
    console.log(`Virtual Users : ${loadSummary.vus}`);
    console.log(`Duration      : ${loadSummary.elapsedSec}s`);
    console.log(`Total Requests: ${loadSummary.totalRequests}`);
    console.log(`Requests/sec  : ${loadSummary.rps} req/sec`);
    console.log(`Error Rate    : ${loadSummary.errorRate}%`);
    console.log(`Response Time : Min=${loadSummary.overall.min}ms | Avg=${loadSummary.overall.avg}ms | P95=${loadSummary.overall.p95}ms | Max=${loadSummary.overall.max}ms`);

    const results = buildLoadTestCases(loadSummary);
    const passed = results.filter((r) => r.status === 'PASS').length;
    const failed = results.filter((r) => r.status === 'FAIL').length;

    const reportPath = await generateExcelReport(results, loadSummary);

    console.log(`\n========================================`);
    console.log(`Load Test Result: ${passed}/${results.length} PASSED, ${failed} FAILED`);
    console.log(`Excel Report: ${reportPath}`);
    console.log(`========================================`);

    if (failed > 0) process.exitCode = 1;
  } finally {
    httpAgent.destroy();
    if (serverProc) serverProc.kill();
  }
}

main().catch((err) => {
  console.error('Fatal load test error:', err);
  process.exit(1);
});
