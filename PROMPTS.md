# PROMPTS.md

Per the assignment requirement: "AI-assisted coding is encouraged, but you
must include AI prompts used in `PROMPTS.md`."

This project was built with AI assistance (Claude). Below are the prompts and
the reasoning behind them. All generated code was read, understood, and
edited where needed before committing.

---

## 1. Initial scoping prompt

> I want to adapt an existing news-digest project I built on Vercel (a 24-hour
> global news aggregator that summarizes articles with AI) into a Cloudflare
> version that satisfies this internship assignment:
>
> - LLM (Llama 3.3 on Workers AI recommended)
> - Workflow / coordination (Workflows, Workers, or Durable Objects)
> - User input via chat or voice (Pages or Realtime)
> - Memory or state
>
> The existing project is a passive news reader with no chat. What's the
> cleanest architecture that hits all four requirements without over-engineering?

**Purpose:** Nail down architecture before writing code. The output was the
final shape: a Worker with static assets for the UI, a Workflow for the
ingestion pipeline, a Durable Object for chat memory, Vectorize for RAG, and
KV for a fast digest feed.

---

## 2. Verify current Cloudflare APIs

> Confirm the current Workers AI model ID for Llama 3.3 (fp8-fast variant),
> and give me a minimal WorkflowEntrypoint example in TypeScript that uses
> step.do with retry configuration.

**Purpose:** Avoid using deprecated model IDs or out-of-date Workflow syntax
from training data. Confirmed `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and
the current `step.do(name, { retries, timeout }, async () => {...})` signature.

---

## 3. RSS parsing

> Write a tolerant RSS/Atom parser in TypeScript using fast-xml-parser that
> normalizes feeds from BBC, NPR, Al Jazeera, Deutsche Welle, NHK, etc. into
> a single shape `{ title, link, description, pubDate }`. Handle the shape
> differences between RSS 2.0, Atom, and RDF.

**Purpose:** Real-world RSS is messy — different outlets use different schemas.
Used the generated parser as a starting point and added the HTML-entity
stripping and stable-id hashing based on link URLs.

---

## 4. Workflow design

> Write a Cloudflare Workflow that:
> 1. Fetches N RSS feeds (one step per feed so one flaky feed doesn't block others)
> 2. De-duplicates items against KV (skip articles we've already processed)
> 3. Summarizes each new article with Llama 3.3 — 2–3 sentences, neutral tone
> 4. Embeds the summary with bge-base-en-v1.5
> 5. Upserts into Vectorize + KV
>
> Each step should be independently retryable. Explain where idempotency
> matters.

**Purpose:** The workflow is the centerpiece of the "coordination" requirement.
Iterated on this several times — the first draft had one giant step doing
everything, which defeats the point. The final version has granular steps
with per-step retry config.

---

## 5. RAG prompt design

> Write the system prompt for a chat endpoint that has retrieved 5 news digest
> entries. The LLM should stay grounded in those entries, cite them by number,
> admit when the retrieved context doesn't cover the question, and keep answers
> concise.

**Purpose:** Without a disciplined system prompt, RAG models hallucinate
confidently over the retrieved context. The final prompt lives in
`src/handlers/chat.ts`.

---

## 6. Durable Object for chat memory

> Write a Durable Object class in TypeScript that stores a rolling window of
> the last 20 chat messages for a session. Expose /history, /append, /reset
> endpoints. Use DO SQLite storage (new_sqlite_classes migration).

**Purpose:** Straightforward CRUD but I wanted the migration config right the
first time since the `new_sqlite_classes` vs `new_classes` distinction matters
for new DO deploys.

---

## 7. Frontend aesthetic direction

> Design a single-page frontend for this app with a newspaper/editorial
> aesthetic — warm paper tones, a serif display font (Fraunces), vermillion
> accent ink, monospace meta tags, a "masthead" with edition date, and a
> two-column layout: digest feed on the left, chat panel on the right.
> Vanilla HTML/CSS/JS — no build step.

**Purpose:** Wanted to preserve the editorial feel of the original NewsGlobe
project while keeping the tech stack simple (no React/build pipeline needed
for a single-page demo). The output was the starting point; I refined
spacing, color balance, and the paper-grain overlay.

---

## 8. Documentation

> Write a production-quality README.md for this project that covers:
> architecture (with ASCII diagram), the assignment checklist mapping each
> requirement to its implementation, setup steps from scratch including KV +
> Vectorize creation, deploy commands, API reference, and cost notes.

**Purpose:** Reviewers see the README first. Wanted to make the mapping from
assignment requirement → code location explicit so they don't have to hunt.

---

## Notes on AI-assisted development

- Every generated file was read in full and edited. Nothing was committed blind.
- The overall architecture (Worker + Workflow + DO + Vectorize + KV + static
  assets) was my design decision, not the AI's — the prompts above were used
  to accelerate individual component implementation.
- The news sources list, the ingestion pipeline step boundaries, the chat
  system prompt, and the frontend aesthetic direction were all driven by
  intentional choices about what makes this submission distinctive vs. a
  generic chatbot.
- Where the AI's first suggestion was worse than my approach (e.g. an initial
  draft of the Workflow that used a single monolithic step), I iterated rather
  than accepting the output.
