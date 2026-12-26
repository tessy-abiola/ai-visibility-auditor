# AI Visibility Auditor

A full-stack concept product by **Testimony Abiola** that checks how discoverable
and understandable a website is to search engines and AI answer tools.

Enter a website and the backend fetches the homepage, `robots.txt`,
`sitemap.xml` and `llms.txt`, then scores 20 checks across discoverability,
content clarity, structured data, AI readiness and technical health. The report
explains the evidence behind every check and lists the fixes in priority order.

## Why this project exists

Businesses invest in websites, then cannot tell whether Google or AI answer
tools can find, understand and cite them. This tool turns that invisible problem
into a scored report a business owner can act on.

## Features

- Live website fetching and HTML parsing on the backend
- 20 weighted SEO, AEO and GEO checks with evidence and plain-English fixes
- Category scores, priority fixes and pass/warning/fail filtering
- Demo account sign-in, saved audit history and shareable report links
- SSRF protection: private, local and internal addresses are blocked
- Responsive, accessible React interface in Edvaron navy and coral

## Stack

- Frontend: React, Vite, CSS
- Backend: Node.js, Express, Cheerio
- Database: SQLite (Node built-in), seeded demo account
- Tests: Node test runner

## Run locally

```bash
npm install
npm run dev
```

Frontend: http://localhost:5173 · API: http://localhost:4000

Demo account: `demo@edvaron.test` / `demo1234`

Production build:

```bash
npm run build
npm start
```

Tests:

```bash
npm test
```

## API

- `POST /api/audits` with `{ "url": "example.com" }` runs and saves an audit
- `GET /api/audits/:id` returns a shareable report
- `POST /api/auth/login` signs in the demo account
- `GET /api/audits` lists the signed-in user's saved audits
- `GET /api/health` health check

## Honest scope

This is a concept product built for portfolio and demonstration. It uses seeded
demo data, contains no client data, and its score is a readiness guide, not a
guarantee of rankings or AI citations.

## Accessibility

Built to a WCAG 2.2 AA target: keyboard navigation with visible focus and a
skip link, labelled form controls with hints, announced loading and error
states, text labels alongside colour, checked contrast ratios, 44px touch
targets and reduced-motion support. See `docs/QA-CHECKLIST.md`.
