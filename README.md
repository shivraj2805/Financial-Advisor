# FinAdvise — AI-Powered Personal Financial Advisor (MERN)

A full-stack personal financial planning and literacy platform built with **React 18**, **Tailwind CSS**, **Node.js / Express**, **MongoDB (Mongoose)**, **Socket.io**, and **Google Gemini (`gemini-2.5-flash`)**.

> **Educational Notice:** FinAdvise provides illustrative projections and educational guidance only — it is not SEBI-registered investment advice.

---

## Implemented Features

### Core Financial Planning
- **SIP Calculator & Investment Planner (`/sip`):** Regular, Step-Up, Target, and Inflation-Adjusted SIP modes (beginning & end of month compounding), scenario comparison table, saved plans CRUD, and grounded Gemini insights.
- **Financial Goal Planner (`/goals`):** Create/edit/delete inflation-adjusted goals, monthly SIP feasibility, progress tracking with idempotency keys, SIP plan linking, and Gemini AI advisor.
- **Retirement Planner (`/retirement`):** Inflation-adjusted target corpus, required flat/step-up SIP, age comparison, post-retirement withdrawal simulation, scenarios, and Gemini AI roadmap.
- **Financial Calculators Hub (`/ppf`):** Embedded PPF, EMI, Compound Interest, and Income Tax calculators (Old vs New regime) with Recharts visualizations.
- **Mutual Fund Discovery (`/mutual-funds`, `/mutual-funds/:schemeCode`):** Search and filter Indian mutual funds, compare up to 5 schemes, manage a personal watchlist, and view honest sync/coverage status. *(Note: Multi-day historical NAV & AMFI Riskometer metadata depend on external backfill status.)*
- **Expense Tracker (`/expenses`):** Income/expense CRUD, receipt upload (OCR), transaction history, and analytics charts.

### AI, News, Learning & Community
- **Dhan Sarthi AI Chatbot (`/chatbot` & Floating Widget):** Markdown/GFM rendering (`react-markdown` + `remark-gfm`), truncation detection, inline Retry, and educational disclaimers.
- **AI Financial Advisor (`/advisor`):** Profile-driven personalized report generator (requires profile fields).
- **Financial News (`/news`):** Server-side proxied NewsAPI integration (`/api/media/news`) with `NEWS_API_KEY` kept strictly on the backend.
- **Government Schemes (`/scheme`):** Rate-limited scheme explorer (`POST /api/schemes`).
- **Community Forums (`/community`):** Authenticated forums with owner-only deletion, owner-leave guard, and JWT-authenticated Socket.io messaging with room membership checks.
- **Q&A Sessions & Meetings (`/qna`):** Authenticated session management with owner-only edit/delete/attendees and persistent **user bookmarks** (`GET /api/meetings/user/bookmarks`, `POST/DELETE /api/meetings/:id/bookmark`).
- **Document OCR (`/ocr`):** Protected upload endpoint with Tesseract.js / PDF parsing and Gemini extraction.
- **Additional Modules:** Financial Scam Prevention Guide (`/scams`), Gamified Learning (`/game`), Finance Learning Hub (`/learn`), AdvisorMap (`/road`), Success Stories (`/stories`), Rural Business Opportunities (`/rural`), and Voice Navigation (with clickable valid routes and typed-command fallback).

---

## Verified Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18.3, React Router 6, Tailwind CSS 3.4, Recharts, Axios, `react-markdown`, `remark-gfm`, `socket.io-client` (`react-scripts` 5.0.1) |
| **Backend** | Node.js, Express 4.21, Mongoose 8.8, Passport.js (`local`, `jwt`, `google-oauth20`), Helmet, CORS, `express-rate-limit`, Socket.io 4.8 |
| **AI & Data** | `@google/generative-ai` (`gemini-2.5-flash`), Tesseract.js, `pdf-parse`, NewsAPI (proxied) |
| **Auth** | JWT via HttpOnly cookies (`SameSite=Lax`) and `Authorization: Bearer` header + Google OAuth 2.0 *(Clerk is not used)* |

---

## Environment Configuration

Copy the example files (never commit real `.env` files):

- `server/.env.example` → `server/.env`
  - Required: `PORT`, `MONGO_URL`, `JWT_SECRET`, `FRONTEND_URL`, `BACKEND_URL`, `GEMINI_API_KEY`
  - Optional: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `CORS_ALLOWED_ORIGINS`, `NEWS_API_KEY`, `YOUTUBE_API_KEY`, `MF_ADMIN_EMAILS`, `MF_SYNC_ENABLED`, `MF_SYNC_CRON`, `MFNAV_API_BASE_URL`
- `client/.env.example` → `client/.env`
  - `REACT_APP_BACKEND_URL=http://localhost:8080`
  - `REACT_APP_GOOGLE_MAPS_API_KEY` (optional, browser-restricted)

---

## Local Development

```cmd
REM Terminal 1 — Backend (http://localhost:8080)
cd /d server
npm install
npm run dev

REM Terminal 2 — Frontend (http://localhost:3000)
cd /d client
npm install
npm start
```

---

## Testing & Verification Commands

```cmd
REM Backend unit tests
cd /d server
npm test

REM Frontend production build (Windows CMD)
cd /d client
set CI=false&& npm run build

REM Read-only API auth checks (404 / 401)
node server\scripts\verify_phase2_3.js

REM Disposable DB ONLY — full auth, IDOR, bookmarks & owner-leave checks
set ALLOW_DISPOSABLE=true&& node server\scripts\verify_phase2_3.js

REM Disposable DB ONLY — two-account Socket.IO test
set ALLOW_DISPOSABLE=true&& node server\scripts\verify_socketio_two_accounts.js

REM Safe Mutual Fund sync dry-run (zero DB writes)
node server\scripts\sync_mutual_funds_resumable.js --limit=25
```

---

## API Module Overview

- `/api/auth` — Register, login, logout, verify, Google OAuth, profile update
- `/api/sip`, `/api/financial-goals`, `/api/retirement` — Calculations, CRUD, AI insights
- `/api/transactions`, `/api/expenses/intelligence` — Expense CRUD, OCR receipts, analytics & intelligence APIs
- `/api/mutual-funds` — Search, compare, watchlist, coverage & admin-only sync endpoints
- `/api/financial-advice` — JWT-protected, rate-limited Dhan Sarthi chat & advisor report
- `/api/communities`, `/api/meetings` — JWT-protected forums, Q&A meetings, and bookmarks
- `/api/media` — JWT-protected News & Shorts server-side proxies
- `/api/voice-navigation`, `/api/schemes`, `/api/ocr`, `/api/games`, `/api/enhanced-games`

---

## Known Limitations & Deployment Notes

- **Cross-site cookies (`vercel.app` ↔ `onrender.com`):** `SameSite=Lax` cookies work on same-site domains and localhost; cross-site production hosting requires either a shared custom domain or `SameSite=None; Secure`.
- **Mutual Funds:** Currently `Partial Sync` until multi-day historical NAV and AMFI Riskometer metadata are backfilled.
- **Voice Navigation:** Web Speech API may fail with `network` error depending on browser/environment; a clickable command list and typed fallback input are built in.
- **Frontend Dependencies:** `client/package.json` still contains legacy server/unused packages pending a clean post-build prune and eventual CRA → Vite migration.
- **Planned Next Phase (Not Implemented Yet):** Live Financial Command Center dashboard, full Expense Intelligence UI, Financial Health Score, Emergency Fund Planner, Gemini function calling with real user data, and persistent chatbot history.
