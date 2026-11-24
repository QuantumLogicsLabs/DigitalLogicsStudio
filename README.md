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

<<<<<<< HEAD
## Features

- Interactive digital-logic tools such as Circuit Forge and K-Map Studio
- Topic-based learning pages for Boolean algebra, number systems, arithmetic, memory, and sequential circuits
- JWT authentication flow with login, signup, logout, persistent session restore, and navbar-based user state
- Responsive landing page with search, filtered content sections, and success alerts after authentication

## Tech Stack

- React 18
- React Router DOM
- Axios
- CSS
- Create React App

## Project Structure

=======
## Project Structure

>>>>>>> efd537c1856e1013e0db65e21bd58fc04ec30e05
```text
DigitalLogicsStudio/
├── public/
├── src/
│   ├── components/
│   ├── context/
│   ├── pages/
│   ├── services/
│   ├── utils/
│   ├── App.js
│   └── index.js
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Environment

Create a local `.env` file from `.env.example`.

```env
REACT_APP_API_URL=http://localhost:5000/api
```

## Local Development

Install dependencies:

```bash
npm install
```

Start the frontend:

```bash
npm start
```

Build for production:

```bash
npm run build
```

## Backend Dependency

This frontend expects the backend to run separately from the sibling project:

```text
../DigitalLogicsStudio-Backend
```

Authentication and session restore will fail if the backend is not running on the API URL configured above.

## Authentication Flow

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
