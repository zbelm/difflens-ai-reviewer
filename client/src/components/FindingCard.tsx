import React, { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Bug,
  Check,
  Copy,
  FileCode2,
  Info,
  Layers,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { AgentId, Finding, Severity } from "../types";

const SEVERITY_STYLES: Record<
  Severity,
  { badge: string; border: string; label: string }
> = {
  critical: {
    badge: "bg-rose-500/15 text-rose-300 border-rose-500/40",
    border: "border-l-rose-500",
    label: "Critical",
  },
  high: {
    badge: "bg-orange-500/15 text-orange-300 border-orange-500/40",
    border: "border-l-orange-500",
    label: "High",
  },
  medium: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/40",
    border: "border-l-amber-500",
    label: "Medium",
  },
  low: {
    badge: "bg-sky-500/15 text-sky-300 border-sky-500/40",
    border: "border-l-sky-500",
    label: "Low",
  },
  info: {
    badge: "bg-slate-500/15 text-slate-300 border-slate-500/40",
    border: "border-l-slate-500",
    label: "Info",
  },
};

const AGENT_META: Record<AgentId, { label: string; icon: React.ReactNode }> = {
  security: { label: "Security", icon: <ShieldAlert className="h-3.5 w-3.5" /> },
  bugs: { label: "Bugs", icon: <Bug className="h-3.5 w-3.5" /> },
  architecture: { label: "Architecture", icon: <Layers className="h-3.5 w-3.5" /> },
  performance: { label: "Performance", icon: <Zap className="h-3.5 w-3.5" /> },
};

interface FindingCardProps {
  finding: Finding;
}

export const FindingCard: React.FC<FindingCardProps> = ({ finding }) => {
  const [copied, setCopied] = useState(false);
  const style = SEVERITY_STYLES[finding.severity];
  const agentInfo = AGENT_META[finding.agent];

  const location = finding.line
    ? `${finding.file}:L${finding.line}${finding.endLine && finding.endLine !== finding.line ? `-L${finding.endLine}` : ""}`
    : finding.file;

  const handleCopyCode = async () => {
    if (!finding.suggestedCode) return;
    await navigator.clipboard.writeText(finding.suggestedCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <article
      className={`rounded-xl border border-slate-800 border-l-4 ${style.border} bg-slate-900/80 p-5 shadow-sm transition hover:border-slate-700`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${style.badge}`}
            >
              {finding.severity === "critical" ? (
                <AlertOctagon className="h-3 w-3" />
              ) : finding.severity === "high" || finding.severity === "medium" ? (
                <AlertTriangle className="h-3 w-3" />
              ) : (
                <Info className="h-3 w-3" />
              )}
              {style.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/80 px-2 py-0.5 text-xs font-medium text-slate-300">
              {agentInfo.icon}
              {agentInfo.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-500/10 px-2 py-0.5 font-mono text-xs text-indigo-300">
              <FileCode2 className="h-3 w-3" />
              {location}
            </span>
          </div>
          <h3 className="text-base font-semibold text-slate-100">{finding.title}</h3>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span
            title="Verified against real diff/file context"
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300"
          >
            <ShieldCheck className="h-3 w-3" />
            Grounded · {Math.round(finding.confidence * 100)}%
          </span>
        </div>
      </div>

      <div className="mt-4 grid gap-3 text-sm text-slate-300">
        <p className="leading-relaxed">{finding.description}</p>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-300/90">
              Impact
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {finding.impact}
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300/90">
              Recommended Fix
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {finding.suggestion}
            </p>
          </div>
        </div>

        {finding.suggestedCode && (
          <div className="relative overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900/70 px-3 py-1.5 text-[11px] font-medium text-slate-400">
              <span>Suggested Replacement</span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                {copied ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-emerald-200">
              <code>{finding.suggestedCode}</code>
            </pre>
          </div>
        )}

        {finding.groundingNote && (
          <p className="text-xs italic text-slate-400">
            Grounding note: {finding.groundingNote}
          </p>
        )}
      </div>
    </article>
  );
};
