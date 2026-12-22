import { randomUUID } from "crypto";
import { buildContextChunks } from "./chunker.js";
import { buildDemoReview } from "./demo.js";
import { fetchGitHubReviewContext, parseGitHubUrl } from "./github.js";
import {
  calculateHealthScore,
  determineVerdict,
  verifyAndGroundFindings,
} from "./grounding.js";
import { callLlmJson, getProviderMeta } from "./providers.js";
import { generateMarkdownReport } from "./reporter.js";
import {
  AgentId,
  AgentResponseSchema,
  AgentRunStats,
  RawFinding,
  ReviewContext,
  ReviewRequest,
  ReviewResult,
} from "./types.js";

export interface AgentDefinition {
  id: AgentId;
  label: string;
  focus: string;
  systemPrompt: string;
}

const JSON_CONTRACT = `
Return STRICT valid JSON matching this exact schema (no markdown fences, no commentary outside JSON):
{
  "summary": "1-2 sentence executive takeaway from your specialist lens.",
  "findings": [
    {
      "severity": "critical | high | medium | low | info",
      "title": "Concise issue title (max 90 chars)",
      "file": "Exact relative file path from the ### FILE: header",
      "line": 42,
      "endLine": 45,
      "description": "Clear technical explanation grounded in the exact code shown.",
      "impact": "Concrete risk or consequence if left unaddressed.",
      "suggestion": "Actionable fix guidance.",
      "suggestedCode": "Optional short replacement snippet (only when helpful)",
      "confidence": 0.92
    }
  ]
}
Rules:
- ONLY cite files that appear in the provided ### FILE: headers.
- ONLY cite line numbers shown with L<number> in the provided code.
- If no genuine issues exist for your specialty, return { "summary": "...", "findings": [] }.
- Avoid nitpicks; prioritize high-signal, actionable engineering findings.
`.trim();

export const AGENT_DEFINITIONS: Record<AgentId, AgentDefinition> = {
  security: {
    id: "security",
    label: "Security Auditor",
    focus: "OWASP Top 10, injection, auth/authz, hardcoded secrets, unsafe deserialization, SSRF",
    systemPrompt: `You are a Principal Application Security Engineer conducting a focused code review.
Inspect the provided GitHub diff or repository files ONLY for real security vulnerabilities:
- SQL/NoSQL/command/template injection, XSS, SSRF, path traversal
- Broken authentication, missing authorization checks, insecure JWT/session handling
- Hardcoded secrets, tokens, weak cryptography, unsafe randomness
- Sensitive data leaks in logs or error responses
${JSON_CONTRACT}`,
  },
  bugs: {
    id: "bugs",
    label: "Bug & Reliability Engineer",
    focus: "Logic bugs, null/undefined crashes, race conditions, error handling, resource leaks",
    systemPrompt: `You are a Staff Software Engineer specializing in correctness and production reliability.
Inspect the provided GitHub diff or repository files ONLY for functional bugs and reliability risks:
- Edge-case crashes, null/undefined dereferences, off-by-one errors
- Async race conditions, unhandled promise rejections, missing error boundaries
- Resource leaks (unclosed handles, memory growth, missing timeouts/retries)
- State inconsistencies or broken invariants
${JSON_CONTRACT}`,
  },
  architecture: {
    id: "architecture",
    label: "Architecture & Maintainability",
    focus: "Modularity, coupling, separation of concerns, type safety, readability",
    systemPrompt: `You are a Software Architect reviewing code for long-term maintainability and design clarity.
Inspect the provided GitHub diff or repository files for structural improvements:
- Tight coupling, God functions/classes, duplicated business logic
- Weak type safety, leaky abstractions, confusing API boundaries
- Missing input validation at system boundaries or poor configuration hygiene
${JSON_CONTRACT}`,
  },
  performance: {
    id: "performance",
    label: "Performance & Testing Advisor",
    focus: "N+1 queries, hot-path bottlenecks, unnecessary re-renders, missing critical tests",
    systemPrompt: `You are a Performance & Quality Engineer reviewing code for efficiency and testability.
Inspect the provided GitHub diff or repository files for:
- N+1 database/API calls, blocking I/O, O(n^2) loops on unbounded inputs, memory churn
- Unnecessary React re-renders or missing memoization/cleanup on heavy paths
- High-risk logic changes lacking unit/integration test coverage (name exact edge cases to test)
${JSON_CONTRACT}`,
  },
};

export const ALL_AGENT_IDS: AgentId[] = [
  "security",
  "bugs",
  "architecture",
  "performance",
];

/**
 * Safely parses JSON from an LLM response, stripping markdown fences or stray text if needed.
 */
