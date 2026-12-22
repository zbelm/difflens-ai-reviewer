# DiffLens AI — Multi-Agent GitHub PR & Repository Reviewer

**DiffLens AI** is a full-stack, zero-subscription AI code review platform built to demonstrate production AI engineering patterns: **multi-agent specialist orchestration**, **token-budget diff chunking**, **Zod-enforced structured outputs**, and an **anti-hallucination grounding verifier** that checks every AI finding against real files and diff line numbers.

Use it as:
1. **An Interactive Web Studio** — Paste any public GitHub Pull Request or Repository URL (or click a 1-click Demo) to inspect findings, health scores, diffs, and exportable Markdown reports.
2. **A Terminal CLI** — Run reviews locally from your command line or pipe reports to `.md` files.
3. **A GitHub Action Bot** — Automatically review Pull Requests and post Markdown feedback directly on GitHub.

---

## Key AI Engineering Features

- **4 Parallel Specialist Agents:**
  - **Security Auditor:** OWASP Top 10, SQL/command injection, auth/JWT flaws, secrets leaks, RAG/prompt-injection risks.
  - **Bug & Reliability Engineer:** Null/edge-case crashes, async race conditions, error handling, timeouts, resource leaks.
  - **Architecture & Maintainability Reviewer:** Coupling, modularity, type safety, boundary validation.
  - **Performance & Testing Advisor:** N+1 queries, hot-path bottlenecks, missing edge-case test coverage.
- **Anti-Hallucination Grounding Guard (`src/core/grounding.ts`):**
  - Verifies that every cited file actually exists in the fetched PR/repo context (automatically drops fabricated file paths).
  - Validates and clamps near-miss line numbers against real unified diff hunks.
  - Deduplicates overlapping findings across specialist agents and computes a weighted **Health Score (0–100)** + **Verdict** (`APPROVE`, `COMMENT`, `REQUEST_CHANGES`).
- **Smart Diff & Repo Chunker (`src/core/chunker.ts`):**
  - Strips lockfiles, `node_modules`, build artifacts, and binary assets.
  - Annotates diffs with explicit `L<number>` anchors so LLMs cite exact lines.
  - Splits large PRs/repos into token-budgeted batches.
- **100% Free / Zero-Subscription Provider Support (`src/core/providers.ts`):**
  - **Demo Mode:** Instant realistic reviews with zero API keys.
  - **Google Gemini (Free Tier):** via [Google AI Studio](https://aistudio.google.com/apikey) (`gemini-2.5-flash`).
  - **Groq Cloud (Free Tier):** via [Groq Console](https://console.groq.com/keys) (`llama-3.3-70b-versatile`).
  - **OpenRouter (Free Models):** via [OpenRouter](https://openrouter.ai/keys) (`:free` coding models).
  - **Ollama (100% Local & Offline):** zero API keys, runs privately on your machine (`qwen2.5-coder:7b`).
  - **OpenAI (Optional BYOK):** supported if you already have an OpenAI key.

---

## Quick Start (Local)

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy .env.example to .env and add a free GEMINI_API_KEY or GROQ_API_KEY
#    You can also paste keys directly in the Web UI, or use Demo Mode with zero keys.
cp .env.example .env

# 3. Run the Web UI + API server in development mode
npm run dev
```

- **Web Dashboard:** `http://localhost:5173`
- **API Server:** `http://localhost:3001`

### Production Build & Single-Server Start

```bash
npm run build
npm start
# Serves both the API and the compiled React dashboard on http://localhost:3001
```

---

## CLI & GitHub Action Usage

```bash
# Try Demo Mode in the terminal (no API key needed)
npm run review -- auth-pr --provider demo

# Review a real public GitHub PR using Gemini Free Tier (requires GEMINI_API_KEY in .env)
npm run review -- https://github.com/owner/repo/pull/123 --provider gemini

# Review a full public repository locally using Ollama (100% offline & free)
npm run review -- https://github.com/owner/repo --provider ollama --model qwen2.5-coder:7b

# Save Markdown report to a file
npm run review -- https://github.com/owner/repo/pull/123 --provider gemini --out review.md
```

To enable automatic PR comments on your GitHub repository:
1. Copy `.github/workflows/difflens-pr-review.yml` into your repo.
2. Add your free `GEMINI_API_KEY` under **GitHub Repo → Settings → Secrets and variables → Actions**.
3. Open a Pull Request—DiffLens AI will automatically post a structured review comment.

---

## Running Tests

```bash
npm run typecheck
npm test
```

---

## Free Hosting / Portfolio Deployment

- **Render (Free Web Service):** Connect your GitHub repo, set Build Command to `npm install && npm run build`, Start Command to `npm start`. Visitors can test **Demo Mode** immediately or use **Bring Your Own Key (BYOK)** so you never incur API bills.
- **Resume / LinkedIn Talking Points:**
  - Engineered a multi-agent AI code reviewer (TypeScript, React, Express, Zod) supporting GitHub PR diffs, full repository audits, CLI workflows, and GitHub Actions.
  - Built an anti-hallucination grounding pipeline that verifies LLM-cited file paths and line numbers against unified diff hunks and deduplicates cross-agent findings.
  - Designed a provider-agnostic LLM adapter supporting free-tier cloud APIs (Gemini, Groq, OpenRouter) and local offline inference (Ollama) with zero subscription lock-in.

---

## Project Structure

```text
ai-github-reviewer/
├── src/
│   ├── core/
│   │   ├── types.ts        # Zod schemas & domain types
│   │   ├── github.ts       # GitHub PR & Repo API fetcher + unified diff line parser
│   │   ├── chunker.ts      # Token-budgeted context chunker
│   │   ├── providers.ts    # Multi-provider LLM adapter (Gemini, Groq, OpenRouter, Ollama, OpenAI)
│   │   ├── grounding.ts    # Anti-hallucination verifier, deduplicator, Health Score & Verdict
│   │   ├── agents.ts       # 4 specialist review agents & parallel orchestrator
│   │   ├── demo.ts         # Curated PR & Repo demo scenarios
│   │   └── reporter.ts     # GitHub-flavored Markdown report generator
│   ├── server/
│   │   ├── app.ts          # Express API + static frontend serving
│   │   └── index.ts        # Server entrypoint
│   └── cli/
│       └── index.ts        # CLI & GitHub Action runner
├── client/                 # React + Vite + Tailwind CSS dark-mode developer studio
├── tests/                  # Vitest unit & API integration tests
└── .github/workflows/      # Ready-to-use GitHub Action workflow
```
