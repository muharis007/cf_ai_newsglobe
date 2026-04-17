# cf_ai_newsglobe

**An AI-powered 24-hour global news digest you can chat with — built entirely on Cloudflare.**

NewsGlobe ingests RSS feeds from major outlets around the world on a 6-hour cron,
summarizes each article with Llama 3.3 70B (Workers AI), embeds the summaries
into Vectorize, and exposes a conversational interface that lets you ask natural
questions over the digest with RAG-grounded answers and source citations.

Live demo: _deploy it — see "Setup" below._

---

## Assignment checklist

This project implements all four required components of the Cloudflare AI
application assignment:

| Requirement                   | Implementation                                                        |
| ----------------------------- | --------------------------------------------------------------------- |
| **LLM**                       | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` on Workers AI (chat + summarization) |
| **Workflow / coordination**   | `NewsIngestionWorkflow` — durable multi-step pipeline (`src/workflows/news-ingestion.ts`) |
| **User input via chat/voice** | Chat UI served as static assets from the same Worker (`public/`)      |
| **Memory or state**           | `ChatSession` Durable Object (per-session history) + KV cache + Vectorize index |

Additional Cloudflare primitives used: **Cron Triggers**, **Vectorize**, **KV**,
**Static Assets** (the Pages-style frontend served directly by the Worker).

---

## Architecture

```
                        ┌────────────────────────────┐
                        │   Browser  (public/*.html) │
                        │   chat UI + digest feed    │
                        └──────────────┬─────────────┘
                                       │  HTTPS
                                       ▼
            ┌──────────────────────────────────────────────┐
            │           Worker  (src/index.ts)              │
            │   router · /api/chat · /api/digest · /ingest  │
            └────┬─────────────────┬──────────────────┬─────┘
                 │                 │                  │
                 ▼                 ▼                  ▼
   ┌──────────────────────┐  ┌──────────┐    ┌────────────────────┐
   │  ChatSession DO      │  │  KV      │    │  NewsIngestion-    │
   │  (memory)            │  │  (cache) │    │  Workflow (coord.) │
   │  rolling 20 msgs     │  │  7-day   │    │  cron: */6h        │
   └──────────────────────┘  └──────────┘    └──────────┬─────────┘
                                                        │
                                                        ▼
                              ┌────────────────────────────────────────┐
                              │  Per-step: fetch RSS → summarize (AI)  │
                              │  → embed (AI) → upsert Vectorize + KV  │
                              └────────────────────────────────────────┘

   Chat flow:  user msg → DO history + Vectorize RAG → Llama 3.3 → reply (+ cited sources)
```
## Origin & Motivation

This project is a reimagining of a personal project I had previously built and
deployed on Vercel — a 24-hour global news aggregator called NewsGlobe. The
original was a passive reader with no conversational interface and no Cloudflare
infrastructure.

For this assignment I rebuilt it from scratch on Cloudflare's stack, which meant:
- Replacing the hosting and backend with a single Cloudflare Worker + static assets
- Replacing the ingestion pipeline with a durable Cloudflare Workflow
- Adding the chat interface and RAG layer (the original had neither)
- Adding per-session memory via Durable Objects
- Adding semantic search via Vectorize

The original project is live at https://24-h-global-news-digest.vercel.app/ if you
want to compare. The Cloudflare version is meaningfully different — the chat, the
RAG, the durable ingestion pipeline, and the Cloudflare-native infrastructure are
all new. The concept (global news digest) and the visual aesthetic are carried over
intentionally.

---

### Why this shape

- **Workflows** rather than a plain cron-triggered Worker: the ingestion pipeline
  makes ~50 LLM + embedding calls per run. With a single Worker invocation, one
  transient failure re-runs everything. As a Workflow, each step is durably
  checkpointed — retries are granular and free.
- **Durable Objects** for chat memory: strongly consistent, single-writer, with
  built-in SQLite storage. No external database needed.
- **Vectorize** for RAG: semantic search over summaries lets the chat answer
  thematic questions ("what's happening in climate news?") that keyword search
  would miss.
- **Static assets on the Worker** rather than a separate Pages project: one
  deploy, one URL, shared bindings, simpler local dev.

---

## Project structure

```
cf_ai_newsglobe/
├── wrangler.jsonc              # All bindings: AI, DO, Workflow, KV, Vectorize, assets, cron
├── package.json
├── tsconfig.json
├── README.md
├── PROMPTS.md                  # AI prompts used to build this (per assignment requirement)
├── src/
│   ├── index.ts                # Main router + scheduled handler + re-exports
│   ├── types.ts                # Shared Env + data types
│   ├── workflows/
│   │   └── news-ingestion.ts   # The NewsIngestionWorkflow class
│   ├── durable-objects/
│   │   └── chat-session.ts     # ChatSession DO
│   ├── handlers/
│   │   ├── chat.ts             # POST /api/chat  (DO memory + RAG + LLM)
│   │   ├── digest.ts           # GET  /api/digest  (feed from KV)
│   │   └── trigger.ts          # POST /api/ingest  (manual workflow trigger)
│   └── lib/
│       ├── llm.ts              # Workers AI helpers (summarize, chat, embed)
│       ├── rag.ts              # Vectorize query + context formatting
│       ├── rss.ts              # RSS/Atom parsing + stable id hashing
│       └── sources.ts          # Curated list of feeds by country
└── public/                     # Static frontend served from the Worker
    ├── index.html
    ├── style.css
    └── app.js
```

---

## Setup

### Prerequisites

- Node.js 18 or newer
- A Cloudflare account with Workers enabled
- `wrangler` CLI: `npm install -g wrangler` (or use `npx wrangler`)

### 1. Install dependencies

```bash
npm install
```

### 2. Authenticate with Cloudflare

```bash
npx wrangler login
```

### 3. Create the KV namespace

```bash
npm run kv:create
```

Copy the `id` that's printed and paste it into `wrangler.jsonc` where it says
`REPLACE_WITH_YOUR_KV_NAMESPACE_ID`.

### 4. Create the Vectorize index

```bash
npm run vectorize:create
```

This creates an index named `newsglobe-summaries` with 768 dimensions (matching
the `bge-base-en-v1.5` embedding model) and cosine similarity. The index name
in `wrangler.jsonc` already matches — no edit needed unless you change it.

### 5. Generate types (optional but recommended)

```bash
npm run types
```

This regenerates `worker-configuration.d.ts` from your bindings so the TypeScript
compiler knows about `env.AI`, `env.NEWS_INGESTION`, etc.

### 6. Run locally

```bash
npm run dev
```

Visit [http://localhost:8787](http://localhost:8787). Note: Workers AI calls
still hit Cloudflare's production endpoints in local dev, so you'll need an
internet connection and will incur (tiny) usage charges.

### 7. Deploy

```bash
npm run deploy
```

Wrangler prints the URL of your deployed Worker (e.g.
`https://cf-ai-newsglobe.<your-subdomain>.workers.dev`).

### 8. Seed the digest

A fresh deploy has an empty feed — the cron runs every 6 hours, so either wait
or trigger a run manually:

```bash
# Option A: CLI
npx wrangler workflows trigger news-ingestion

# Option B: in-app "Trigger fresh ingestion" button in the footer of the feed
```

The first run takes 30–90 seconds (it's serial per-article on purpose to keep
LLM rate limits safe). Watch progress:

```bash
npx wrangler workflows instances list news-ingestion
npx wrangler workflows instances describe news-ingestion <instance-id>
```

---

## Usage

### The digest feed (left pane)

Shows the 20 most recently ingested articles, each with a 2–3 sentence neutral
summary generated by Llama 3.3. Filter by country or trigger a fresh ingestion
from the footer.

### The chat (right pane)

Ask anything about the digest. The backend:

1. Loads this session's message history from the Durable Object
2. Embeds your question and queries Vectorize for the 5 most relevant summaries
3. Injects those summaries into the system prompt as numbered context
4. Calls Llama 3.3 with the full conversation
5. Stores both your message and the reply in the DO for future turns
6. Returns the reply plus clickable citations

Good questions to try:

- "What's the latest from Japan?"
- "Summarize the top three stories."
- "Are there any climate-related items?"
- "Compare coverage of [topic] between different outlets."

---

## API endpoints

| Method | Path                | Description                                     |
| ------ | ------------------- | ----------------------------------------------- |
| GET    | `/api/digest`       | List digest entries (query: `limit`, `country`) |
| POST   | `/api/chat`         | Send a chat message (body: `sessionId`, `message`) |
| POST   | `/api/chat/reset`   | Clear a session's history                       |
| POST   | `/api/ingest`       | Manually trigger the ingestion workflow         |
| GET    | `/api/ingest/:id`   | Check status of a workflow instance             |
| GET    | `/api/health`       | Health check                                    |

---

## Cost notes

All services used are on free tiers or have very low per-call pricing:

- **Workers AI** — Llama 3.3 70B is ~$0.00059 per 1k input tokens / $0.00066 per 1k output tokens. A full ingestion run of ~30 articles costs well under $0.01.
- **Vectorize** — free tier covers 5M queried vector dimensions/month.
- **KV + DO + Workflows** — free tier comfortable for this workload.

A single user demoing for an interview will never leave the free tier.

---

## Development notes

- **AI-assisted coding** was used throughout — see `PROMPTS.md` for the specific
  prompts. All code was reviewed and understood before being committed.
- **Original work** — no code was copied from other assignment submissions.
- The RSS source list in `src/lib/sources.ts` is easy to extend; add a
  `{ country, name, rssUrl }` entry and the next ingestion run will pick it up.
- The ingestion Workflow is intentionally serial per-article (rather than
  `Promise.all` over all articles) to stay well below Workers AI rate limits
  and make the durable-execution story cleaner.

## License

MIT — do what you want.
