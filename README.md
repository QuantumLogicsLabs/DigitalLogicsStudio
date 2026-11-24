# Boolforge Frontend

Boolforge is the React frontend for **Digital Logics Studio**. It is an interactive learning platform for Digital Logic Design (DLD) and Computer Organization & Assembly Language (COAL). It includes circuit and K-map tools, theory pages, graded practice problems, an AI tutor, and user accounts.

**Live site:** https://circuits.quantumlogicslimited.com

---

## Features

### Interactive tools
- **Circuit Forge** (`/boolforge`): drag-and-drop gate editor with live truth tables, AI circuit generation, and CircuitMind hints
- **K-Map Generator** (`/kmapgenerator`): Karnaugh-map simplification with SOP/POS output
- **DLD Trainer Board** (`/trainer-board`): virtual lab trainer board
- **Timing Diagrams** (`/timing-diagrams`)
- Number-system calculators and converters, a parity-bit calculator, and bit-extension tools

### DLD theory tracks
Boolean algebra (with graded assessments), logic gates, number systems, arithmetic functions & HDLs, combinational circuits (encoder/decoder, mux/demux), sequential circuits, registers & transfers, and memory systems.

### COAL track
- Theory topics at `/coal` and `/coal/:slug`
- Six practical playgrounds under `/coal/practical/*`: Instruction Trace Lab, ALU Flags Simulator, Stack Memory Simulator, Assembly Drills, Addressing Mode Playground, and Instruction Laboratory

### Practice and textbook
- **Problems workspace** (`/problems`): DLD, COAL, and simplification problems with client-side grading. Progress is saved per user.
- **Problem editor** (`/problems/editor/*`): only users with the `instructor` or `admin` role can open it.
- **Book problem solvers** (`/book`, `/book/ch2`): worked solutions for textbook chapters 1 and 2

### Accounts
- Signup, login, logout, and password reset with an emailed OTP
- Cookie-based sessions (`withCredentials`) that are restored on page load through `/auth/me`
- **Profile dashboard** (`/profile`) and **Settings** (`/settings`), where users change their name, avatar, password, and notification preferences, or delete their account

### Site-wide widgets
- **BoolMentor**: floating AI tutor chat that adapts to the course (DLD/COAL) and the learner's level
- **QuantumChat dock**: in-app messaging backed by the QuantumChat service. Messages are encrypted on the client with `tweetnacl` keys.

### Platform
- Light and dark themes, toast notifications, and lazy-loaded routes
- Per-route SEO metadata, plus a sitemap and `robots.txt` generated at build time
- Static prerendering of every indexable route with Puppeteer
- Vercel Analytics and optional Google Analytics

---

## Tech Stack

| Area | Libraries |
| --- | --- |
| Framework | React 18, Create React App (`react-scripts` 5) |
| Routing | React Router DOM v6 |
| HTTP | Axios |
| UI / icons | CSS, Font Awesome, Lucide, React Icons, GSAP |
| Math & charts | mathjs, KaTeX, Recharts |
| SEO | react-helmet-async, react-snap / Puppeteer prerender |
| Crypto | tweetnacl, tweetnacl-util (QuantumChat) |
| Testing | Jest, React Testing Library |
| Hosting | Vercel |

---

## Getting Started

### Prerequisites
- Node.js 20 (the version CI uses) and npm
- The **DigitalLogicsStudio-Backend** API running locally, or access to the deployed one

### Install and run

```bash
npm install
cp .env.example .env   # then edit the values (see below)
npm start              # http://localhost:3000
```

### Environment variables

CRA reads only variables prefixed with `REACT_APP_`. Write each value alone on its line, with no inline comments, because a trailing comment becomes part of the URL.

