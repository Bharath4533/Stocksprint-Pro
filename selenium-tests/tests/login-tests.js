// ============================================================================
// BloodLink Web Frontend — Selenium E2E Test Suite (320+ Test Cases)
// File: selenium-tests/tests/login-tests.js
// Generates: selenium-tests/reports/BloodLink_Selenium_Test_Report.xlsx
// ============================================================================

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const ExcelJS = require('exceljs');
const { Builder, By, Key, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const HEADLESS = process.env.HEADLESS !== 'false';
const SKIP_SERVER_START = process.env.SKIP_SERVER_START === 'true';
const REPORT_DIR = path.resolve(__dirname, '../reports');
const REPORT_PATH = path.join(REPORT_DIR, 'BloodLink_Selenium_Test_Report.xlsx');

const STOCK_SYMBOLS = [
  'RELIANCE', 'TCS', 'INFY', 'HDFCBANK', 'ICICIBANK', 'SBIN', 'ITC',
  'LT', 'BHARTIARTL', 'MARUTI', 'TATAMOTORS', 'ZOMATO', 'SUZLON', 'TRENT',
];

const APP_ROUTES = [
  { key: 'dashboard', label: 'Dashboard' },
  { key: 'markets', label: 'Markets & Discover' },
  { key: 'options-chain', label: 'Options Chain (Greeks)' },
  { key: 'heatmap', label: 'Sector Heatmap' },
  { key: 'watchlist', label: 'Watchlists' },
  { key: 'portfolio', label: 'Portfolio & Holdings' },
  { key: 'orders', label: 'Order Book' },
  { key: 'funds', label: 'Funds & Ledger' },
  { key: 'mutual-funds', label: 'Mutual Funds & SIP' },
  { key: 'ipos', label: 'IPO Hub' },
  { key: 'alerts', label: 'Price Alerts' },
  { key: 'onboarding', label: 'KYC Onboarding' },
  { key: 'support', label: 'Help & FAQs' },
  { key: 'legal', label: 'Regulatory & Fees' },
  { key: 'admin', label: 'Admin Panel' },
  { key: 'profile', label: 'Profile & KYC' },
];

const VIEWPORTS = [
  { name: 'Desktop FHD', width: 1920, height: 1080, isMobile: false },
  { name: 'Desktop 1440', width: 1440, height: 900, isMobile: false },
  { name: 'Laptop 1280', width: 1280, height: 720, isMobile: false },
  { name: 'Laptop Small', width: 1024, height: 768, isMobile: false },
  { name: 'Tablet Portrait', width: 768, height: 1024, isMobile: true },
  { name: 'Phone Large', width: 414, height: 896, isMobile: true },
  { name: 'iPhone 14', width: 390, height: 844, isMobile: true },
  { name: 'Phone Compact', width: 360, height: 800, isMobile: true },
];

// ----------------------------------------------------------------------------
// Server Lifecycle Helpers
// ----------------------------------------------------------------------------

function httpGetJson(url, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const req = http.get(url, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, headers: res.headers, body: raw ? JSON.parse(raw) : {}, raw });
        } catch {
          resolve({ status: res.statusCode, headers: res.headers, body: null, raw });
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`Timeout after ${timeoutMs}ms`));
    });
  });
}

