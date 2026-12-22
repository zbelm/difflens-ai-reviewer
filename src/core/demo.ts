import { randomUUID } from "crypto";
import {
  calculateHealthScore,
  determineVerdict,
  verifyAndGroundFindings,
} from "./grounding.js";
import { generateMarkdownReport } from "./reporter.js";
import {
  AgentId,
  AgentRunStats,
  FileChange,
  ParsedGitHubTarget,
  RawFinding,
  ReviewResult,
} from "./types.js";

export interface DemoSampleMeta {
  id: string;
  label: string;
  type: "pr" | "repo";
  url: string;
  description: string;
}

export const DEMO_SAMPLES: DemoSampleMeta[] = [
  {
    id: "auth-pr",
    label: "Demo PR: JWT Auth & Billing API (#142)",
    type: "pr",
    url: "https://github.com/acme-cloud/billing-service/pull/142",
    description:
      "Pull Request adding JWT session middleware, invoice lookup endpoint, and webhook retry worker.",
  },
  {
    id: "rag-repo",
    label: "Demo Repo: AI Support RAG Pipeline",
    type: "repo",
    url: "https://github.com/acme-ai/support-rag-engine",
    description:
      "Full repository audit covering document ingestion, vector retrieval, prompt assembly, and API routes.",
  },
];

const DEMO_DATA: Record<
  string,
  {
    target: ParsedGitHubTarget;
    title: string;
    description: string;
    author: string;
    language: string;
    files: FileChange[];
    rawFindings: Array<{ agent: AgentId; raw: RawFinding }>;
    executiveSummary: string;
  }