| Variable | Required | Purpose |
| --- | --- | --- |
| `REACT_APP_API_URL` | Yes (dev) | DLS backend base URL, e.g. `http://localhost:5000/api`. Production builds fall back to same-origin `/api`, which Vercel rewrites to the backend. |
| `REACT_APP_SITE_URL` | No | Canonical site URL used for SEO, the sitemap, and `robots.txt`. Defaults to `https://circuits.quantumlogicslimited.com`. |
| `REACT_APP_AI_URL` | No | Overrides the BoolMentor chat endpoint. Defaults to `REACT_APP_API_URL/ai`. Circuit generation always uses `REACT_APP_API_URL/ai`. |
| `REACT_APP_CIRCUITMIND_API_URL` | No | CircuitMind hint service. Defaults to `http://localhost:8000` in dev and the hosted instance in production. |
| `REACT_APP_QUANTUMCHAT_URL` | No | Link to the full QuantumChat app. |
| `REACT_APP_QUANTUMCHAT_API_URL` | No | QuantumChat backend. In dev, remote URLs go through the `/qc-api` proxy in `src/setupProxy.js` to avoid CORS. If you run it locally, use a port other than 5000 (e.g. `5050`). |
| `REACT_APP_GA_MEASUREMENT_ID` | No | Google Analytics measurement ID. |
| `REACT_APP_GOOGLE_SITE_VERIFICATION`, `REACT_APP_BING_SITE_VERIFICATION`, `REACT_APP_FACEBOOK_APP_ID` | No | Search-engine and social meta tags. |

All URL resolution logic lives in [src/shared/config/apiConfig.js](src/shared/config/apiConfig.js).

### Related services

| Service | Used for | Local default |
| --- | --- | --- |
| DigitalLogicsStudio-Backend | Auth, progress, problems, AI generate/hint/chat (`/api/*`) | `http://localhost:5000/api` |
| CircuitMind | Circuit Forge hints | `http://localhost:8000` |
| QuantumChat backend | Messaging dock | proxied via `/qc-api` |

Login, session restore, progress, problems, and AI features fail when the backend is unreachable. The theory pages and most tools still work without it.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the dev server with hot reload. |
| `npm test` | Run Jest in watch mode. Use `npm test -- --watchAll=false` for a single run. |
| `npm run build` | Production build. Runs `prebuild` → CRA build → `postbuild` (see below). |
| `node scripts/check-imports.js` | Report unresolved relative imports and packages missing from `package.json`. |

### Build pipeline

1. **`prebuild`** runs [scripts/generateSeoAssets.js](scripts/generateSeoAssets.js). It reads [src/seo/seoCatalog.mjs](src/seo/seoCatalog.mjs) and writes `public/sitemap.xml`, `public/robots.txt`, and `react-snap-routes.json`.
2. **`build`** runs the standard CRA production build into `build/`.
3. **`postbuild`** runs [scripts/runReactSnap.js](scripts/runReactSnap.js). It serves `build/`, opens every route with Puppeteer, and writes static HTML snapshots plus the `200.html`/`404.html` SPA fallbacks. `src/index.js` hydrates the prerendered markup.

Prerender options (environment variables):

| Variable | Effect |
| --- | --- |
| `PRERENDER_REQUIRED` | Local builds fail on prerender errors unless this is `false`. On Vercel, prerendering is **skipped** unless this is `true`. |
| `PRERENDER_ROUTE` | Prerender only this single route, e.g. `/boolforge`. |
| `PRERENDER_CONCURRENCY` | Number of parallel pages (default `2`). |
| `PRERENDER_PORT` | Port for the temporary static server (default `45678`). |

**When you add a new indexable page**, register it in `src/seo/seoCatalog.mjs` so it gets metadata, appears in the sitemap, and is prerendered.

---

## Project Structure

