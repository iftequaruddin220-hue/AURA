# AURA Analytics

AURA is a browser-based analytics workspace with a Node.js API for optional Gemini-powered narrative analysis. Data profiling, quality checks, metrics, and transformations run in the browser. The AI API receives summarized context rather than the uploaded rows.

## Run locally

Prerequisites: Node.js 20.19+ or 22.12+ and pnpm.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open `http://localhost:3000`. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` to enable AI summaries, Ask Data, and DAX/SQL drafts. The app runs without a key; deterministic analytics remain available and AI-only features report that they are unavailable.

## Production build

```sh
pnpm lint
pnpm build
pnpm start
```

Set `NODE_ENV=production` and configure `PORT`, `HOST`, and `GEMINI_API_KEY` in the runtime environment. The server serves the compiled client and the API from one origin. Keep the Gemini key on the server; never put it in a `VITE_*` variable or browser code.

## Current deployment limits

This build is suitable for local evaluation and a single-browser workspace. It is **not ready for a public, multi-user production deployment**: there is no server-side authentication or tenant authorization, shared durable database/object storage, distributed job queue, or cross-instance rate limiter. Datasets remain in the browser's IndexedDB (with a small localStorage fallback), and analytics execute on the client. The API readiness response exposes these blockers. Add and validate those services before exposing the app to multiple users or sensitive data.

The upload parser has a 50 MB file limit and loads files into browser memory. For larger or concurrent ingestion workloads, use a secured server-side streaming pipeline and durable job storage.
