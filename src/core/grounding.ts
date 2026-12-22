import { AgentId, FileChange, Finding, RawFinding, Severity, Verdict } from "./types.js";

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

const SEVERITY_PENALTY: Record<Severity, number> = {
  critical: 24,
  high: 14,
  medium: 7,
  low: 3,
  info: 0,
};

export interface GroundingOutcome {
  findings: Finding[];
  adjustedLines: number;
  droppedHallucinations: number;
}

/**
 * Verifies every AI-generated finding against the actual files and diff lines.
 * - Drops findings referencing non-existent files (hallucination guard).
 * - Clamps out-of-range line numbers to the nearest valid diff line with a note.
 */
export function verifyAndGroundFindings(
  rawFindings: Array<{ agent: AgentId; raw: RawFinding }>,
  files: FileChange[]
): GroundingOutcome {
  const fileMap = new Map<string, FileChange>();
  for (const f of files) {
    fileMap.set(f.filename, f);
    fileMap.set(f.filename.replace(/^\.\//, ""), f);
  }

  const grounded: Finding[] = [];
  let adjustedLines = 0;
  let droppedHallucinations = 0;

  for (let i = 0; i < rawFindings.length; i++) {
    const { agent, raw } = rawFindings[i];
    const normalizedPath = raw.file.trim().replace(/^\/+/, "").replace(/^\.\//, "");
    const matchedFile =
      fileMap.get(normalizedPath) ||
      files.find((f) => f.filename.endsWith(`/${normalizedPath}`) || f.filename === normalizedPath);

    if (!matchedFile) {
      droppedHallucinations += 1;
      continue;
    }

    let line = raw.line ?? undefined;
    let endLine = raw.endLine ?? undefined;
    let groundingNote: string | undefined;

    if (line !== undefined && matchedFile.validLines.length > 0) {
      if (!matchedFile.validLines.includes(line)) {
        const nearest = findNearestLine(line, matchedFile.validLines);
        if (Math.abs(nearest - line) <= 12) {
          groundingNote = `Adjusted cited line L${line} to nearest diff line L${nearest}.`;
          line = nearest;
          adjustedLines += 1;
        } else {
          groundingNote = `Line L${line} was outside the reviewed diff hunk; anchored to file level.`;
          line = undefined;
          endLine = undefined;
          adjustedLines += 1;
        }
      }
    }

    if (endLine !== undefined && line !== undefined && endLine < line) {
      endLine = line;
    }

    grounded.push({
      id: `${agent}-${i + 1}`,
      agent,
      severity: raw.severity,
      title: raw.title.trim(),
      file: matchedFile.filename,
      line,
      endLine,
      description: raw.description.trim(),
      impact: raw.impact.trim(),
      suggestion: raw.suggestion.trim(),
      suggestedCode: raw.suggestedCode?.trim() || undefined,
      confidence: Math.min(1, Math.max(0, raw.confidence ?? 0.8)),
      grounded: true,
      groundingNote,
    });
  }

  return {
    findings: deduplicateAndSortFindings(grounded),
    adjustedLines,
    droppedHallucinations,
  };
}

function findNearestLine(target: number, validLines: number[]): number {
  let best = validLines[0];
  let bestDiff = Math.abs(target - best);
  for (const candidate of validLines) {
    const diff = Math.abs(target - candidate);
    if (diff < bestDiff) {
      best = candidate;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Deduplicates overlapping findings across specialist agents (same file & nearby line
 * with high token overlap in title) while preserving the higher-severity item.
 */
export function deduplicateAndSortFindings(findings: Finding[]): Finding[] {
  const sorted = [...findings].sort((a, b) => {
    const sevDiff = SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.confidence - a.confidence;
  });

  const kept: Finding[] = [];
  for (const candidate of sorted) {
    const isDuplicate = kept.some((existing) => {
      if (existing.file !== candidate.file) return false;
      const lineClose =
        existing.line === undefined ||
        candidate.line === undefined ||
        Math.abs(existing.line - candidate.line) <= 5;
      if (!lineClose) return false;
      return jaccardSimilarity(existing.title, candidate.title) >= 0.55;
    });

    if (!isDuplicate) {
      kept.push(candidate);
    }
  }

  return kept;
}

function jaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(a.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  const tokensB = new Set(b.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let intersection = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) intersection += 1;
  }
  return intersection / (tokensA.size + tokensB.size - intersection);
}

export function calculateHealthScore(findings: Finding[]): number {
  let penalty = 0;
  for (const f of findings) {
    penalty += SEVERITY_PENALTY[f.severity];
  }
  return Math.max(5, Math.min(100, 100 - penalty));
}

export function determineVerdict(findings: Finding[], healthScore: number): Verdict {
  const hasCritical = findings.some((f) => f.severity === "critical");
  const highCount = findings.filter((f) => f.severity === "high").length;

  if (hasCritical || highCount >= 2 || healthScore < 60) {
    return "REQUEST_CHANGES";
  }
  if (highCount === 1 || findings.some((f) => f.severity === "medium") || healthScore < 85) {
    return "COMMENT";
  }
  return "APPROVE";
}
