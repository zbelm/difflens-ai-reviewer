# DiffLens AI — Multi-Agent GitHub PR & Repository Reviewer

[![Live Demo](https://img.shields.io/badge/Live%20Demo-difflens--ai--reviewer.vercel.app-6366f1?style=for-the-badge&logo=vercel)](https://difflens-ai-reviewer.vercel.app)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178c6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18-06b6d4?style=for-the-badge&logo=react&logoColor=white)](https://react.dev/)
[![Tests](https://img.shields.io/badge/Vitest-11%20Passing-10b981?style=for-the-badge&logo=vitest&logoColor=white)](#testing)

**DiffLens AI** is a full-stack, zero-subscription **AI Code Review platform** for GitHub Pull Requests and Repositories. Paste any public GitHub PR or repo URL—or click a 1-click Demo—and DiffLens AI runs **four parallel specialist AI reviewers**, verifies every finding against the real fetched files and diff line numbers to eliminate hallucinations, and outputs a **0–100 Health Score**, **Merge Readiness Verdict**, copyable code fixes, and a **GitHub-ready Markdown report**.

- **Live Web App:** https://difflens-ai-reviewer.vercel.app
- **Featured on Portfolio:** https://francis-zachary-portfolio.vercel.app

---

## Why This Project Exists

Generic "paste code into ChatGPT" prompts fail on real engineering workflows because they lack diff line context, mix security with style nitpicks, and frequently hallucinate file paths or line numbers.

**DiffLens AI** solves this with production AI engineering patterns:
- **Multi-Agent Specialization** instead of one overloaded prompt.
- **Strict Structured Outputs** enforced at runtime with **Zod** schemas + automatic JSON extraction/repair.
- **Anti-Hallucination Grounding Verification** that checks every AI claim against actual GitHub files and unified diff hunks.
- **Zero-Subscription Architecture** supporting free-tier cloud LLMs, 100% offline local LLMs (Ollama), and an instant no-key Demo Mode.

---

## How It Works (Architecture)

```mermaid
flowchart LR
    A["GitHub PR or Repo URL"] --> B["GitHub API Fetcher & Noise Filter"]
    B --> C["Unified Diff Line Anchorer (L1..Ln) & Token-Budget Chunker"]
    C --> D1["Security Auditor Agent"]
    C --> D2["Bug & Reliability Agent"]
    C --> D3["Architecture Agent"]
    C --> D4["Performance & Testing Agent"]
    D1 --> E["Anti-Hallucination Grounding Guard & Deduplicator"]
    D2 --> E
    D3 --> E
    D4 --> E
    E --> F["Health Score (0-100) · Verdict · Web UI · CLI · GitHub PR Comment"]
```

### Step-by-Step Pipeline
1. **GitHub Fetch & Noise Filtering (`src/core/github.ts`)**
   - Accepts full Pull Request URLs (`https://github.com/owner/repo/pull/123`), Repository URLs (`https://github.com/owner/repo`), branch URLs, or shorthands (`owner/repo#123`, `owner/repo`).
   - Automatically strips lockfiles (`package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`), `node_modules/`, `dist/`, minified bundles, and binary assets.
   - Extracts valid new-file line numbers from unified diff hunks and annotates every line with explicit `L<number>` anchors.
2. **Token-Budget Context Chunker (`src/core/chunker.ts`)**
   - Splits large PRs or multi-file repositories into character/token-budgeted batches without breaking file boundaries.
3. **4 Parallel Specialist Agents (`src/core/agents.ts`)**
   - **Security Auditor:** OWASP Top 10, SQL/NoSQL/command injection, broken auth/JWT verification, secret leaks, SSRF, and RAG prompt injection.
   - **Bug & Reliability Engineer:** Null/undefined crashes, async `forEach` & race conditions, missing timeouts/error handling, resource leaks.
   - **Architecture & Maintainability:** Tight coupling, weak type safety, missing boundary validation, configuration hygiene.
   - **Performance & Testing Advisor:** N+1 database queries, O(n²) hot paths, unbounded retrieval, and exact edge cases missing test coverage.
4. **Anti-Hallucination Grounding Guard (`src/core/grounding.ts`)**
   - **File verification:** Automatically drops any finding referencing a file that does not exist in the fetched PR/repo context.
   - **Line clamping:** Verifies cited line numbers against real diff hunks; snaps near-miss line numbers to the nearest valid diff line with a transparent grounding note.
   - **Cross-agent deduplication:** Merges overlapping findings across agents using file/line proximity and token Jaccard similarity, keeping the higher-severity item.
   - **Scoring & Verdict:** Calculates a weighted **Health Score (0–100)** and merge verdict (`APPROVE`, `COMMENT`, or `REQUEST_CHANGES`).

---

## Free & Local AI Providers (No Subscriptions Needed)

DiffLens AI is provider-agnostic and works without any paid monthly subscription:

| Provider | Cost | Default Model | Setup |
| --- | --- | --- | --- |
| **Demo Mode** | Free (No API Key) | `difflens-multi-agent-sim-v1` | Built in — 1-click demos in Web UI & CLI |
| **Google Gemini** | Free Tier | `gemini-2.5-flash` | Free key at [Google AI Studio](https://aistudio.google.com/apikey) |
| **Groq Cloud** | Free Tier | `llama-3.3-70b-versatile` | Free key at [Groq Console](https://console.groq.com/keys) |
| **OpenRouter** | Free Models (`:free`) | `meta-llama/llama-3.3-70b-instruct:free` | Free key at [OpenRouter](https://openrouter.ai/keys) |
| **Ollama (Local)** | 100% Free & Offline | `qwen2.5-coder:7b` | Run locally via [Ollama](https://ollama.com) |
| **OpenAI** | Optional BYOK | `gpt-4o-mini` | Optional pay-as-you-go API key |

> **Privacy & Security (BYOK):** API keys entered in the Web UI are sent directly with your review request and optionally cached in your browser's `localStorage`—they are never logged or stored on the server.

---

## How to Use DiffLens AI

### 1. Use the Live Web Studio (Fastest — Zero Install)
1. Open **[https://difflens-ai-reviewer.vercel.app](https://difflens-ai-reviewer.vercel.app)**.
2. **Try instantly (no key):** Click **Demo PR: JWT Auth & Billing API (#142)** or **Demo Repo: AI Support RAG Pipeline** to inspect a complete multi-agent review, including the Grounding Guard catching a simulated hallucinated file.
3. **Review any real GitHub PR or Repo (free):**
   - Click **Configure Free AI Provider / Agents**.
   - Select **Google Gemini (Free Tier)** (or Groq / OpenRouter / Ollama) and paste your free API key.
   - *(Optional)* Add a free GitHub Personal Access Token to raise GitHub's API limit from 60 to 5,000 requests/hour or review private repos.
   - Paste any GitHub URL (e.g. `https://github.com/owner/repo/pull/123`) and click **Run AI Review**.
4. Switch between **Findings** (filterable by severity & agent, with copyable replacement code), **Reviewed Files**, and **Markdown Report** (copy or download `.md`).

### 2. Run Locally on Your Computer

```bash
# 1. Clone the repository
git clone https://github.com/zbelm/difflens-ai-reviewer.git
cd difflens-ai-reviewer

# 2. Install dependencies
npm install

# 3. (Optional) Configure environment variables for CLI or server defaults
cp .env.example .env

# 4a. Development mode (hot reload: UI on http://localhost:5173, API on http://localhost:3001)
npm run dev

# 4b. Production build & single-server start (UI + API on http://localhost:3001)
npm run build
npm start
```

### 3. Use the Terminal CLI

```bash
# Instant Demo Mode (no API key needed)
npm run review -- auth-pr --provider demo

# Review a real public GitHub PR with Google Gemini Free Tier
npm run review -- https://github.com/owner/repo/pull/123 --provider gemini

# Review a full repository offline with local Ollama
npm run review -- https://github.com/owner/repo --provider ollama --model qwen2.5-coder:7b

# Filter specific agents and save report to a Markdown file
npm run review -- https://github.com/owner/repo/pull/123 --provider gemini --agents security,bugs --out review.md

# Post the review directly as a GitHub PR comment (requires GITHUB_TOKEN in .env)
npm run review -- https://github.com/owner/repo/pull/123 --provider gemini --post-comment
```

### 4. Automated GitHub Action Bot
To automatically review every Pull Request on a repository:
1. Copy `.github/workflows/difflens-pr-review.yml` into your repository.
2. Add your free `GEMINI_API_KEY` under **GitHub Repo → Settings → Secrets and variables → Actions**.
3. Open or update a Pull Request—DiffLens AI will automatically review the diff and post a structured Markdown review comment.

---

## REST API Reference

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `GET` | `/api/providers` | Supported AI providers, default models, and specialist agent metadata |
| `GET` | `/api/demo-samples` | Built-in zero-key demo PR and Repo presets |
| `POST` | `/api/review` | Runs a live or demo multi-agent review and returns JSON + Markdown report |

### Example `POST /api/review` Request
```json
{
  "url": "https://github.com/owner/repo/pull/123",
  "provider": "gemini",
  "model": "gemini-2.5-flash",
  "apiKey": "YOUR_GEMINI_API_KEY",
  "agents": ["security", "bugs", "architecture", "performance"]
}
```

---

## Testing

The project includes unit tests (GitHub URL/diff parsing, line extraction, token chunking, anti-hallucination grounding, deduplication, scoring, JSON extraction) and Express API integration tests:

```bash
npm run typecheck
npm test
```

---

## Deployment

### Vercel (Pre-configured)
This repository ships with `vercel.json` and a serverless Express entrypoint at `api/index.ts`:
- **Static Frontend:** Built via `npm run build:client` into `dist/client`.
- **Serverless Backend:** All `/api/*` routes are automatically routed to `api/index.ts`.
- Import `zbelm/difflens-ai-reviewer` on [Vercel](https://vercel.com/new) and deploy with zero extra configuration.

### Render / Railway / Node Host
- **Build Command:** `npm install && npm run build`
- **Start Command:** `npm start`

---

## Project Structure

```text
difflens-ai-reviewer/
├── api/
│   └── index.ts            # Vercel serverless Express entrypoint
├── src/
│   ├── core/
│   │   ├── types.ts        # Zod schemas & TypeScript domain contracts
│   │   ├── github.ts       # GitHub PR & Repo API fetcher + unified diff parser
│   │   ├── chunker.ts      # Token-budgeted context chunker
│   │   ├── providers.ts    # Multi-provider LLM adapter (Gemini, Groq, OpenRouter, Ollama, OpenAI)
│   │   ├── grounding.ts    # Anti-hallucination verifier, deduplicator, Health Score & Verdict
│   │   ├── agents.ts       # 4 specialist review agents & parallel orchestrator
│   │   ├── demo.ts         # Curated PR & AI-RAG Repo demo scenarios
│   │   └── reporter.ts     # GitHub-flavored Markdown report generator
│   ├── server/
│   │   ├── app.ts          # Express API & production static serving
│   │   └── index.ts        # Local Node server entrypoint
│   └── cli/
│       └── index.ts        # Terminal CLI & GitHub Action PR commenter
├── client/                 # React + Vite + Tailwind CSS dark-mode Web Studio
├── tests/                  # Vitest unit & API integration tests
├── .github/workflows/      # Ready-to-use GitHub Action workflow
└── vercel.json             # Vercel static + serverless routing config
```

---

## License

MIT
