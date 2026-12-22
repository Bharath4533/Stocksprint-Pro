# BloodLink — Appium E2E Mobile Test Suite (330 Test Cases)

Automated Appium 2 E2E mobile testing suite for the **Expo / React Native** frontend (`expo_app/`), with an Excel report generator producing a **Summary** sheet (live Excel formulas) and a **Test Details** sheet with **330 distinct test cases**.

## Structure
```
appium-tests/
├── package.json
├── wdio.conf.js
├── tests/
│   └── app-tests.js
└── reports/
    └── BloodLink_Appium_Test_Report.xlsx
```

## Two Execution Modes
1. **Live Appium Device Mode** *(when Appium 2 server + Android Emulator / iOS Simulator / physical device is running)*:
   ```bash
   # Start Appium 2 server in another terminal
   appium

   # Run tests against Android (Expo Go or standalone APK)
   cd appium-tests
   APPIUM_ENABLED=true PLATFORM=Android npm test
   ```
2. **App Frontend + Live Backend Contract Mode** *(automatic fallback when no Appium device is attached, e.g. in CI)*:
   - Verifies every Expo screen, component, navigation route, `app.json` metadata, `api.js` host resolver, and Babel compilation
   - Executes real HTTP requests against the Express backend covering every API flow called by the mobile app
   - Generates `appium-tests/reports/BloodLink_Appium_Test_Report.xlsx` clearly labeled with the exact execution mode

## Run Locally
```bash
cd appium-tests
npm install
npm test
```
