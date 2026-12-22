import { z } from "zod";

export type ProviderId =
  | "demo"
  | "gemini"
  | "groq"
  | "openrouter"
  | "ollama"
  | "openai";

export type AgentId = "security" | "bugs" | "architecture" | "performance";

export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type Verdict = "APPROVE" | "COMMENT" | "REQUEST_CHANGES";

export type ParsedGitHubTarget =
  | {
      type: "pr";
      owner: string;
      repo: string;
      pullNumber: number;
      url: string;
    }
  | {
      type: "repo";
      owner: string;
      repo: string;
      branch?: string;
      url: string;
    };

export interface FileChange {
  filename: string;
  status: "added" | "modified" | "removed" | "renamed" | "repo-file";
  additions: number;
  deletions: number;
  patch?: string;
  content?: string;
  validLines: number[];
}

export interface ReviewContext {
  target: ParsedGitHubTarget;
  title: string;
  description: string;
  author?: string;
  baseBranch?: string;
  headBranch?: string;
  language?: string;
  stars?: number;
  files: FileChange[];
  skippedFiles: string[];
  totalAdditions: number;
  totalDeletions: number;
}

export const RawFindingSchema = z.object({
  severity: z.enum(["critical", "high", "medium", "low", "info"]),
  title: z.string().min(3).max(160),
  file: z.string().min(1),
  line: z.number().int().positive().nullable().optional(),
  endLine: z.number().int().positive().nullable().optional(),
  description: z.string().min(5),
  impact: z.string().min(3),
  suggestion: z.string().min(3),
  suggestedCode: z.string().nullable().optional(),
  confidence: z.number().min(0).max(1).default(0.8),
});

export const AgentResponseSchema = z.object({
  summary: z.string().optional(),
  findings: z.array(RawFindingSchema).default([]),
});

export type RawFinding = z.infer<typeof RawFindingSchema>;

export interface Finding {
  id: string;
  agent: AgentId;
  severity: Severity;
  title: string;
  file: string;
  line?: number;
  endLine?: number;
  description: string;
  impact: string;
  suggestion: string;
  suggestedCode?: string;
  confidence: number;
  grounded: boolean;
  groundingNote?: string;
}

export interface AgentRunStats {
  agent: AgentId;
  label: string;
  durationMs: number;
  findingsCount: number;
  rawFindingsCount: number;
  filteredHallucinations: number;
  status: "ok" | "error";
  error?: string;
}

export interface ReviewRequest {
  url: string;
  provider: ProviderId;
  model?: string;
  apiKey?: string;
  ollamaUrl?: string;
  githubToken?: string;
  agents?: AgentId[];
  demoSampleId?: string;
}

export interface ReviewResult {
  id: string;
  createdAt: string;
  provider: ProviderId;
  model: string;
  mode: "live" | "demo";
  context: {
    target: ParsedGitHubTarget;
    title: string;
    description: string;
    author?: string;
    language?: string;
    filesReviewed: number;
    filesSkipped: number;
    totalAdditions: number;
    totalDeletions: number;
    files: Array<{
      filename: string;
      status: FileChange["status"];
      additions: number;
      deletions: number;
      patchPreview?: string;
    }>;
  };
  healthScore: number;
  verdict: Verdict;
  executiveSummary: string;
  findings: Finding[];
  agentStats: AgentRunStats[];
  groundingSummary: {
    totalRaw: number;
    verifiedCount: number;
    adjustedLines: number;
    droppedHallucinations: number;
  };
  markdownReport: string;
}

export interface ProviderMetadata {
  id: ProviderId;
  name: string;
  badge: string;
  description: string;
  requiresKey: boolean;
  defaultModel: string;
  suggestedModels: string[];
  signupUrl?: string;
}
