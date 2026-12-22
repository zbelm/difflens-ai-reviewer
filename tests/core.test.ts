import { describe, expect, it } from "vitest";
import { extractJsonFromText } from "../src/core/agents.js";
import { buildContextChunks } from "../src/core/chunker.js";
import { buildDemoReview } from "../src/core/demo.js";
import {
  annotatePatchWithLineNumbers,
  extractValidLinesFromPatch,
  parseGitHubUrl,
  shouldIgnoreFile,
} from "../src/core/github.js";
import {
  calculateHealthScore,
  determineVerdict,
  verifyAndGroundFindings,
} from "../src/core/grounding.js";
import { FileChange, ReviewContext } from "../src/core/types.js";

describe("GitHub URL & Diff Parser", () => {
  it("parses PR URLs, repo URLs, and shorthands", () => {
    expect(parseGitHubUrl("https://github.com/octocat/hello-world/pull/42")).toEqual({
      type: "pr",
      owner: "octocat",
      repo: "hello-world",
      pullNumber: 42,
      url: "https://github.com/octocat/hello-world/pull/42",
    });

    expect(parseGitHubUrl("octocat/hello-world#7")).toMatchObject({
      type: "pr",
      owner: "octocat",
      repo: "hello-world",
      pullNumber: 7,
    });

    expect(parseGitHubUrl("https://github.com/octocat/hello-world/tree/dev")).toMatchObject({
      type: "repo",
      owner: "octocat",
      repo: "hello-world",
      branch: "dev",
    });

    expect(parseGitHubUrl("octocat/hello-world")).toMatchObject({
      type: "repo",
      owner: "octocat",
      repo: "hello-world",
    });
  });

  it("rejects invalid hosts and empty inputs", () => {
    expect(() => parseGitHubUrl("")).toThrow();
    expect(() => parseGitHubUrl("https://gitlab.com/foo/bar")).toThrow(/Unsupported host/i);
  });

  it("extracts valid target-file line numbers from unified diffs", () => {
    const patch = [
      "@@ -10,4 +10,5 @@",
      " const a = 1;",
      "-const b = 2;",
      "+const b = 3;",
      "+const c = 4;",
      " export { a, b, c };",
    ].join("\n");

    expect(extractValidLinesFromPatch(patch)).toEqual([10, 11, 12, 13]);
    const annotated = annotatePatchWithLineNumbers(patch);
    expect(annotated).toContain("L11 | +const b = 3;");
    expect(annotated).toContain("     | -const b = 2;");
  });

  it("ignores noisy lockfiles, assets, and build artifacts", () => {
    expect(shouldIgnoreFile("package-lock.json")).toBe(true);
    expect(shouldIgnoreFile("web/dist/app.min.js")).toBe(true);
    expect(shouldIgnoreFile("assets/logo.png")).toBe(true);
    expect(shouldIgnoreFile("src/middleware/auth.ts")).toBe(false);
    expect(shouldIgnoreFile("src/rag/retriever.py")).toBe(false);
  });
});

describe("Token-Budget Chunker", () => {
  it("splits large file sets into multiple chunks without dropping files", () => {
    const context: ReviewContext = {
      target: {
        type: "repo",
        owner: "acme",
        repo: "big-app",
        url: "https://github.com/acme/big-app",
      },
      title: "Big App",
      description: "Test repo",
      files: [
        {
          filename: "src/a.ts",
          status: "repo-file",
          additions: 10,
          deletions: 0,
          content: "const a = 1;\n".repeat(120),
          validLines: [1, 2, 3],
        },
        {
          filename: "src/b.ts",
          status: "repo-file",
          additions: 10,
          deletions: 0,
          content: "const b = 2;\n".repeat(120),
          validLines: [1, 2, 3],
        },
      ],
      skippedFiles: [],
      totalAdditions: 20,
      totalDeletions: 0,
    };

    const chunks = buildContextChunks(context, 3000);
    expect(chunks.length).toBe(2);
    expect(chunks[0].files).toEqual(["src/a.ts"]);
    expect(chunks[1].files).toEqual(["src/b.ts"]);
  });
});

describe("Anti-Hallucination Grounding & Scoring", () => {
  const sampleFiles: FileChange[] = [
    {
      filename: "src/auth.ts",
      status: "modified",
      additions: 10,
      deletions: 2,
      validLines: [10, 11, 12, 13, 14, 15],
    },
  ];

  it("drops hallucinated files, adjusts near-miss lines, and deduplicates", () => {
    const outcome = verifyAndGroundFindings(
      [
        {
          agent: "security",
          raw: {
            severity: "critical",
            title: "JWT signature bypass in auth middleware",
            file: "src/auth.ts",
            line: 17, // 2 lines away from L15 -> should clamp to L15
            description: "Token decoded without signature check.",
            impact: "Auth bypass",
            suggestion: "Use jwt.verify",
            confidence: 0.95,
          },
        },
        {
          agent: "bugs",
          raw: {
            severity: "high",
            title: "JWT signature bypass in auth middleware",
            file: "src/auth.ts",
            line: 15,
            description: "Duplicate finding from second agent.",
            impact: "Auth bypass",
            suggestion: "Use jwt.verify",
            confidence: 0.85,
          },
        },
        {
          agent: "architecture",
          raw: {
            severity: "low",
            title: "Hallucinated file issue",
            file: "src/does-not-exist.ts",
            line: 5,
            description: "This file is not in the diff.",
            impact: "None",
            suggestion: "Ignore",
            confidence: 0.5,
          },
        },
      ],
      sampleFiles
    );

    expect(outcome.droppedHallucinations).toBe(1);
    expect(outcome.adjustedLines).toBe(1);
    expect(outcome.findings).toHaveLength(1);
    expect(outcome.findings[0].severity).toBe("critical");
    expect(outcome.findings[0].line).toBe(15);
    expect(outcome.findings[0].groundingNote).toContain("L15");

    const score = calculateHealthScore(outcome.findings);
    expect(score).toBe(76);
    expect(determineVerdict(outcome.findings, score)).toBe("REQUEST_CHANGES");
  });
});

describe("JSON Extractor & Demo Engine", () => {
  it("parses fenced and inline JSON from LLM responses", () => {
    expect(extractJsonFromText('```json\n{"findings": []}\n```')).toEqual({
      findings: [],
    });
    expect(extractJsonFromText('Here is the result: {"summary":"ok","findings":[]}')).toEqual({
      summary: "ok",
      findings: [],
    });
  });

  it("produces grounded demo reviews with markdown reports", () => {
    const prDemo = buildDemoReview("auth-pr", ["security", "bugs", "architecture", "performance"]);
    expect(prDemo.mode).toBe("demo");
    expect(prDemo.verdict).toBe("REQUEST_CHANGES");
    expect(prDemo.groundingSummary.droppedHallucinations).toBe(1);
    expect(prDemo.markdownReport).toContain("# DiffLens AI Code Review");

    const repoDemo = buildDemoReview("rag-repo", ["security", "performance"]);
    expect(repoDemo.context.target.type).toBe("repo");
    expect(repoDemo.findings.some((f) => f.title.includes("Cross-tenant RAG"))).toBe(true);
  });
});
