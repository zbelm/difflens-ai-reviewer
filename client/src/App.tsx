import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  GitPullRequest,
  KeyRound,
  Loader2,
  Play,
  Settings2,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { FindingCard } from "./components/FindingCard";
import { HealthGauge } from "./components/HealthGauge";
import {
  AgentId,
  AgentMetadata,
  DemoSample,
  ProviderId,
  ProviderMetadata,
  ReviewResult,
  Severity,
} from "./types";

const DEFAULT_AGENTS: AgentId[] = [
  "security",
  "bugs",
  "architecture",
  "performance",
];

const VERDICT_BADGE = {
  APPROVE: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  COMMENT: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  REQUEST_CHANGES: "border-rose-500/40 bg-rose-500/15 text-rose-300",
};

export function App() {
  const [url, setUrl] = useState(
    "https://github.com/acme-cloud/billing-service/pull/142"
  );
  const [providers, setProviders] = useState<ProviderMetadata[]>([]);
  const [agentsMeta, setAgentsMeta] = useState<AgentMetadata[]>([]);
  const [demoSamples, setDemoSamples] = useState<DemoSample[]>([]);

  const [provider, setProvider] = useState<ProviderId>("demo");
  const [model, setModel] = useState<string>("");
  const [apiKey, setApiKey] = useState<string>(
    () => localStorage.getItem("difflens_api_key") || ""
  );
  const [ollamaUrl, setOllamaUrl] = useState<string>("http://localhost:11434");
  const [githubToken, setGithubToken] = useState<string>(
    () => localStorage.getItem("difflens_gh_token") || ""
  );
  const [selectedAgents, setSelectedAgents] = useState<AgentId[]>(DEFAULT_AGENTS);
  const [showConfig, setShowConfig] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReviewResult | null>(null);

  const [activeTab, setActiveTab] = useState<"findings" | "files" | "markdown">(
    "findings"
  );
  const [severityFilter, setSeverityFilter] = useState<Severity | "all">("all");
  const [agentFilter, setAgentFilter] = useState<AgentId | "all">("all");
  const [copiedReport, setCopiedReport] = useState<boolean>(false);

  useEffect(() => {
    Promise.all([
      fetch("/api/providers").then((r) => r.json()),
      fetch("/api/demo-samples").then((r) => r.json()),
    ])
      .then(([provData, sampleData]) => {
        setProviders(provData.providers || []);
        setAgentsMeta(provData.agents || []);
        setDemoSamples(sampleData.samples || []);
      })
      .catch(() => {
        setError("Could not reach backend API. Make sure the server is running on port 3001.");
      });
  }, []);

  const activeProviderMeta = useMemo(
    () => providers.find((p) => p.id === provider),
    [providers, provider]
  );

  const handleProviderChange = (next: ProviderId) => {
    setProvider(next);
    const meta = providers.find((p) => p.id === next);
    setModel(meta?.defaultModel || "");
  };

  const toggleAgent = (id: AgentId) => {
    setSelectedAgents((prev) =>
      prev.includes(id)
        ? prev.length > 1
          ? prev.filter((a) => a !== id)
          : prev
        : [...prev, id]
    );
  };

  const runReviewRequest = async (override?: {
    url?: string;
    provider?: ProviderId;
    demoSampleId?: string;
  }) => {
    const targetUrl = override?.url ?? url;
    const targetProvider = override?.provider ?? provider;

    setLoading(true);
    setError(null);

    if (apiKey) localStorage.setItem("difflens_api_key", apiKey);
    if (githubToken) localStorage.setItem("difflens_gh_token", githubToken);

    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: targetUrl,
          provider: targetProvider,
          model: model || undefined,
          apiKey: apiKey || undefined,
          ollamaUrl: targetProvider === "ollama" ? ollamaUrl : undefined,
          githubToken: githubToken || undefined,
          agents: selectedAgents,
          demoSampleId: override?.demoSampleId,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Review request failed.");
      }

      setResult(data as ReviewResult);
      setActiveTab("findings");
      setSeverityFilter("all");
      setAgentFilter("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error.");
    } finally {
      setLoading(false);
    }
  };

  const filteredFindings = useMemo(() => {
    if (!result) return [];
    return result.findings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (agentFilter !== "all" && f.agent !== agentFilter) return false;
      return true;
    });
  }, [result, severityFilter, agentFilter]);

  const severityCounts = useMemo(() => {
    const counts: Record<Severity, number> = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
    };
    if (!result) return counts;
    for (const f of result.findings) {
      counts[f.severity] += 1;
    }
    return counts;
  }, [result]);

  const handleCopyMarkdown = async () => {
    if (!result) return;
    await navigator.clipboard.writeText(result.markdownReport);
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1800);
  };

  const handleDownloadMarkdown = () => {
    if (!result) return;
    const blob = new Blob([result.markdownReport], { type: "text/markdown" });
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = `difflens-review-${result.context.target.repo}.md`;
    a.click();
    URL.revokeObjectURL(href);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/20">
              <GitPullRequest className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-white">
                  DiffLens AI
                </h1>
                <span className="rounded-full border border-indigo-500/40 bg-indigo-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                  Multi-Agent Reviewer
                </span>
              </div>
              <p className="text-xs text-slate-400">
                GitHub PR & Repository Code Review · Free-Tier & Local LLM Ready
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowConfig((v) => !v)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800"
          >
            <Settings2 className="h-4 w-4 text-indigo-400" />
            <span>
              {activeProviderMeta?.name || "Demo Mode"}
            </span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {/* Hero Input Card */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-b from-slate-900 to-slate-900/60 p-6 shadow-xl">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="github-url"
                className="text-sm font-medium text-slate-200"
              >
                GitHub Pull Request or Repository URL
              </label>
              <span className="text-xs text-slate-400">
                Supports <code className="text-indigo-300">github.com/owner/repo/pull/123</code> or{" "}
                <code className="text-indigo-300">owner/repo</code>
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runReviewRequest();
              }}
              className="flex flex-col gap-3 sm:flex-row"
            >
              <input
                id="github-url"
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://github.com/owner/repo/pull/123"
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 font-mono text-sm text-white placeholder-slate-500 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Reviewing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Run AI Review
                  </>
                )}
              </button>
            </form>

            {/* Quick Demo Chips */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-xs font-medium text-slate-400">
                Instant Demos (No API Key):
              </span>
              {demoSamples.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setUrl(sample.url);
                    setProvider("demo");
                    runReviewRequest({
                      url: sample.url,
                      provider: "demo",
                      demoSampleId: sample.id,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-indigo-500/60 hover:bg-slate-800"
                >
                  <Play className="h-3 w-3 text-cyan-400" />
                  {sample.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowConfig((v) => !v)}
                className="ml-auto text-xs font-medium text-indigo-400 hover:text-indigo-300"
              >
                {showConfig ? "Hide AI & Agent Settings" : "Configure Free AI Provider / Agents →"}
              </button>
            </div>
          </div>

          {/* Collapsible Provider & Agent Configuration */}
          {showConfig && (
            <div className="mt-6 space-y-6 border-t border-slate-800 pt-6">
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  1. Choose AI Provider (No Subscription Required)
                </h2>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {providers.map((p) => {
                    const selected = p.id === provider;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleProviderChange(p.id)}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          selected
                            ? "border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500/40"
                            : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">
                            {p.name}
                          </span>
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {p.badge}
                          </span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                          {p.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {provider !== "demo" && (
                <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 md:grid-cols-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300">
                      Model
                    </label>
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={activeProviderMeta?.defaultModel}
                      list="suggested-models"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-indigo-500"
                    />
                    <datalist id="suggested-models">
                      {activeProviderMeta?.suggestedModels.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>

                  {activeProviderMeta?.requiresKey ? (
                    <div>
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1 text-xs font-medium text-slate-300">
                          <KeyRound className="h-3.5 w-3.5 text-indigo-400" />
                          API Key (BYOK)
                        </label>
                        {activeProviderMeta.signupUrl && (
                          <a
                            href={activeProviderMeta.signupUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                          >
                            Get free key
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <input
                        type="password"
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder="Paste key or set in .env"
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-medium text-slate-300">
                        Ollama Server URL
                      </label>
                      <input
                        type="text"
                        value={ollamaUrl}
                        onChange={(e) => setOllamaUrl(e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-slate-300">
                      GitHub Token (Optional — raises rate limit)
                    </label>
                    <input
                      type="password"
                      value={githubToken}
                      onChange={(e) => setGithubToken(e.target.value)}
                      placeholder="ghp_... (optional for public repos)"
                      className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs text-white outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
              )}

              <div>
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  2. Active Specialist Review Agents
                </h2>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {agentsMeta.map((agent) => {
                    const active = selectedAgents.includes(agent.id);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => toggleAgent(agent.id)}
                        className={`rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-cyan-500/60 bg-cyan-500/10"
                            : "border-slate-800 bg-slate-950/50 opacity-60 hover:opacity-100"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-white">
                            {agent.label}
                          </span>
                          <CheckCircle2
                            className={`h-4 w-4 ${active ? "text-cyan-400" : "text-slate-600"}`}
                          />
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-slate-400">
                          {agent.focus}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Error Alert */}
        {error && (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>
              <p className="font-semibold">Review Error</p>
              <p className="mt-0.5 text-xs text-rose-200/90">{error}</p>
            </div>
          </div>
        )}

        {/* Empty State */}
        {!result && !loading && (
          <section className="mt-10 grid gap-4 md:grid-cols-3">
            {[
              {
                title: "Multi-Agent Specialist Pipeline",
                body: "Runs parallel Security, Bug/Reliability, Architecture, and Performance agents with strict Zod JSON contracts.",
              },
              {
                title: "Anti-Hallucination Grounding Guard",
                body: "Verifies every finding against actual fetched files and diff line numbers—filtering fabricated file paths automatically.",
              },
              {
                title: "Web App + CLI + GitHub Action",
                body: "Demo it live on your portfolio, run reviews from your terminal, or auto-comment on GitHub Pull Requests.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-5"
              >
                <h3 className="text-sm font-semibold text-white">{card.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {card.body}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Review Dashboard Results */}
        {result && (
          <section className="mt-8 space-y-6">
            {/* Executive Summary Card */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-lg">
              <div className="flex flex-col gap-6 md:flex-row md:items-center">
                <HealthGauge score={result.healthScore} />

                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-md border px-2.5 py-0.5 text-xs font-bold tracking-wide ${VERDICT_BADGE[result.verdict]}`}
                    >
                      {result.verdict.replace("_", " ")}
                    </span>
                    <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-xs text-slate-300">
                      {result.provider}/{result.model}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-300">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {result.groundingSummary.verifiedCount} grounded
                      {result.groundingSummary.droppedHallucinations > 0
                        ? ` · ${result.groundingSummary.droppedHallucinations} hallucination filtered`
                        : ""}
                    </span>
                  </div>

                  <h2 className="text-lg font-bold text-white">
                    <a
                      href={result.context.target.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 hover:text-indigo-300"
                    >
                      {result.context.title}
                      <ExternalLink className="h-4 w-4 text-slate-400" />
                    </a>
                  </h2>
                  <p className="text-sm leading-relaxed text-slate-300">
                    {result.executiveSummary}
                  </p>

                  <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-400">
                    <span>
                      Files: <strong className="text-slate-200">{result.context.filesReviewed}</strong> reviewed
                      ({result.context.filesSkipped} skipped)
                    </span>
                    <span>
                      Diff:{" "}
                      <span className="font-mono text-emerald-400">
                        +{result.context.totalAdditions}
                      </span>{" "}
                      /{" "}
                      <span className="font-mono text-rose-400">
                        -{result.context.totalDeletions}
                      </span>
                    </span>
                    {result.context.author && (
                      <span>
                        Author: <strong className="text-slate-200">@{result.context.author}</strong>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Agent Telemetry Strip */}
              <div className="mt-6 grid gap-2.5 border-t border-slate-800 pt-4 sm:grid-cols-2 lg:grid-cols-4">
                {result.agentStats.map((stat) => (
                  <div
                    key={stat.agent}
                    className="rounded-lg border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">{stat.label}</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {stat.durationMs}ms
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                      <span>{stat.findingsCount} verified findings</span>
                      {stat.filteredHallucinations > 0 && (
                        <span className="text-amber-300">
                          -{stat.filteredHallucinations} filtered
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Workspace Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("findings")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "findings"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                  Findings ({result.findings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("files")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "files"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <Code2 className="h-4 w-4" />
                  Reviewed Files ({result.context.files.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("markdown")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === "markdown"
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <FileText className="h-4 w-4" />
                  Markdown Report
                </button>
              </div>

              {activeTab === "findings" && (
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={severityFilter}
                    onChange={(e) => setSeverityFilter(e.target.value as Severity | "all")}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  >
                    <option value="all">All Severities ({result.findings.length})</option>
                    <option value="critical">Critical ({severityCounts.critical})</option>
                    <option value="high">High ({severityCounts.high})</option>
                    <option value="medium">Medium ({severityCounts.medium})</option>
                    <option value="low">Low ({severityCounts.low})</option>
                    <option value="info">Info ({severityCounts.info})</option>
                  </select>

                  <select
                    value={agentFilter}
                    onChange={(e) => setAgentFilter(e.target.value as AgentId | "all")}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 outline-none"
                  >
                    <option value="all">All Agents</option>
                    <option value="security">Security Auditor</option>
                    <option value="bugs">Bug & Reliability</option>
                    <option value="architecture">Architecture</option>
                    <option value="performance">Performance & Testing</option>
                  </select>
                </div>
              )}
            </div>

            {/* Tab Content: Findings */}
            {activeTab === "findings" && (
              <div className="space-y-4">
                {filteredFindings.length === 0 ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
                    No findings match the current filter.
                  </div>
                ) : (
                  filteredFindings.map((finding) => (
                    <FindingCard key={finding.id} finding={finding} />
                  ))
                )}
              </div>
            )}

            {/* Tab Content: Reviewed Files */}
            {activeTab === "files" && (
              <div className="space-y-4">
                {result.context.files.map((file) => (
                  <div
                    key={file.filename}
                    className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70"
                  >
                    <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
                      <span className="font-mono text-xs font-semibold text-indigo-300">
                        {file.filename}
                      </span>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {file.status}
                        </span>
                        <span className="font-mono text-emerald-400">+{file.additions}</span>
                        <span className="font-mono text-rose-400">-{file.deletions}</span>
                      </div>
                    </div>
                    {file.patchPreview && (
                      <pre className="max-h-72 overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-300">
                        <code>{file.patchPreview}</code>
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Tab Content: Markdown Report */}
            {activeTab === "markdown" && (
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70">
                <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
                    <Terminal className="h-4 w-4 text-cyan-400" />
                    GitHub-Ready Markdown Report
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyMarkdown}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                    >
                      {copiedReport ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy Markdown
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadMarkdown}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download .md
                    </button>
                  </div>
                </div>
                <pre className="max-h-[32rem] overflow-auto bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-200">
                  <code>{result.markdownReport}</code>
                </pre>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
