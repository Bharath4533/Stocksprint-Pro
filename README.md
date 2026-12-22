# BloodLink — Smart Blood Donation Management & Emergency SOS Platform

## Problem with Traditional Methods
Blood donor searching has historically relied on manual communication — phone calls, word-of-mouth, or physical donor registries. This makes emergency response slow and highly inefficient, often costing critical time in life-threatening situations.

## The BloodLink Solution
**BloodLink** is a smart digital platform designed to streamline blood donation management and coordinate emergency healthcare needs. It bridges the gap between donors, recipients, and hospitals using mobile technology and AI.

### Key Capabilities
- **Instant Nearby Donor Search:** Search for blood donors in real time by filtering on blood group and GPS-based location, dramatically reducing the time to find a compatible donor during emergencies.
- **Emergency SOS Functionality:** A dedicated SOS feature allows patients or caregivers to broadcast an emergency alert to all nearby available donors simultaneously, triggering faster response compared to contacting donors one by one.
- **Intelligent Donor Ranking & Prioritization:** The system doesn't just list donors — it intelligently ranks and prioritizes them based on multiple factors such as proximity, blood compatibility, past donation history, and current availability, making emergency handling smarter and faster.

---

## 🛠️ Local Development

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment (Supabase)
Copy `.env.example` to `.env` and fill in:
- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

### 3. Start Backend Server
```bash
npm start
```
The server runs at `http://localhost:3000`.

### 4. Run Automated Tests
```bash
npm test
```

### 5. Run with Expo Go
```bash
cd expo_app
npm install
npm run tunnel
```
Scan the QR code in **Expo Go** on your phone.

---

## ⚙️ GitHub Actions CI
This repository runs automated checks on every push and pull request to `main` via `.github/workflows/ci.yml`:
1. **Backend Unit & Integration Tests** (`npm test` + optional live Supabase check when GitHub Secrets are configured)
2. **Expo Mobile App Config & Babel Compile** (`expo config` validation + Babel compilation of all screens and components)