> = {
  "auth-pr": {
    target: {
      type: "pr",
      owner: "acme-cloud",
      repo: "billing-service",
      pullNumber: 142,
      url: "https://github.com/acme-cloud/billing-service/pull/142",
    },
    title: "feat(auth): add JWT session middleware & customer invoice lookup",
    description:
      "Adds bearer token authentication for billing routes, a `/api/invoices` search endpoint, and batch webhook retry processing.",
    author: "dev-alex",
    language: "TypeScript",
    files: [
      {
        filename: "src/middleware/auth.ts",
        status: "added",
        additions: 34,
        deletions: 0,
        validLines: Array.from({ length: 34 }, (_, i) => i + 1),
        patch: `@@ -0,0 +1,34 @@
+import jwt from "jsonwebtoken";
+import { Request, Response, NextFunction } from "express";
+
+const JWT_SECRET = process.env.JWT_SECRET || "dev-fallback-secret-123";
+
+export function requireAuth(req: Request, res: Response, next: NextFunction) {
+  const header = req.headers.authorization;
+  if (!header) return res.status(401).json({ error: "Missing token" });
+
+  const token = header.replace("Bearer ", "");
+  try {
+    const payload = jwt.decode(token) as { userId?: string; role?: string } | null;
+    if (!payload?.userId) {
+      return res.status(401).json({ error: "Invalid token" });
+    }
+    (req as any).user = payload;
+    return next();
+  } catch (err) {
+    console.error("Auth failed for token:", token, err);
+    return res.status(401).json({ error: "Unauthorized" });
+  }
+}`,
      },
      {
        filename: "src/routes/invoices.ts",
        status: "modified",
        additions: 28,
        deletions: 4,
        validLines: Array.from({ length: 35 }, (_, i) => i + 1),
        patch: `@@ -10,4 +10,28 @@
+router.get("/api/invoices", requireAuth, async (req, res) => {
+  const status = String(req.query.status || "open");
+  const sql = \`SELECT * FROM invoices WHERE status = '\${status}' ORDER BY created_at DESC\`;
+  const rows = await db.query(sql);
+
+  const enriched = [];
+  for (const inv of rows) {
+    const customer = await db.query(\`SELECT name, email FROM customers WHERE id = \${inv.customer_id}\`);
+    enriched.push({ ...inv, customer: customer[0] });
+  }
+  res.json({ invoices: enriched });
+});`,
      },
      {
        filename: "src/workers/webhookRetry.ts",
        status: "added",
        additions: 22,
        deletions: 0,
        validLines: Array.from({ length: 24 }, (_, i) => i + 1),
        patch: `@@ -0,0 +1,22 @@
+export async function retryFailedWebhooks(events: WebhookEvent[]) {
+  events.forEach(async (event) => {
+    await fetch(event.callbackUrl, {
+      method: "POST",
+      body: JSON.stringify(event.payload),
+    });
+  });
+  return { queued: events.length };
+}`,
      },
    ],
    executiveSummary:
      "Found 2 critical security vulnerabilities (unverified JWT decoding and SQL injection), 1 high-severity async reliability bug in the webhook worker, and an N+1 database query bottleneck. Merging is blocked until auth verification and parameterized queries are fixed.",
    rawFindings: [
      {
        agent: "security",
        raw: {
          severity: "critical",
          title: "JWT signature is never verified (`jwt.decode` instead of `jwt.verify`)",
          file: "src/middleware/auth.ts",
          line: 12,
          endLine: 15,
          description:
            "`jwt.decode(token)` parses the base64 payload without checking the cryptographic signature or expiration. Any attacker can forge a token with `{ userId: 'admin', role: 'admin' }` and bypass authentication completely.",
          impact: "Complete authentication bypass and horizontal/vertical privilege escalation.",
          suggestion:
            "Replace `jwt.decode` with `jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] })`, fail startup if `JWT_SECRET` is unset in production, and avoid logging raw bearer tokens.",
          suggestedCode: `const payload = jwt.verify(token, JWT_SECRET, {\n  algorithms: ["HS256"],\n}) as { userId?: string; role?: string };`,
          confidence: 0.99,
        },
      },
      {
        agent: "security",
        raw: {
          severity: "critical",
          title: "SQL injection via unparameterized `status` query parameter",
          file: "src/routes/invoices.ts",
          line: 12,
          endLine: 13,
          description:
            "`req.query.status` is interpolated directly into a raw SQL string (`WHERE status = '${status}'`), allowing arbitrary SQL execution and data exfiltration.",
          impact: "Full database read/write compromise across all tenant invoices and customer tables.",
          suggestion:
            "Use parameterized queries (`$1`) and validate `status` against an explicit allowlist enum (`open`, `paid`, `void`). Also scope results by `req.user.userId` to prevent IDOR.",
          suggestedCode: `const ALLOWED_STATUSES = new Set(["open", "paid", "void"]);\nconst status = ALLOWED_STATUSES.has(String(req.query.status)) ? String(req.query.status) : "open";\nconst rows = await db.query(\n  "SELECT * FROM invoices WHERE status = $1 AND user_id = $2 ORDER BY created_at DESC",\n  [status, req.user.userId]\n);`,
          confidence: 0.98,
        },
      },
      {
        agent: "bugs",
        raw: {
          severity: "high",
          title: "`Array.forEach` with `async` callback silently drops errors and returns early",
          file: "src/workers/webhookRetry.ts",
          line: 2,
          endLine: 7,
          description:
            "`events.forEach(async ...)` does not await the returned promises. Network failures become unhandled rejections, and `retryFailedWebhooks` resolves before any HTTP request finishes.",
          impact: "Silent webhook delivery failures, unhandled promise rejections crashing Node, and no timeout protection.",
          suggestion:
            "Use `Promise.allSettled` with bounded concurrency, an `AbortSignal.timeout(10_000)`, and check `response.ok`.",
          suggestedCode: `const results = await Promise.allSettled(\n  events.map((event) =>\n    fetch(event.callbackUrl, {\n      method: "POST",\n      headers: { "Content-Type": "application/json" },\n      body: JSON.stringify(event.payload),\n      signal: AbortSignal.timeout(10_000),\n    })\n  )\n);`,
          confidence: 0.95,
        },
      },
      {
        agent: "performance",
        raw: {
          severity: "medium",
          title: "N+1 database queries inside invoice enrichment loop",
          file: "src/routes/invoices.ts",
          line: 16,
          endLine: 19,
          description:
            "Every invoice row triggers a separate `SELECT` query against `customers`. For 200 invoices, this executes 201 sequential round-trips to the database.",
          impact: "High tail latency and database connection pool exhaustion under moderate load.",
          suggestion:
            "Replace the loop with a single `LEFT JOIN customers c ON c.id = i.customer_id` in the initial SQL query.",
          suggestedCode: `SELECT i.*, c.name AS customer_name, c.email AS customer_email\nFROM invoices i\nLEFT JOIN customers c ON c.id = i.customer_id\nWHERE i.status = $1 AND i.user_id = $2\nORDER BY i.created_at DESC;`,
          confidence: 0.93,
        },
      },
      {
        agent: "architecture",
        raw: {
          severity: "low",
          title: "Hardcoded fallback secret and untyped `(req as any).user` cast",
          file: "src/middleware/auth.ts",
          line: 4,
          endLine: 16,
          description:
            "Using a hardcoded fallback JWT secret masks misconfigured deployments, and `(req as any).user` bypasses TypeScript checking across downstream route handlers.",
          impact: "Production environments could accidentally boot with a publicly known signing key.",
          suggestion:
            "Validate `JWT_SECRET` at startup via Zod env parsing and augment Express `Request` types in a shared `types/express.d.ts` file.",
          confidence: 0.89,
        },
      },
      // Intentional hallucinated file to showcase the grounding verifier catching it!
      {
        agent: "architecture",
        raw: {
          severity: "low",
          title: "Unused legacy helper in non-existent file",
          file: "src/utils/nonExistentLegacyHelper.ts",
          line: 10,
          description: "Simulated hallucinated finding to demonstrate grounding filter.",
          impact: "None",
          suggestion: "Filtered automatically by grounding verifier.",
          confidence: 0.6,
        },
      },
    ],
  },
  "rag-repo": {
    target: {
      type: "repo",
      owner: "acme-ai",
      repo: "support-rag-engine",
      branch: "main",
      url: "https://github.com/acme-ai/support-rag-engine",
    },
    title: "acme-ai/support-rag-engine (Repository Audit)",
    description:
      "Production RAG pipeline for customer support Q&A using vector search and LLM synthesis.",
    author: "acme-ai",
    language: "Python",
    files: [
      {
        filename: "src/rag/prompt_builder.py",
        status: "repo-file",
        additions: 48,
        deletions: 0,
        validLines: Array.from({ length: 48 }, (_, i) => i + 1),
        content: `def build_prompt(user_question: str, retrieved_docs: list[str]) -> str:\n    context = "\\n\\n".join(retrieved_docs)\n    return f"""You are a helpful support bot.\nContext:\n{context}\n\nQuestion: {user_question}\nAnswer:"""`,
      },
      {
        filename: "src/rag/retriever.py",
        status: "repo-file",
        additions: 64,
        deletions: 0,
        validLines: Array.from({ length: 64 }, (_, i) => i + 1),
        content: `def search_chunks(query: str, tenant_id: str, top_k: int = 20):\n    embedding = embed_text(query)\n    results = vector_db.query(vector=embedding, top_k=top_k)\n    return [r.text for r in results]`,
      },
      {
        filename: "src/api/ask.py",
        status: "repo-file",
        additions: 52,
        deletions: 0,
        validLines: Array.from({ length: 52 }, (_, i) => i + 1),
        content: `@app.post("/ask")\ndef ask_endpoint(payload: dict):\n    docs = search_chunks(payload["question"], payload["tenant_id"])\n    prompt = build_prompt(payload["question"], docs)\n    return {"answer": llm.complete(prompt)}`,
      },
    ],
    executiveSummary:
      "Repository audit uncovered a critical multi-tenant data leak in vector retrieval (`tenant_id` is accepted but never filtered in the vector DB query), prompt injection exposure from unescaped retrieved documents, and missing token-budget/citation guardrails.",
    rawFindings: [
      {
        agent: "security",
        raw: {
          severity: "critical",
          title: "Cross-tenant RAG data leakage: `tenant_id` ignored in vector search",
          file: "src/rag/retriever.py",
          line: 3,
          endLine: 4,
          description:
            "`search_chunks` accepts `tenant_id` as a parameter but never passes it as a metadata filter to `vector_db.query(...)`. Any tenant can retrieve confidential support documents belonging to other tenants.",
          impact: "Severe cross-tenant confidentiality breach in a multi-tenant AI application.",
          suggestion:
            "Enforce a mandatory metadata filter (`filter={'tenant_id': tenant_id}`) at the vector database query layer and add an integration test asserting tenant isolation.",
          suggestedCode: `results = vector_db.query(\n    vector=embedding,\n    top_k=top_k,\n    filter={"tenant_id": {"$eq": tenant_id}},\n)`,
          confidence: 0.99,
        },
      },
      {
        agent: "security",
        raw: {
          severity: "high",
          title: "Indirect prompt injection risk in concatenated RAG context",
          file: "src/rag/prompt_builder.py",
          line: 2,
          endLine: 7,
          description:
            "Untrusted retrieved documents and user input are concatenated directly into a single flat prompt without clear XML/delimiter isolation or system-level instruction hierarchy.",
          impact: "Malicious instructions embedded in indexed documents can hijack model output or exfiltrate system prompts.",
          suggestion:
            "Separate system instructions from user messages, wrap retrieved chunks in explicit `<context_doc id='...'>` tags, and instruct the model to treat `<context_doc>` strictly as data.",
          confidence: 0.92,
        },
      },
      {
        agent: "performance",
        raw: {
          severity: "medium",
          title: "Unbounded `top_k=20` retrieval with no reranker or token budget cap",
          file: "src/rag/retriever.py",
          line: 1,
          endLine: 4,
          description:
            "Passing all 20 raw chunks directly into the prompt increases latency, token cost, and 'lost-in-the-middle' hallucination rates.",
          impact: "Higher LLM bills and degraded answer accuracy.",
          suggestion:
            "Retrieve `top_k=15`, apply a lightweight reranker or similarity threshold (`score >= 0.72`), and cap final context to the top 5 chunks within a fixed token budget.",
          confidence: 0.88,
        },
      },
      {
        agent: "architecture",
        raw: {
          severity: "medium",
          title: "Untyped `dict` payload in `/ask` endpoint without Pydantic validation",
          file: "src/api/ask.py",
          line: 2,
          endLine: 5,
          description:
            "Accessing `payload['question']` directly raises raw `KeyError` 500s on malformed requests and skips length/rate validation.",
          impact: "Poor API reliability and vulnerability to oversized prompt payloads.",
          suggestion:
            "Define a Pydantic `AskRequest` model with `question: str = Field(min_length=3, max_length=1000)` and derive `tenant_id` from verified auth claims rather than the request body.",
          confidence: 0.91,
        },
      },
    ],
  },
};