```text
frontend/
├── .github/
│   ├── pull_request_template.md
│   └── workflows/pull_request_test.yml   # Runs tests on PRs to main
├── docs/                    # Detailed docs (architecture, auth, API, deployment, …)
├── public/                  # index.html, manifest, OG image, generated sitemap/robots
├── scripts/                 # Build-time SEO + prerender scripts, import checker
├── src/
│   ├── app/                 # App.js (routes), NotFoundPage, web vitals
│   ├── auth/                # AuthContext, Login/Signup/ForgotPassword, route guards
│   ├── features/
│   │   ├── boolforge/       # Circuit Forge editor (components, hooks, utils)
│   │   ├── kmap/            # K-Map Generator
│   │   ├── trainer-board/   # DLD Trainer Board
│   │   ├── TimeDiagrams/    # Timing diagrams tool
│   │   ├── dld-theory/      # DLD topic pages, grouped by chapter
│   │   ├── coal/            # COAL theory + practical playgrounds
│   │   ├── problems/        # Problems workspace, editor, catalogs, grading tests
│   │   ├── book/            # Textbook chapter problem solvers
│   │   ├── home/            # Landing page
│   │   ├── profile-dashboard/
│   │   └── settings/
│   ├── shared/
│   │   ├── components/      # Navbar, circuit modal, theory/topic building blocks
│   │   ├── config/          # apiConfig.js (all service URL resolution)
│   │   ├── context/         # ThemeContext, ToastContext
│   │   ├── services/        # apiClient, auth, progress, AI, CircuitMind clients
│   │   ├── quantumchat/     # QuantumChat API client, auth context, crypto
│   │   ├── widgets/         # BoolMentorWidget, QuantumChatWidget
│   │   ├── layouts/         # Track home + data-driven topic layouts
│   │   ├── seo/             # RouteSeoManager, SeoHead, analytics tracker
│   │   ├── data/ hooks/ styles/ utils/
│   ├── seo/                 # seoCatalog.mjs (route metadata source of truth)
│   ├── setupProxy.js        # Dev-only /qc-api proxy for QuantumChat
│   └── index.js             # Providers + hydrate/render entry point
├── .env.example
├── package.json
├── react-snap-routes.json   # Generated: routes to prerender
└── vercel.json              # Cache headers, /api rewrite, SPA fallback
```

---

## Deployment

The app deploys to **Vercel** as a static site. [vercel.json](vercel.json) does three things:
- Sets long-lived immutable cache headers on `/static/*` and asset files
- Rewrites `/api/*` to the production DLS backend, so the browser makes same-origin API calls
- Rewrites every extensionless path to `index.html` for client-side routing

Set `PRERENDER_REQUIRED=true` in the Vercel project if you want prerendered HTML in production builds. Prerendering is skipped by default on Vercel. See [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) for the full checklist.

---

## Testing and CI

The tests cover Boolean-expression parsing and simplification, arithmetic helpers, circuit validation, assessment logic, problem grading and data integrity, and the progress service.

```bash
npm test -- --watchAll=false
```

GitHub Actions ([.github/workflows/pull_request_test.yml](.github/workflows/pull_request_test.yml)) installs dependencies on Node 20 and runs the full test suite on every pull request to `main`.

---

## Documentation

More detailed guides are in [docs/](docs/README.md):

- [Setup Guide](docs/SETUP_GUIDE.md) · [Deployment Guide](docs/DEPLOYMENT_GUIDE.md)
- [Architecture](docs/ARCHITECTURE.md) · [Folder Structure](docs/FOLDER_STRUCTURE.md)
- [API Documentation](docs/API_DOCUMENTATION.md) · [Auth Flow](docs/AUTH_FLOW.md) · [RBAC Flow](docs/RBAC_FLOW.md)
- [SEO Architecture](docs/seo-architecture.md)
- [Contributing](docs/CONTRIBUTING.md) · [Security](docs/SECURITY.md) · [Code of Conduct](docs/CODE_OF_CONDUCT.md) · [Changelog](docs/CHANGELOG.md)

- Users can sign up and log in from the navbar
- After successful authentication, the app returns to the home page
- A small success alert appears on the home page
- The logged-in user name is shown in the navbar
- Logout clears the session and returns the user to the home page

## Notes

- `.env` files are ignored; `.env.example` stays tracked
- `package-lock.json` is intentionally tracked for reproducible installs
<<<<<<< HEAD

## License

Proprietary License. All rights reserved.
=======
>>>>>>> efd537c1856e1013e0db65e21bd58fc04ec30e05