export function extractJsonFromText(raw: string): unknown {
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Strip ```json ... ``` fences
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) {
      return JSON.parse(fenced[1].trim());
    }
    // Extract first top-level JSON object
    const firstBrace = trimmed.indexOf("{");
    const lastBrace = trimmed.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("LLM response did not contain valid JSON.");
  }
}

export async function runReview(request: ReviewRequest): Promise<ReviewResult> {
  const selectedAgents: AgentId[] =
    request.agents && request.agents.length > 0 ? request.agents : ALL_AGENT_IDS;

  if (request.provider === "demo") {
    return buildDemoReview(request.demoSampleId || request.url, selectedAgents);
  }

  const target = parseGitHubUrl(request.url);
  const context = await fetchGitHubReviewContext(target, request.githubToken || process.env.GITHUB_TOKEN);
  return runMultiAgentPipeline(context, request, selectedAgents);
}

export async function runMultiAgentPipeline(
  context: ReviewContext,
  request: ReviewRequest,
  selectedAgents: AgentId[]
): Promise<ReviewResult> {
  const providerMeta = getProviderMeta(request.provider);
  const model = request.model?.trim() || providerMeta.defaultModel;
  const chunks = buildContextChunks(context);
  // Cap chunks per review to keep free-tier rate limits happy
  const activeChunks = chunks.slice(0, 3);

  const agentStats: AgentRunStats[] = [];
  const allRawFindings: Array<{ agent: AgentId; raw: RawFinding }> = [];
  const summaries: string[] = [];

  await Promise.all(
    selectedAgents.map(async (agentId) => {
      const def = AGENT_DEFINITIONS[agentId];
      const start = Date.now();
      let rawCount = 0;

      try {
        for (const chunk of activeChunks) {
          const responseText = await callLlmJson({
            provider: request.provider,
            model,
            apiKey: request.apiKey,
            ollamaUrl: request.ollamaUrl,
            systemPrompt: def.systemPrompt,
            userPrompt: chunk.content,
          });

          const parsedJson = extractJsonFromText(responseText);
          const validated = AgentResponseSchema.parse(parsedJson);
          if (validated.summary) {
            summaries.push(`${def.label}: ${validated.summary}`);
          }
          for (const f of validated.findings) {
            allRawFindings.push({ agent: agentId, raw: f });
            rawCount += 1;
          }
        }

        agentStats.push({
          agent: agentId,
          label: def.label,
          durationMs: Date.now() - start,
          findingsCount: rawCount,
          rawFindingsCount: rawCount,
          filteredHallucinations: 0,
          status: "ok",
        });
      } catch (err) {
        agentStats.push({
          agent: agentId,
          label: def.label,
          durationMs: Date.now() - start,
          findingsCount: 0,
          rawFindingsCount: 0,
          filteredHallucinations: 0,
          status: "error",
          error: err instanceof Error ? err.message : String(err),
        });
      }
    })
  );

  // If every single agent errored, bubble up the first error clearly
  if (agentStats.every((s) => s.status === "error")) {
    throw new Error(agentStats[0]?.error || "All AI review agents failed.");
  }

  const grounding = verifyAndGroundFindings(allRawFindings, context.files);

  // Update per-agent post-grounding counts
  for (const stat of agentStats) {
    const keptForAgent = grounding.findings.filter((f) => f.agent === stat.agent).length;
    stat.findingsCount = keptForAgent;
    stat.filteredHallucinations = Math.max(0, stat.rawFindingsCount - keptForAgent);
  }

  const healthScore = calculateHealthScore(grounding.findings);
  const verdict = determineVerdict(grounding.findings, healthScore);
  const executiveSummary =
    summaries.length > 0
      ? summaries.slice(0, 3).join(" ")
      : `Completed multi-agent review across ${context.files.length} files with ${grounding.findings.length} verified findings.`;

  const baseResult: Omit<ReviewResult, "markdownReport"> = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    provider: request.provider,
    model,
    mode: "live",
    context: {
      target: context.target,
      title: context.title,
      description: context.description,
      author: context.author,
      language: context.language,
      filesReviewed: context.files.length,
      filesSkipped: context.skippedFiles.length,
      totalAdditions: context.totalAdditions,
      totalDeletions: context.totalDeletions,
      files: context.files.map((f) => ({
        filename: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patchPreview: (f.patch || f.content || "").slice(0, 3500),
      })),
    },
    healthScore,
    verdict,
    executiveSummary,
    findings: grounding.findings,
    agentStats,
    groundingSummary: {
      totalRaw: allRawFindings.length,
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
