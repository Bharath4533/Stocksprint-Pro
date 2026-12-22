# BloodLink — Selenium E2E Test Suite (320 Test Cases)

Automated end-to-end Selenium WebDriver tests for the web frontend, plus an Excel report generator producing a **Summary** tab (with live Excel formulas and a status chart) and a **Test Details** tab containing **320 distinct test cases**.

## Structure
```
selenium-tests/
├── package.json
├── tests/
│   └── login-tests.js
└── reports/
    └── BloodLink_Selenium_Test_Report.xlsx
```

## Run Locally
```bash
cd selenium-tests
npm install
npm test
```

- Automatically starts the backend server on port `3000` (unless `BASE_URL` is provided or a server is already running).
- Runs in headless Chrome by default (`HEADLESS=false` to watch Chrome run).
- Outputs the Excel workbook to `selenium-tests/reports/BloodLink_Selenium_Test_Report.xlsx`.

## Environment Variables
| Variable | Default | Description |
| --- | --- | --- |
| `BASE_URL` | `http://127.0.0.1:3000` | Target web frontend URL |
| `HEADLESS` | `true` | Set to `false` for visible Chrome window |
| `SKIP_SERVER_START` | `false` | Set to `true` when testing an already running server |
