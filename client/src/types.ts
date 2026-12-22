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

export interface AgentMetadata {
  id: AgentId;
  label: string;
  focus: string;
}

export interface DemoSample {
  id: string;
  label: string;
  type: "pr" | "repo";
  url: string;
  description: string;
}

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

export interface ReviewResult {
  id: string;
  createdAt: string;
  provider: ProviderId;
  model: string;
  mode: "live" | "demo";
  context: {
    target: {
      type: "pr" | "repo";
      owner: string;
      repo: string;
      pullNumber?: number;
      branch?: string;
      url: string;
    };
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
      status: string;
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