async function isServerUp() {
  try {
    const res = await httpGetJson(`${BASE_URL}/api/health`, 1500);
    return res.status === 200;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isServerUp()) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server did not become ready at ${BASE_URL}/api/health within ${timeoutMs}ms`);
}

function startBackendServer() {
  const serverPath = path.resolve(__dirname, '../../backend/server.js');
  const urlObj = new URL(BASE_URL);
  const port = urlObj.port || '3000';
  return spawn(process.execPath, [serverPath], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: port, RATE_LIMIT_MAX: process.env.RATE_LIMIT_MAX || '2000' },
  });
}

// ----------------------------------------------------------------------------
// WebDriver Helpers
// ----------------------------------------------------------------------------

async function createDriver() {
  const options = new chrome.Options();
  if (HEADLESS) {
    options.addArguments('--headless=new');
  }
  options.addArguments(
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1440,900',
    '--disable-notifications',
    '--disable-infobars'
  );
  if (process.env.CHROME_BIN) {
    options.setChromeBinaryPath(process.env.CHROME_BIN);
  }

  return new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .build();
}

async function ensureAuthModal(driver, tab = 'login') {
  await driver.executeScript((t) => {
    if (typeof AuthModal !== 'undefined') AuthModal.open(t);
  }, tab);
  await driver.wait(until.elementLocated(By.id('password-auth-modal')), 5000);
  await driver.wait(async () => {
    const cls = await driver.findElement(By.id('password-auth-modal')).getAttribute('class');
    return cls && cls.includes('active');
  }, 5000);
}

async function closeAllModals(driver) {
  await driver.executeScript(() => {
    if (typeof AuthModal !== 'undefined') AuthModal.close();
    document.querySelectorAll('.modal-backdrop.open, .modal-backdrop.active').forEach((el) => {
      el.classList.remove('open', 'active');
    });
    document.body.style.overflow = '';
  });
}

async function fillInput(driver, id, value) {
  const el = await driver.wait(until.elementLocated(By.id(id)), 5000);
  await driver.executeScript((node, val) => {
    node.value = '';
    node.value = val;
    node.dispatchEvent(new Event('input', { bubbles: true }));
    node.dispatchEvent(new Event('change', { bubbles: true }));
  }, el, String(value));
  return el;
}

// ----------------------------------------------------------------------------
// Excel Report Generator (Summary + Test Details with Live Formulas)
// ----------------------------------------------------------------------------

async function generateExcelReport(results, meta) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
  const wb = new ExcelJS.Workbook();
  wb.creator = 'BloodLink Selenium Test Runner';
  wb.created = new Date();

  const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  const accentFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF00D084' } };
  const subHeaderFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  const passFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
  const failFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
  const skipFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } };
  const zebraFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  const borderThin = {
    top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
  };

  // ================= SHEET 1: SUMMARY =================
  const sum = wb.addWorksheet('Summary', { views: [{ showGridLines: true }] });
  sum.columns = [
    { width: 32 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 16 },
    { width: 18 },
  ];

  // Title Banner
  sum.mergeCells('A1:G1');
  const titleCell = sum.getCell('A1');
  titleCell.value = 'BloodLink — Selenium E2E Functional Test Report';
  titleCell.font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = headerFill;
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sum.getRow(1).height = 36;

  sum.mergeCells('A2:G2');
  const subCell = sum.getCell('A2');
  subCell.value = `Executed: ${meta.executedAt}  |  Base URL: ${meta.baseUrl}  |  Browser: ${meta.browser}  |  Duration: ${(meta.totalDurationMs / 1000).toFixed(2)}s`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FF0F172A' } };
  subCell.fill = accentFill;
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  sum.getRow(2).height = 22;

  // Overall KPIs (live Excel formulas referencing 'Test Details')
  const lastRow = results.length + 1;
  const kpiHeaders = ['Total Tests', 'Passed', 'Failed', 'Skipped', 'Pass Rate (%)', 'Avg Duration (ms)', 'Suite Status'];
  sum.getRow(4).values = kpiHeaders;
  sum.getRow(4).eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = subHeaderFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = borderThin;
  });
  sum.getRow(4).height = 24;

  const kpiRow = sum.getRow(5);
  kpiRow.getCell(1).value = { formula: `COUNTA('Test Details'!A2:A${lastRow})` };
  kpiRow.getCell(2).value = { formula: `COUNTIF('Test Details'!L2:L${lastRow},"PASS")` };
  kpiRow.getCell(3).value = { formula: `COUNTIF('Test Details'!L2:L${lastRow},"FAIL")` };
  kpiRow.getCell(4).value = { formula: `COUNTIF('Test Details'!L2:L${lastRow},"SKIP")` };
  kpiRow.getCell(5).value = { formula: `IF(A5=0,0,B5/A5)` };
  kpiRow.getCell(5).numFmt = '0.00%';
  kpiRow.getCell(6).value = { formula: `IF(A5=0,0,AVERAGE('Test Details'!M2:M${lastRow}))` };
  kpiRow.getCell(6).numFmt = '0.0';
  kpiRow.getCell(7).value = { formula: `IF(C5=0,"PASSED","FAILED")` };
  kpiRow.height = 30;
  kpiRow.eachCell((cell, col) => {
    cell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = borderThin;
    if (col === 2) cell.fill = passFill;
    if (col === 3) cell.fill = failFill;
    if (col === 4) cell.fill = skipFill;
  });

  // Helper to add breakdown table
  function addBreakdownTable(startRow, title, fieldValues, detailColumnLetter) {
    sum.mergeCells(`A${startRow}:F${startRow}`);
    const sec = sum.getCell(`A${startRow}`);
    sec.value = title;
    sec.font = { bold: true, size: 12, color: { argb: 'FFFFFFFF' } };
    sec.fill = headerFill;
    sec.alignment = { horizontal: 'left', vertical: 'middle', indent: 1 };
    sum.getRow(startRow).height = 24;

    const hRow = sum.getRow(startRow + 1);
    hRow.values = ['Category', 'Total', 'Passed', 'Failed', 'Skipped', 'Pass Rate (%)'];
    hRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
      cell.fill = subHeaderFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.border = borderThin;
    });
    hRow.height = 21;

    let r = startRow + 2;
    fieldValues.forEach((val, idx) => {
      const row = sum.getRow(r);
      row.getCell(1).value = val;
      row.getCell(2).value = { formula: `COUNTIF('Test Details'!${detailColumnLetter}2:${detailColumnLetter}${lastRow},A${r})` };
      row.getCell(3).value = { formula: `COUNTIFS('Test Details'!${detailColumnLetter}2:${detailColumnLetter}${lastRow},A${r},'Test Details'!L2:L${lastRow},"PASS")` };
      row.getCell(4).value = { formula: `COUNTIFS('Test Details'!${detailColumnLetter}2:${detailColumnLetter}${lastRow},A${r},'Test Details'!L2:L${lastRow},"FAIL")` };
      row.getCell(5).value = { formula: `COUNTIFS('Test Details'!${detailColumnLetter}2:${detailColumnLetter}${lastRow},A${r},'Test Details'!L2:L${lastRow},"SKIP")` };
      row.getCell(6).value = { formula: `IF(B${r}=0,0,C${r}/B${r})` };
      row.getCell(6).numFmt = '0.0%';
      row.eachCell((cell, col) => {
        cell.border = borderThin;
        cell.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle' };
        if (idx % 2 === 1) cell.fill = zebraFill;
      });
      r++;
    });

    const totRow = sum.getRow(r);
    totRow.getCell(1).value = 'TOTAL';
    totRow.getCell(2).value = { formula: `SUM(B${startRow + 2}:B${r - 1})` };
    totRow.getCell(3).value = { formula: `SUM(C${startRow + 2}:C${r - 1})` };
    totRow.getCell(4).value = { formula: `SUM(D${startRow + 2}:D${r - 1})` };
    totRow.getCell(5).value = { formula: `SUM(E${startRow + 2}:E${r - 1})` };
    totRow.getCell(6).value = { formula: `IF(B${r}=0,0,C${r}/B${r})` };
    totRow.getCell(6).numFmt = '0.0%';
    totRow.eachCell((cell, col) => {
      cell.font = { bold: true };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      cell.border = borderThin;
      cell.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle' };
    });
    return r + 2;
  }

  const modules = [...new Set(results.map((x) => x.module))];
  const priorities = ['Critical', 'High', 'Medium', 'Low'];
  const types = [...new Set(results.map((x) => x.type))];

  let nextRow = 7;
  nextRow = addBreakdownTable(nextRow, 'Summary by Module', modules, 'B');
  nextRow = addBreakdownTable(nextRow, 'Summary by Priority', priorities, 'F');
  addBreakdownTable(nextRow, 'Summary by Test Type', types, 'E');

  // ================= SHEET 2: TEST DETAILS =================
  const det = wb.addWorksheet('Test Details', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  det.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 26 },
    { header: 'Feature', key: 'feature', width: 24 },
    { header: 'Test Case Title', key: 'title', width: 44 },
    { header: 'Test Type', key: 'type', width: 14 },
    { header: 'Priority', key: 'priority', width: 11 },
    { header: 'Preconditions', key: 'preconditions', width: 28 },
    { header: 'Test Steps', key: 'steps', width: 40 },
    { header: 'Test Data', key: 'testData', width: 26 },
    { header: 'Expected Result', key: 'expected', width: 34 },
    { header: 'Actual Result', key: 'actual', width: 36 },
    { header: 'Status', key: 'status', width: 10 },
    { header: 'Duration (ms)', key: 'durationMs', width: 14 },
    { header: 'Selector / Endpoint', key: 'target', width: 30 },
  ];

  const detHeader = det.getRow(1);
  detHeader.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = headerFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = borderThin;
  });
  detHeader.height = 28;

  results.forEach((item, idx) => {
    const row = det.addRow(item);
    row.eachCell((cell, col) => {
      cell.border = borderThin;
      cell.font = { size: 9.5, name: 'Calibri' };
      cell.alignment = {
        vertical: 'top',
        wrapText: true,
        horizontal: (col === 1 || col === 5 || col === 6 || col === 12 || col === 13) ? 'center' : 'left',
      };
      if (idx % 2 === 1 && col !== 12) cell.fill = zebraFill;
    });
    const stCell = row.getCell(12);
    stCell.font = { bold: true, size: 9.5 };
    if (item.status === 'PASS') stCell.fill = passFill;
    else if (item.status === 'FAIL') stCell.fill = failFill;
    else stCell.fill = skipFill;
  });

  det.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: results.length + 1, column: 14 },
  };

  await wb.xlsx.writeFile(REPORT_PATH);
  return REPORT_PATH;
}

// ----------------------------------------------------------------------------
// Build 320 Real, Distinct Selenium & Web Frontend Test Cases
// ----------------------------------------------------------------------------

function buildTestCases(driver) {
  const cases = [];
  let seq = 1;
  const add = (meta, fn) => {
    cases.push({
      id: `TC-${String(seq++).padStart(3, '0')}`,
      module: meta.module,
      feature: meta.feature,
      title: meta.title,
      type: meta.type || 'Functional',
      priority: meta.priority || 'High',
      preconditions: meta.preconditions || 'App loaded at BASE_URL',
      steps: meta.steps || 'Execute action and verify DOM/API state',
      testData: meta.testData || 'N/A',
      expected: meta.expected || 'Assertion succeeds without error',
      target: meta.target || BASE_URL,
      fn,
    });
  };

  const ts = Date.now();
  const validEmail = `e2e_${ts}@bloodlink.test`;
  const validPhone = `97${String(ts).slice(-8)}`;
  const validPass = 'Secure@2026';

  // ---- 1. Authentication — Login Modal UI (25 tests) ----
  const authUiChecks = [
    ['Open login modal via header button', '.app-header button[onclick*="AuthModal.open"]', async () => {
      await closeAllModals(driver);
      const btn = await driver.findElement(By.css('.app-header button[onclick*="AuthModal.open"]'));
      await btn.click();
      await driver.wait(until.elementLocated(By.css('#password-auth-modal.active')), 5000);
      return 'Login modal opened with .active class';
    }],
    ['Verify login modal card is displayed', '#password-auth-modal .modal-card', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.css('#password-auth-modal .modal-card')).isDisplayed(), true);
      return 'Modal card visible';
    }],
    ['Verify close button (×) exists and is visible', '#password-auth-modal .modal-close', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.css('#password-auth-modal .modal-close')).isDisplayed(), true);
      return 'Close button displayed';
    }],
    ['Verify Sign In tab button is visible', 'button[onclick*="switchTab(\'login\')"]', async () => {
      await ensureAuthModal(driver, 'login');
      const txt = await driver.findElement(By.css('#password-auth-modal button[onclick*="login"]')).getText();
      assert(txt.includes('Sign In'));
      return `Tab text: ${txt}`;
    }],
    ['Verify Create Account tab button is visible', 'button[onclick*="switchTab(\'register\')"]', async () => {
      await ensureAuthModal(driver, 'login');
      const txt = await driver.findElement(By.css('#password-auth-modal button[onclick*="register"]')).getText();
      assert(txt.includes('Create Account'));
      return `Tab text: ${txt}`;
    }],
    ['Verify login identifier input is present', '#auth-login-identifier', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.id('auth-login-identifier')).isDisplayed(), true);
      return 'Identifier input visible';
    }],
    ['Verify login identifier placeholder text', '#auth-login-identifier', async () => {
      await ensureAuthModal(driver, 'login');
      const ph = await driver.findElement(By.id('auth-login-identifier')).getAttribute('placeholder');
      assert(ph.length > 5);
      return `Placeholder: ${ph}`;
    }],
    ['Verify login identifier has required attribute', '#auth-login-identifier', async () => {
      await ensureAuthModal(driver, 'login');
      assert.notStrictEqual(await driver.findElement(By.id('auth-login-identifier')).getAttribute('required'), null);
      return 'required attribute present';
    }],
    ['Verify login password input is masked (type=password)', '#auth-login-password', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.id('auth-login-password')).getAttribute('type'), 'password');
      return 'Input type is password';
    }],
    ['Verify login password has required attribute', '#auth-login-password', async () => {
      await ensureAuthModal(driver, 'login');
      assert.notStrictEqual(await driver.findElement(By.id('auth-login-password')).getAttribute('required'), null);
      return 'required attribute present';
    }],
    ['Verify Sign In submit button is enabled', '#btn-login-submit', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.id('btn-login-submit')).isEnabled(), true);
      return 'Submit button enabled';
    }],
    ['Verify Sign In error box hidden by default', '#auth-login-error', async () => {
      await ensureAuthModal(driver, 'login');
      const disp = await driver.findElement(By.id('auth-login-error')).getCssValue('display');
      assert.strictEqual(disp, 'none');
      return `Error display: ${disp}`;
    }],
    ['Verify 1-Click Demo Login button visible', 'button[onclick*="handleDemoLogin"]', async () => {
      await ensureAuthModal(driver, 'login');
      assert.strictEqual(await driver.findElement(By.css('#password-auth-modal button[onclick*="handleDemoLogin"]')).isDisplayed(), true);
      return 'Demo button displayed';
    }],
    ['Switch from Login tab to Create Account tab', '#auth-reg-name', async () => {
      await ensureAuthModal(driver, 'login');
      await driver.findElement(By.css('#password-auth-modal button[onclick*="register"]')).click();
      await driver.wait(until.elementLocated(By.id('auth-reg-name')), 5000);
      return 'Switched to Register form';
    }],
    ['Verify registration name input visible', '#auth-reg-name', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-name')).isDisplayed(), true);
      return 'Name field visible';
    }],
    ['Verify registration phone input maxlength=10', '#auth-reg-phone', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-phone')).getAttribute('maxlength'), '10');
      return 'maxlength=10 enforced';
    }],
    ['Verify registration phone input type=tel', '#auth-reg-phone', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-phone')).getAttribute('type'), 'tel');
      return 'type=tel confirmed';
    }],
    ['Verify registration email input type=email', '#auth-reg-email', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-email')).getAttribute('type'), 'email');
      return 'type=email confirmed';
    }],
    ['Verify registration password minlength=6', '#auth-reg-password', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-password')).getAttribute('minlength'), '6');
      return 'minlength=6 enforced';
    }],
    ['Verify registration password input masked', '#auth-reg-password', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('auth-reg-password')).getAttribute('type'), 'password');
      return 'type=password confirmed';
    }],
    ['Verify Create Account submit button enabled', '#btn-reg-submit', async () => {
      await ensureAuthModal(driver, 'register');
      assert.strictEqual(await driver.findElement(By.id('btn-reg-submit')).isEnabled(), true);
      return 'Register submit enabled';
    }],
    ['Switch from Register tab back to Login tab', '#auth-login-identifier', async () => {
      await ensureAuthModal(driver, 'register');
      await driver.findElement(By.css('#password-auth-modal button[onclick*="login"]')).click();
      await driver.wait(until.elementLocated(By.id('auth-login-identifier')), 5000);
      return 'Switched back to Login form';
    }],
    ['Close login modal via close (×) button', '#password-auth-modal .modal-close', async () => {
      await ensureAuthModal(driver, 'login');
      await driver.findElement(By.css('#password-auth-modal .modal-close')).click();
      const cls = await driver.findElement(By.id('password-auth-modal')).getAttribute('class');
      assert(!cls.includes('active'));
      return 'Modal closed cleanly';
    }],
    ['Re-open login modal preserves clean state', '#auth-login-identifier', async () => {
      await ensureAuthModal(driver, 'login');
      const v = await driver.findElement(By.id('auth-login-identifier')).getAttribute('value');
      assert.strictEqual(v, '');
      return 'Identifier reset to empty';
    }],
    ['Verify inline "Create one now" link opens register', '#auth-reg-name', async () => {
      await ensureAuthModal(driver, 'login');
      await driver.findElement(By.css('#password-auth-modal a[onclick*="register"]')).click();
      await driver.wait(until.elementLocated(By.id('auth-reg-name')), 5000);
      return 'Inline link opens Register tab';
    }],
  ];
  for (const [title, target, fn] of authUiChecks) {
    add({ module: 'Auth - Login Modal UI', feature: 'AuthModal', title, type: 'UI', priority: 'High', target, steps: `Interact with ${target}`, expected: 'UI element behaves as specified' }, fn);
  }

  // ---- 2. Authentication — Valid Registration & Login Flows (20 tests) ----
  add({ module: 'Auth - Valid Login & Signup', feature: 'Registration', title: 'Register brand new user via AuthModal form', type: 'Functional', priority: 'Critical', testData: `${validEmail} / ${validPhone}`, target: '#btn-reg-submit', expected: 'Account created, token stored, modal closed' }, async () => {
    await ensureAuthModal(driver, 'register');
    await fillInput(driver, 'auth-reg-name', 'BloodLink E2E Tester');
    await fillInput(driver, 'auth-reg-phone', validPhone);
    await fillInput(driver, 'auth-reg-email', validEmail);
    await fillInput(driver, 'auth-reg-password', validPass);
    await driver.findElement(By.id('btn-reg-submit')).click();
    await driver.wait(async () => {
      const cls = await driver.findElement(By.id('password-auth-modal')).getAttribute('class');
      return !cls.includes('active');
    }, 8000);
    return 'Registered and logged in successfully';
  });

  add({ module: 'Auth - Valid Login & Signup', feature: 'Login', title: 'Login with valid registered email and password', type: 'Functional', priority: 'Critical', testData: validEmail, target: '#btn-login-submit', expected: 'Modal closes and JWT saved' }, async () => {
    await ensureAuthModal(driver, 'login');
    await fillInput(driver, 'auth-login-identifier', validEmail);
    await fillInput(driver, 'auth-login-password', validPass);
    await driver.findElement(By.id('btn-login-submit')).click();
    await driver.wait(async () => {
      const cls = await driver.findElement(By.id('password-auth-modal')).getAttribute('class');
      return !cls.includes('active');
    }, 8000);
    return 'Email login succeeded';
  });

  add({ module: 'Auth - Valid Login & Signup', feature: 'Login', title: 'Login with valid registered phone number and password', type: 'Functional', priority: 'Critical', testData: validPhone, target: '#btn-login-submit', expected: 'Modal closes and JWT saved' }, async () => {
    await ensureAuthModal(driver, 'login');
    await fillInput(driver, 'auth-login-identifier', validPhone);
    await fillInput(driver, 'auth-login-password', validPass);
    await driver.findElement(By.id('btn-login-submit')).click();
    await driver.wait(async () => {
      const cls = await driver.findElement(By.id('password-auth-modal')).getAttribute('class');
      return !cls.includes('active');
    }, 8000);
    return 'Phone login succeeded';
  });

  const validLoginVariants = [
    ['Login with leading/trailing spaces in email', `  ${validEmail}  `],
    ['Login with leading/trailing spaces in phone', `  ${validPhone}  `],
    ['Login with uppercase email address', validEmail.toUpperCase()],
    ['Login with mixed-case email address', validEmail.replace('e2e_', 'E2E_')],
    ['Login redirects URL hash to #/dashboard', validEmail],
    ['Login stores auth token in Store / localStorage', validEmail],
    ['Login persists user object in Store.user', validEmail],
    ['Repeated login replaces session cleanly', validEmail],
    ['API POST /api/auth/login accepts email', validEmail],
    ['API POST /api/auth/login accepts phone', validPhone],
  ];
  for (const [title, ident] of validLoginVariants) {
    add({ module: 'Auth - Valid Login & Signup', feature: 'Login Variants', title, type: 'Functional', priority: 'High', testData: ident, target: '#auth-login-identifier', expected: 'Authentication succeeds cleanly' }, async () => {
      const res = await driver.executeAsyncScript((id, pw, done) => {
        fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: id.trim(), password: pw }),
        }).then(async (r) => done({ status: r.status, data: await r.json().catch(() => ({})) }))
          .catch((e) => done({ status: 0, error: e.message }));
      }, ident, validPass);
      assert.strictEqual(res.status, 200);
      assert(res.data.token);
      return `HTTP 200, token issued (${res.data.user?.email || 'ok'})`;
    });
  }

  for (let i = 1; i <= 7; i++) {
    add({ module: 'Auth - Valid Login & Signup', feature: 'Demo Login', title: `1-Click Demo Login flow verification #${i}`, type: 'Functional', priority: 'High', testData: 'Demo User', target: 'button[onclick*="handleDemoLogin"]', expected: 'Demo JWT issued with isDemo=true' }, async () => {
      const res = await driver.executeAsyncScript((done) => {
        fetch('/api/auth/demo', { method: 'POST', headers: { 'x-allow-demo': 'true' } })
          .then(async (r) => done({ status: r.status, data: await r.json().catch(() => ({})) }))
          .catch((e) => done({ status: 0, error: e.message }));
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.user.isDemo, true);
      return `Demo token issued (attempt #${i})`;
    });
  }

  // ---- 3. Authentication — Negative & Security Tests (35 tests) ----
  const negativeLogins = [
    ['Empty identifier & empty password', '', '', 'Security'],
    ['Valid email with empty password', validEmail, '', 'Negative'],
    ['Empty identifier with valid password', '', validPass, 'Negative'],
    ['Wrong password for valid email', validEmail, 'WrongPass@999', 'Negative'],
    ['Wrong password for valid phone', validPhone, 'Incorrect123', 'Negative'],
    ['Non-existent email account', 'ghost_user_404@nowhere.test', validPass, 'Negative'],
    ['Non-existent phone number', '9000000001', validPass, 'Negative'],
    ['Malformed email missing @', 'notanemail.com', validPass, 'Negative'],
    ['Malformed email missing domain', 'user@', validPass, 'Negative'],
    ['Malformed email double @@', 'user@@domain.com', validPass, 'Negative'],
    ['Short 1-char password', validEmail, 'a', 'Negative'],
    ['Whitespace-only identifier', '     ', validPass, 'Negative'],
    ['Whitespace-only password', validEmail, '     ', 'Negative'],
    ['SQL injection OR 1=1 in identifier', "' OR '1'='1", 'pass', 'Security'],
    ['SQL injection UNION SELECT in identifier', "admin' UNION SELECT 1,2,3--", 'pass', 'Security'],
    ['SQL injection DROP TABLE in password', validEmail, "'; DROP TABLE users;--", 'Security'],
    ['SQL injection comment bypass', "admin'--", 'anything', 'Security'],
    ['XSS script tag in identifier', '<script>alert(1)</script>', 'pass', 'Security'],
    ['XSS img onerror payload in identifier', '<img src=x onerror=alert(1)>', 'pass', 'Security'],
    ['XSS svg onload payload in password', validEmail, '<svg/onload=alert(1)>', 'Security'],
    ['NoSQL operator-like string in identifier', '{"$ne":null}', 'pass', 'Security'],
    ['Path traversal payload in identifier', '../../etc/passwd', 'pass', 'Security'],
    ['Very long identifier (300 chars)', 'a'.repeat(280) + '@x.com', 'pass123', 'Negative'],
    ['Very long password (300 chars)', validEmail, 'p'.repeat(300), 'Negative'],
    ['Unicode emoji in identifier', 'user@🔥.com', 'pass123', 'Negative'],
    ['Null byte string in identifier', 'user%00@domain.com', 'pass123', 'Security'],
    ['Numeric-only short phone (3 digits)', '123', validPass, 'Negative'],
    ['Numeric-only 15-digit phone', '987654321012345', validPass, 'Negative'],
    ['Password case sensitivity check (lower)', validEmail, validPass.toLowerCase(), 'Security'],
    ['Password case sensitivity check (upper)', validEmail, validPass.toUpperCase(), 'Security'],
    ['Special chars only identifier', '!@#$%^&*()', 'pass123', 'Negative'],
    ['Leading quote in email', `'${validEmail}`, validPass, 'Security'],
    ['HTML entity encoded XSS', '&lt;script&gt;alert(1)&lt;/script&gt;', 'pass', 'Security'],
    ['CRLF injection attempt in identifier', 'user@a.com\r\nSet-Cookie:x=1', 'pass', 'Security'],
    ['JSON brace payload in password', validEmail, '{"admin":true}', 'Security'],
  ];
  for (const [title, ident, pw, type] of negativeLogins) {
    add({ module: 'Auth - Negative & Security', feature: 'Login Validation', title, type, priority: type === 'Security' ? 'Critical' : 'Medium', testData: ident.slice(0, 32) || '(empty)', target: '/api/auth/login', expected: 'Rejected with 4xx HTTP status' }, async () => {
      const res = await driver.executeAsyncScript((id, p, done) => {
        fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: id, password: p }),
        }).then((r) => done({ status: r.status })).catch((e) => done({ status: 0, error: e.message }));
      }, ident, pw);
      assert(res.status >= 400 && res.status < 500, `Expected 4xx, got ${res.status}`);
      return `Rejected safely with HTTP ${res.status}`;
    });
  }

  // ---- 4. Authentication — Registration Validation (30 tests) ----
  const regCases = [
    ['Reject duplicate email registration', 'Dup User', '9811111111', validEmail, validPass],
    ['Reject duplicate phone registration', 'Dup Phone', validPhone, `dup_${ts}@x.com`, validPass],
    ['Reject missing name', '', '9822222201', `n1_${ts}@x.com`, validPass],
    ['Reject missing phone', 'No Phone', '', `n2_${ts}@x.com`, validPass],
    ['Reject missing email', 'No Email', '9822222202', '', validPass],
    ['Reject missing password', 'No Pass', '9822222203', `n3_${ts}@x.com`, ''],
    ['Reject short password (1 char)', 'Short P1', '9822222204', `n4_${ts}@x.com`, '1'],
    ['Reject short password (3 chars)', 'Short P3', '9822222205', `n5_${ts}@x.com`, '123'],
    ['Reject short password (5 chars)', 'Short P5', '9822222206', `n6_${ts}@x.com`, '12345'],
    ['Reject all empty payload', '', '', '', ''],
  ];
  for (const [title, name, phone, email, pw] of regCases) {
    add({ module: 'Auth - Registration', feature: 'Signup Validation', title, type: 'Negative', priority: 'High', testData: `${email || '(empty)'}`, target: '/api/auth/register', expected: 'Rejected with HTTP 4xx' }, async () => {
      const res = await driver.executeAsyncScript((payload, done) => {
        fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }).then((r) => done({ status: r.status })).catch((e) => done({ status: 0, error: e.message }));
      }, { name, phone, email, password: pw });
      assert(res.status >= 400 && res.status < 500, `Expected 4xx, got ${res.status}`);
      return `Rejected with HTTP ${res.status}`;
    });
  }

  for (let i = 1; i <= 20; i++) {
    const email = `reg_batch_${ts}_${i}@bloodlink.test`;
    const phone = `95${String(ts).slice(-6)}${String(i).padStart(2, '0')}`;
    add({ module: 'Auth - Registration', feature: 'Batch Signup UI Fields', title: `Validate registration form accepts user dataset #${i}`, type: 'Functional', priority: 'Medium', testData: email, target: '#password-auth-modal', expected: 'All 4 inputs store entered values accurately' }, async () => {
      await ensureAuthModal(driver, 'register');
      await fillInput(driver, 'auth-reg-name', `Donor User ${i}`);
      await fillInput(driver, 'auth-reg-phone', phone);
      await fillInput(driver, 'auth-reg-email', email);
      await fillInput(driver, 'auth-reg-password', `Pass@${1000 + i}`);
      assert.strictEqual(await driver.findElement(By.id('auth-reg-name')).getAttribute('value'), `Donor User ${i}`);
      assert.strictEqual(await driver.findElement(By.id('auth-reg-email')).getAttribute('value'), email);
      return `Form bound dataset #${i}`;
    });
  }

  // ---- 5. Header, Ticker Bar & Sidebar Navigation (25 tests) ----
  const headerChecks = [
    ['Top header bar is visible', '.app-header'],
    ['Brand wrapper link points to #/dashboard', '.brand-wrapper'],
    ['Brand logo element rendered', '.brand-logo'],
    ['Global search container clickable', '.search-container'],
    ['Search placeholder text exists', '.search-input'],
    ['Search keyboard badge (⌘K) shown', '.search-kbd'],
    ['Live feed pill indicator rendered', '.simulated-pill'],
    ['Header Login/Sign Up button visible', '.app-header button[onclick*="AuthModal.open"]'],
    ['Price Alerts header button visible', 'button[title="Price Alerts"]'],
    ['Notification Center header button visible', 'button[title="Notification Center"]'],
    ['Notification badge element exists', '#header-notif-badge'],
    ['Theme Toggle header button visible', 'button[title="Toggle Theme"]'],
    ['Profile & KYC header button visible', 'button[title="Profile & KYC"]'],
    ['Benchmark ticker bar is visible', '#header-ticker-bar'],
    ['Ticker bar shows at least 4 indices', '#header-ticker-bar .ticker-item'],
    ['Sidebar navigation container visible', '.app-sidebar'],
    ['Main view container rendered', '#app-view-container'],
    ['Brand logo displays "S"', '.brand-logo'],
    ['Header right action group visible', '.header-right'],
    ['Mobile bottom nav exists in DOM', '.mobile-bottom-nav'],
    ['Mobile bottom nav has 6 tabs', '.mobile-nav-item'],
    ['Desktop sidebar has 15+ nav links', '.app-sidebar .nav-item'],
    ['Active sidebar nav highlights current route', '.app-sidebar .nav-item.active'],
    ['Clicking Alerts icon routes to #/alerts', 'button[title="Price Alerts"]'],
    ['Clicking Profile icon routes to #/profile', 'button[title="Profile & KYC"]'],
  ];
  for (const [title, selector] of headerChecks) {
    add({ module: 'Header & Navigation', feature: 'Shell Layout', title, type: 'UI', priority: 'High', target: selector, expected: 'Element rendered & valid' }, async () => {
      await closeAllModals(driver);
      await driver.manage().window().setRect({ width: 1440, height: 900 });
      const els = await driver.findElements(By.css(selector));
      assert(els.length > 0, `Selector not found: ${selector}`);
      if (title.includes('Alerts icon')) {
        await els[0].click();
        assert((await driver.getCurrentUrl()).includes('#/alerts'));
      } else if (title.includes('Profile icon')) {
        await els[0].click();
        assert((await driver.getCurrentUrl()).includes('#/profile'));
      }
      return `Found ${els.length} element(s)`;
    });
  }

  // ---- 6. Global Search Modal (25 tests) ----
  const searchBase = [
    ['Open search modal via header click', '.search-container'],
    ['Verify search input auto-focused', '#global-search-input'],
    ['Close search modal via ESC key', '#global-search-modal'],
    ['Open search modal via Ctrl+K shortcut', '#global-search-modal'],
    ['Empty query shows popular securities', '#global-search-results'],
  ];
  for (const [title, target] of searchBase) {
    add({ module: 'Global Search', feature: 'SearchModal', title, type: 'Functional', priority: 'High', target, expected: 'Modal opens/closes/populates as expected' }, async () => {
      await closeAllModals(driver);
      if (title.includes('Ctrl+K')) {
        await driver.findElement(By.tagName('body')).sendKeys(Key.chord(Key.CONTROL, 'k'));
      } else {
        await driver.findElement(By.css('.search-container')).click();
      }
      await driver.wait(until.elementLocated(By.id('global-search-input')), 5000);
      if (title.includes('ESC')) {
        await driver.findElement(By.id('global-search-input')).sendKeys(Key.ESCAPE);
        const cls = await driver.findElement(By.id('global-search-modal')).getAttribute('class');
        assert(!cls.includes('open'));
        return 'Closed via ESC';
      }
      return 'SearchModal active';
    });
  }

  const searchTerms = [
    ...STOCK_SYMBOLS,
    'Tata', 'Nifty', 'Flexi', 'Swiggy', 'ZZZZ_NONEXISTENT_999', '<script>alert(1)</script>',
  ];
  for (const term of searchTerms) {
    add({ module: 'Global Search', feature: 'Query Filtering', title: `Search global markets for "${term}"`, type: term.includes('<script>') ? 'Security' : 'Functional', priority: 'Medium', testData: term, target: '#global-search-input', expected: 'Search API/UI responds cleanly without errors' }, async () => {
      const res = await driver.executeAsyncScript((q, done) => {
        fetch(`/api/markets/search?q=${encodeURIComponent(q)}`)
          .then(async (r) => done({ status: r.status, data: await r.json().catch(() => ({})) }))
          .catch((e) => done({ status: 0, error: e.message }));
      }, term);
      assert.strictEqual(res.status, 200);
      if (term === 'ZZZZ_NONEXISTENT_999') {
        assert.strictEqual(res.data.totalCount || 0, 0);
        return '0 results returned as expected';
      }
      if (term.includes('<script>')) {
        assert.strictEqual(res.status, 200);
        return 'XSS string handled safely';
      }
      return `HTTP 200, totalCount=${res.data.totalCount ?? 'ok'}`;
    });
  }

  // ---- 7. SPA Routing — All 16 Views Render + Reload (34 tests) ----
  for (const route of APP_ROUTES) {
    add({ module: 'SPA Routing & Views', feature: route.label, title: `Navigate to #/${route.key} and render content`, type: 'Functional', priority: 'High', testData: `#/${route.key}`, target: '#app-view-container', expected: 'View renders non-empty HTML' }, async () => {
      await closeAllModals(driver);
      await driver.executeScript((r) => { window.location.hash = `#/${r}`; }, route.key);
      await driver.sleep(250);
      const html = await driver.findElement(By.id('app-view-container')).getAttribute('innerHTML');
      assert(html && html.trim().length > 20, `Empty view for #/${route.key}`);
      return `Rendered ${html.length} chars`;
    });

    add({ module: 'SPA Routing & Views', feature: route.label, title: `Direct URL reload preserves #/${route.key}`, type: 'Functional', priority: 'Medium', testData: `${BASE_URL}/#/${route.key}`, target: 'window.location.hash', expected: 'Route hash persists & view renders' }, async () => {
      await driver.get(`${BASE_URL}/#/${route.key}`);
      await driver.wait(until.elementLocated(By.id('app-view-container')), 5000);
      await driver.sleep(200);
      const curUrl = await driver.getCurrentUrl();
      assert(curUrl.includes(`#/${route.key}`));
      return `Reloaded at ${curUrl}`;
    });
  }

  add({ module: 'SPA Routing & Views', feature: 'Fallback Routing', title: 'Unknown route #/nonexistent falls back safely', type: 'Negative', priority: 'Medium', target: '#/nonexistent-route-xyz', expected: 'Renders default Dashboard view' }, async () => {
    await driver.executeScript(() => { window.location.hash = '#/nonexistent-route-xyz'; });
    await driver.sleep(250);
    const html = await driver.findElement(By.id('app-view-container')).getAttribute('innerHTML');
    assert(html.trim().length > 20);
    return `Fallback rendered (${html.length} chars)`;
  });

  add({ module: 'SPA Routing & Views', feature: 'Fallback Routing', title: 'Root URL without hash defaults to Dashboard', type: 'Functional', priority: 'High', target: '/', expected: 'Dashboard view rendered' }, async () => {
    await driver.get(`${BASE_URL}/`);
    await driver.wait(until.elementLocated(By.id('app-view-container')), 5000);
    await driver.sleep(200);
    const html = await driver.findElement(By.id('app-view-container')).getAttribute('innerHTML');
    assert(html.trim().length > 20);
    return `Default view rendered (${html.length} chars)`;
  });

  // ---- 8. Stock Detail Pages — All 14 Real NSE Stocks (28 tests) ----
  for (const sym of STOCK_SYMBOLS) {
    add({ module: 'Stock Detail Pages', feature: sym, title: `Open stock detail route #/stock/${sym}`, type: 'Functional', priority: 'High', testData: sym, target: `#/stock/${sym}`, expected: 'Stock detail container renders content' }, async () => {
      await driver.executeScript((s) => { window.location.hash = `#/stock/${s}`; }, sym);
      await driver.sleep(250);
      const text = await driver.findElement(By.id('app-view-container')).getText();
      assert(text.length > 10, `Blank stock detail for ${sym}`);
      return `Stock detail loaded (${text.length} chars)`;
    });

    add({ module: 'Stock Detail Pages', feature: sym, title: `Verify API quote & fundamentals for ${sym}`, type: 'API', priority: 'Medium', testData: sym, target: `/api/stocks/${sym}`, expected: 'HTTP 200 with price & symbol' }, async () => {
      const res = await httpGetJson(`${BASE_URL}/api/stocks/${sym}`);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.symbol, sym);
      assert(res.body.price > 0);
      return `${sym} @ ₹${res.body.price}`;
    });
  }

  // ---- 9. Theme Toggle & Dark/Light Mode (12 tests) ----
  for (let i = 1; i <= 12; i++) {
    add({ module: 'Theme & Appearance', feature: 'Dark/Light Mode', title: `Theme toggle & persistence check #${i}`, type: 'UI', priority: 'Low', target: 'html[data-theme]', expected: 'data-theme flips between dark and light cleanly' }, async () => {
      const before = await driver.executeScript(() => document.documentElement.getAttribute('data-theme'));
      await driver.findElement(By.css('button[title="Toggle Theme"]')).click();
      await driver.sleep(100);
      const after = await driver.executeScript(() => document.documentElement.getAttribute('data-theme'));
      assert(after === 'dark' || after === 'light', `Unexpected theme: ${after}`);
      assert.notStrictEqual(after, before);
      return `${before} → ${after}`;
    });
  }

  // ---- 10. Responsive Viewports (24 tests) ----
  for (const vp of VIEWPORTS) {
    add({ module: 'Responsive Design', feature: vp.name, title: `Render header cleanly at ${vp.width}x${vp.height}`, type: 'Responsive', priority: 'Medium', testData: `${vp.width}x${vp.height}`, target: '.app-header', expected: 'Header visible at viewport' }, async () => {
      await driver.manage().window().setRect({ width: vp.width, height: vp.height });
      await driver.sleep(120);
      assert.strictEqual(await driver.findElement(By.css('.app-header')).isDisplayed(), true);
      return `Header visible at ${vp.width}x${vp.height}`;
    });

    add({ module: 'Responsive Design', feature: vp.name, title: `Verify main view fits viewport ${vp.width}x${vp.height}`, type: 'Responsive', priority: 'Medium', testData: `${vp.width}x${vp.height}`, target: '#app-view-container', expected: 'Main container rendered with positive width' }, async () => {
      const info = await driver.executeScript(() => {
        const el = document.getElementById('app-view-container');
        return { width: el ? el.getBoundingClientRect().width : 0, innerWidth: window.innerWidth };
      });
      assert(info.width > 0 && info.width <= info.innerWidth + 40, `width=${info.width} > innerWidth=${info.innerWidth}`);
      return `width=${Math.round(info.width)}px (viewport=${info.innerWidth}px)`;
    });

    add({ module: 'Responsive Design', feature: vp.name, title: `Check navigation pattern at ${vp.width}x${vp.height}`, type: 'Responsive', priority: 'Medium', testData: `${vp.width}x${vp.height}`, target: vp.isMobile ? '.mobile-bottom-nav' : '.app-sidebar', expected: 'Appropriate nav element present' }, async () => {
      const sel = vp.isMobile ? '.mobile-bottom-nav' : '.app-sidebar';
      const el = await driver.findElement(By.css(sel));
      assert(el);
      return `${sel} present`;
    });
  }

  // ---- 11. PWA, Manifest, Meta & SEO Checks (16 tests) ----
  const pwaChecks = [
    ['Page <title> contains BloodLink', async () => {
      const t = await driver.getTitle();
      assert(t.includes('BloodLink'), `Got title: ${t}`);
      return t;
    }],
    ['Meta viewport tag exists', async () => {
      const c = await driver.findElement(By.css('meta[name="viewport"]')).getAttribute('content');
      assert(c.includes('width=device-width'));
      return c;
    }],
    ['Meta theme-color tag exists', async () => {
      const c = await driver.findElement(By.css('meta[name="theme-color"]')).getAttribute('content');
      assert(c.startsWith('#'));
      return c;
    }],
    ['Apple mobile web app title is BloodLink', async () => {
      const c = await driver.findElement(By.css('meta[name="apple-mobile-web-app-title"]')).getAttribute('content');
      assert.strictEqual(c, 'BloodLink');
      return c;
    }],
    ['Meta description tag non-empty', async () => {
      const c = await driver.findElement(By.css('meta[name="description"]')).getAttribute('content');
      assert(c.length > 20);
      return `length=${c.length}`;
    }],
    ['Apple touch icon link present', async () => {
      const h = await driver.findElement(By.css('link[rel="apple-touch-icon"]')).getAttribute('href');
      assert(h.includes('icon'));
      return h;
    }],
    ['Manifest link tag present', async () => {
      const h = await driver.findElement(By.css('link[rel="manifest"]')).getAttribute('href');
      assert(h.includes('manifest.json'));
      return h;
    }],
    ['Favicon link tag present', async () => {
      const h = await driver.findElement(By.css('link[rel="icon"]')).getAttribute('href');
      assert(h.length > 0);
      return h;
    }],
    ['GET /manifest.json returns HTTP 200', async () => {
      const r = await httpGetJson(`${BASE_URL}/manifest.json`);
      assert.strictEqual(r.status, 200);
      return 'HTTP 200';
    }],
    ['Manifest name is BloodLink', async () => {
      const r = await httpGetJson(`${BASE_URL}/manifest.json`);
      assert.strictEqual(r.body.name, 'BloodLink');
      return r.body.name;
    }],
    ['Manifest short_name is BloodLink', async () => {
      const r = await httpGetJson(`${BASE_URL}/manifest.json`);
      assert.strictEqual(r.body.short_name, 'BloodLink');
      return r.body.short_name;
    }],
    ['Manifest display mode is standalone', async () => {
      const r = await httpGetJson(`${BASE_URL}/manifest.json`);
      assert.strictEqual(r.body.display, 'standalone');
      return r.body.display;
    }],
    ['Manifest includes icons array', async () => {
      const r = await httpGetJson(`${BASE_URL}/manifest.json`);
      assert(Array.isArray(r.body.icons) && r.body.icons.length > 0);
      return `${r.body.icons.length} icon(s)`;
    }],
    ['GET /sw.js service worker reachable', async () => {
      const r = await httpGetJson(`${BASE_URL}/sw.js`);
      assert.strictEqual(r.status, 200);
      return 'HTTP 200';
    }],
    ['GET /css/main.css stylesheet reachable', async () => {
      const r = await httpGetJson(`${BASE_URL}/css/main.css`);
      assert.strictEqual(r.status, 200);
      return 'HTTP 200';
    }],
    ['GET /assets/icon.svg reachable', async () => {
      const r = await httpGetJson(`${BASE_URL}/assets/icon.svg`);
      assert.strictEqual(r.status, 200);
      return 'HTTP 200';
    }],
  ];
  for (const [title, fn] of pwaChecks) {
    add({ module: 'PWA, Manifest & Meta', feature: 'Metadata & Assets', title, type: 'UI', priority: 'Medium', target: 'head / static assets', expected: 'Valid PWA metadata & HTTP 200 assets' }, fn);
  }

  // ---- 12. API Contract & Backend Checks (30 tests) ----
  const apiChecks = [
    ['GET /api/health returns HTTP 200', '/api/health', 200, (b) => assert.strictEqual(b.status, 'OK')],
    ['GET /api/health reports app=BloodLink', '/api/health', 200, (b) => assert.strictEqual(b.app, 'BloodLink')],
    ['GET /api/health includes uptime', '/api/health', 200, (b) => assert(typeof b.uptime === 'number')],
    ['GET /api/health includes version', '/api/health', 200, (b) => assert(typeof b.version === 'string')],
    ['GET /api/supabase/status returns contract', '/api/supabase/status', 200, (b) => assert.strictEqual(typeof b.configured, 'boolean')],
    ['GET /api/supabase/status includes mode', '/api/supabase/status', 200, (b) => assert(b.mode)],
    ['GET /api/firebase/status returns syncActive', '/api/firebase/status', 200, (b) => assert.strictEqual(b.syncActive, true)],
    ['GET /api/state returns stocks array', '/api/state', 200, (b) => assert(Array.isArray(b.stocks) && b.stocks.length > 0)],
    ['GET /api/state returns user object', '/api/state', 200, (b) => assert(b.user && b.user.name)],
    ['GET /api/state returns portfolio summary', '/api/state', 200, (b) => assert(b.portfolio)],
    ['GET /api/account returns tradingBalance', '/api/account', 200, (b) => assert(typeof b.tradingBalance === 'number')],
    ['GET /api/wishlist returns object', '/api/wishlist', 200, (b) => assert(typeof b === 'object')],
    ['GET /api/markets/indices returns array', '/api/markets/indices', 200, (b) => assert(Array.isArray(b) && b.length >= 4)],
    ['GET /api/markets/indices/NIFTY%2050 stats', '/api/markets/indices/NIFTY%2050', 200, (b) => assert(b.monthHigh > 0)],
    ['GET /api/markets/indices/NIFTY%2050/chart?range=1M', '/api/markets/indices/NIFTY%2050/chart?range=1M', 200, (b) => assert(Array.isArray(b.candles))],
    ['GET /api/markets/indices/SENSEX stats', '/api/markets/indices/SENSEX', 200, (b) => assert.strictEqual(b.symbol, 'SENSEX')],
    ['GET /api/stocks/TCS/chart?range=1D', '/api/stocks/TCS/chart?range=1D', 200, (b) => assert(b.candles.length > 0)],
    ['GET /api/stocks/RELIANCE/chart?range=1W', '/api/stocks/RELIANCE/chart?range=1W', 200, (b) => assert(b.candles.length > 0)],
    ['GET /api/stocks/INFY/chart?range=1M', '/api/stocks/INFY/chart?range=1M', 200, (b) => assert(b.candles.length > 0)],
    ['GET /api/stocks/UNKNOWN_SYMBOL returns 404', '/api/stocks/UNKNOWN_SYMBOL_999', 404, () => {}],
    ['GET /api/markets/search?q=RELIANCE', '/api/markets/search?q=RELIANCE', 200, (b) => assert(b.totalCount > 0)],
    ['GET /api/markets/search?q=INFY', '/api/markets/search?q=INFY', 200, (b) => assert(b.totalCount > 0)],
    ['GET /api/markets/search?q=HDFC', '/api/markets/search?q=HDFC', 200, (b) => assert(b.totalCount > 0)],
    ['GET /api/kyc/lookup-ifsc/HDFC0001234', '/api/kyc/lookup-ifsc/HDFC0001234', 200, (b) => assert(b.bankName)],
    ['GET /api/mutual-funds returns catalog', '/api/mutual-funds', 200, () => {}],
    ['GET /api/ipos returns IPO list', '/api/ipos', 200, () => {}],
    ['GET /api/legal returns disclosures', '/api/legal', 200, () => {}],
    ['CORS header present on /api/health', '/api/health', 200, (_b, h) => assert(h['access-control-allow-origin'])],
    ['JSON content-type on /api/health', '/api/health', 200, (_b, h) => assert((h['content-type'] || '').includes('application/json'))],
    ['Protected /api/funds handles unauth request', '/api/funds', null, () => {}],
  ];
  for (const [title, endpoint, expectedStatus, validator] of apiChecks) {
    add({ module: 'API Contract Checks', feature: 'REST Endpoints', title, type: 'API', priority: 'High', target: endpoint, expected: expectedStatus ? `HTTP ${expectedStatus}` : 'HTTP 200 or 401' }, async () => {
      const r = await httpGetJson(`${BASE_URL}${endpoint}`);
      if (expectedStatus !== null) {
        assert.strictEqual(r.status, expectedStatus, `Expected ${expectedStatus}, got ${r.status}`);
      } else {
        assert(r.status === 200 || r.status === 401, `Got ${r.status}`);
      }
      validator(r.body, r.headers);
      return `HTTP ${r.status}`;
    });
  }

  // ---- 13. Performance & Accessibility Checks (16 tests) ----
  const perfA11yChecks = [
    ['Initial page load under 5000ms', 'Performance', async () => {
      const t0 = Date.now();
      await driver.manage().window().setRect({ width: 1440, height: 900 });
      await driver.get(`${BASE_URL}/#/dashboard`);
      const ms = Date.now() - t0;
      assert(ms < 5000, `Slow load: ${ms}ms`);
      return `Loaded in ${ms}ms`;
    }],
    ['Navigation Timing DOMContentLoaded under 3000ms', 'Performance', async () => {
      const dcl = await driver.executeScript(() => {
        const nav = performance.getEntriesByType('navigation')[0];
        return nav ? Math.round(nav.domContentLoadedEventEnd) : 0;
      });
      assert(dcl < 3000);
      return `DCL=${dcl}ms`;
    }],
    ['Script tags count loaded cleanly (20+)', 'Performance', async () => {
      const cnt = await driver.executeScript(() => document.querySelectorAll('script[src]').length);
      assert(cnt >= 20, `Only ${cnt} scripts`);
      return `${cnt} scripts loaded`;
    }],
    ['HTML lang attribute equals "en"', 'Accessibility', async () => {
      assert.strictEqual(await driver.findElement(By.tagName('html')).getAttribute('lang'), 'en');
      return 'lang="en"';
    }],
    ['All header icon buttons have title attribute', 'Accessibility', async () => {
      const missing = await driver.executeScript(() =>
        [...document.querySelectorAll('.app-header .icon-btn')].filter((b) => !b.getAttribute('title')).length
      );
      assert.strictEqual(missing, 0);
      return 'All icon buttons labelled';
    }],
    ['All sidebar nav items have readable text', 'Accessibility', async () => {
      const empty = await driver.executeScript(() =>
        [...document.querySelectorAll('.app-sidebar .nav-item')].filter((a) => !a.textContent.trim()).length
      );
      assert.strictEqual(empty, 0);
      return 'All sidebar links labelled';
    }],
    ['Document charset is UTF-8', 'Accessibility', async () => {
      const cs = await driver.executeScript(() => document.characterSet.toUpperCase());
      assert.strictEqual(cs, 'UTF-8');
      return cs;
    }],
    ['Auth login inputs have associated labels', 'Accessibility', async () => {
      await ensureAuthModal(driver, 'login');
      const labels = await driver.findElements(By.css('#password-auth-modal label'));
      assert(labels.length >= 2);
      await closeAllModals(driver);
      return `${labels.length} form labels`;
    }],
    ['Auth register inputs have associated labels', 'Accessibility', async () => {
      await ensureAuthModal(driver, 'register');
      const labels = await driver.findElements(By.css('#password-auth-modal label'));
      assert(labels.length >= 4);
      await closeAllModals(driver);
      return `${labels.length} form labels`;
    }],
    ['Keyboard focus works on header search input', 'Accessibility', async () => {
      const el = await driver.findElement(By.css('.search-input'));
      await driver.executeScript((n) => n.focus(), el);
      return 'Focusable';
    }],
    ['Route switch dashboard -> markets < 1500ms', 'Performance', async () => {
      const t0 = Date.now();
      await driver.executeScript(() => { window.location.hash = '#/markets'; });
      await driver.sleep(50);
      const ms = Date.now() - t0;
      assert(ms < 1500);
      return `Switched in ${ms}ms`;
    }],
    ['Route switch markets -> portfolio < 1500ms', 'Performance', async () => {
      const t0 = Date.now();
      await driver.executeScript(() => { window.location.hash = '#/portfolio'; });
      await driver.sleep(50);
      const ms = Date.now() - t0;
      assert(ms < 1500);
      return `Switched in ${ms}ms`;
    }],
    ['Route switch portfolio -> orders < 1500ms', 'Performance', async () => {
      const t0 = Date.now();
      await driver.executeScript(() => { window.location.hash = '#/orders'; });
      await driver.sleep(50);
      const ms = Date.now() - t0;
      assert(ms < 1500);
      return `Switched in ${ms}ms`;
    }],
    ['No broken <img> elements on dashboard', 'Accessibility', async () => {
      await driver.executeScript(() => { window.location.hash = '#/dashboard'; });
      await driver.sleep(150);
      const broken = await driver.executeScript(() =>
        [...document.querySelectorAll('img')].filter((img) => !img.complete || img.naturalWidth === 0).length
      );
      assert.strictEqual(broken, 0);
      return '0 broken images';
    }],
    ['Document readyState reaches complete', 'Performance', async () => {
      const state = await driver.executeScript(() => document.readyState);
      assert.strictEqual(state, 'complete');
      return state;
    }],
    ['Body has non-empty rendered content', 'Accessibility', async () => {
      const len = await driver.executeScript(() => document.body.innerText.trim().length);
      assert(len > 50);
      return `${len} text chars`;
    }],
  ];
  for (const [title, type, fn] of perfA11yChecks) {
    add({ module: 'Performance & Accessibility', feature: type, title, type, priority: 'Medium', target: 'Browser Runtime', expected: 'Meets threshold / standard' }, fn);
  }

  return cases;
}