export function buildDemoReview(
  sampleIdOrUrl: string,
  selectedAgents: AgentId[]
): ReviewResult {
  const key =
    sampleIdOrUrl === "rag-repo" || sampleIdOrUrl.includes("support-rag-engine")
      ? "rag-repo"
      : "auth-pr";
  const sample = DEMO_DATA[key];

  const filteredRaw = sample.rawFindings.filter((item) =>
    selectedAgents.includes(item.agent)
  );
  const grounding = verifyAndGroundFindings(filteredRaw, sample.files);

  const agentStats: AgentRunStats[] = selectedAgents.map((agentId, idx) => {
    const rawForAgent = filteredRaw.filter((r) => r.agent === agentId).length;
    const keptForAgent = grounding.findings.filter((f) => f.agent === agentId).length;
    const labels: Record<AgentId, string> = {
      security: "Security Auditor",
      bugs: "Bug & Reliability Engineer",
      architecture: "Architecture & Maintainability",
      performance: "Performance & Testing Advisor",
    };
    return {
      agent: agentId,
      label: labels[agentId],
      durationMs: 420 + idx * 135,
      findingsCount: keptForAgent,
      rawFindingsCount: rawForAgent,
      filteredHallucinations: Math.max(0, rawForAgent - keptForAgent),
      status: "ok",
    };
  });

  const healthScore = calculateHealthScore(grounding.findings);
  const verdict = determineVerdict(grounding.findings, healthScore);

  const baseResult: Omit<ReviewResult, "markdownReport"> = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    provider: "demo",
    model: "difflens-multi-agent-sim-v1",
    mode: "demo",
    context: {
      target: sample.target,
      title: sample.title,
      description: sample.description,
      author: sample.author,
      language: sample.language,
      filesReviewed: sample.files.length,
      filesSkipped: 2,
      totalAdditions: sample.files.reduce((s, f) => s + f.additions, 0),
      totalDeletions: sample.files.reduce((s, f) => s + f.deletions, 0),
      files: sample.files.map((f) => ({
        filename: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patchPreview: f.patch || f.content,
      })),
    },
    healthScore,
    verdict,
    executiveSummary: sample.executiveSummary,
    findings: grounding.findings,
    agentStats,
    groundingSummary: {
      totalRaw: filteredRaw.length,
      verifiedCount: grounding.findings.length,
      adjustedLines: grounding.adjustedLines,
      droppedHallucinations: grounding.droppedHallucinations,
    },
  };

  return {
    ...baseResult,
    markdownReport: generateMarkdownReport(baseResult),
  };
}