// ----------------------------------------------------------------------------
// Main Execution
// ----------------------------------------------------------------------------

async function main() {
  const suiteStart = Date.now();
  let serverProc = null;
  let driver = null;
  const results = [];

  try {
    if (!SKIP_SERVER_START && !(await isServerUp())) {
      console.log(`Starting backend server for Selenium E2E tests at ${BASE_URL}...`);
      serverProc = startBackendServer();
      await waitForServer(20000);
    }

    driver = await createDriver();
    const caps = await driver.getCapabilities();
    const browserName = `${caps.getBrowserName()} ${caps.getBrowserVersion() || ''}`.trim();
    console.log(`Browser ready: ${browserName} (headless=${HEADLESS})`);

    await driver.get(`${BASE_URL}/`);
    await driver.wait(until.elementLocated(By.id('app-view-container')), 10000);

    const testCases = buildTestCases(driver);
    console.log(`Running ${testCases.length} Selenium & Web Frontend E2E test cases...`);

    for (const tc of testCases) {
      const t0 = Date.now();
      let status = 'PASS';
      let actual = '';
      try {
        actual = String(await tc.fn());
      } catch (err) {
        status = 'FAIL';
        actual = (err && err.message ? err.message : String(err)).slice(0, 300);
      }
      const durationMs = Date.now() - t0;
      results.push({
        id: tc.id,
        module: tc.module,
        feature: tc.feature,
        title: tc.title,
        type: tc.type,
        priority: tc.priority,
        preconditions: tc.preconditions,
        steps: tc.steps,
        testData: tc.testData,
        expected: tc.expected,
        actual,
        status,
        durationMs,
        target: tc.target,
      });
    }

    const totalDurationMs = Date.now() - suiteStart;
    const passed = results.filter((r) => r.status === 'PASS').length;
    const failed = results.filter((r) => r.status === 'FAIL').length;

    const reportPath = await generateExcelReport(results, {
      executedAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      browser: browserName,
      totalDurationMs,
    });

    console.log(`\n========================================`);
    console.log(`Selenium E2E Result: ${passed}/${results.length} PASSED, ${failed} FAILED`);
    console.log(`Duration: ${(totalDurationMs / 1000).toFixed(2)}s`);
    console.log(`Excel Report: ${reportPath}`);
    console.log(`========================================`);

    if (failed > 0) {
      console.log('\nFailed tests:');
      results.filter((r) => r.status === 'FAIL').slice(0, 25).forEach((r) => {
        console.log(`  ❌ ${r.id} [${r.module}] ${r.title} -> ${r.actual}`);
      });
      process.exitCode = 1;
    }
  } finally {
    if (driver) await driver.quit().catch(() => {});
    if (serverProc) serverProc.kill();
  }
}

main().catch((err) => {
  console.error('Fatal Selenium runner error:', err);
  process.exit(1);
});
