import { FileChange, ParsedGitHubTarget, ReviewContext } from "./types.js";

const IGNORED_PATTERNS: RegExp[] = [
  /(^|\/)package-lock\.json$/i,
  /(^|\/)yarn\.lock$/i,
  /(^|\/)pnpm-lock\.yaml$/i,
  /(^|\/)bun\.lockb?$/i,
  /(^|\/)Cargo\.lock$/i,
  /(^|\/)poetry\.lock$/i,
  /(^|\/)Gemfile\.lock$/i,
  /(^|\/)composer\.lock$/i,
  /(^|\/)node_modules\//i,
  /(^|\/)dist\//i,
  /(^|\/)build\//i,
  /(^|\/)\.next\//i,
  /(^|\/)coverage\//i,
  /(^|\/)vendor\//i,
  /\.min\.(js|css)$/i,
  /\.map$/i,
  /\.(png|jpg|jpeg|gif|webp|ico|svg|pdf|woff2?|ttf|eot|mp4|mp3|zip|tar|gz|exe|dll|so|dylib|pyc)$/i,
];

const PRIORITY_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".py",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".cs",
  ".rb",
  ".php",
  ".sql",
  ".yml",
  ".yaml",
  ".dockerfile",
  ".sh",
]);

export function shouldIgnoreFile(filename: string): boolean {
  return IGNORED_PATTERNS.some((pattern) => pattern.test(filename));
}

/**
 * Parses a GitHub PR URL, Repo URL, or shorthand ("owner/repo" or "owner/repo#123").
 */
export function parseGitHubUrl(input: string): ParsedGitHubTarget {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("Please enter a GitHub Pull Request or Repository URL.");
  }

  // Shorthand: owner/repo#123
  const shortPr = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/);
  if (shortPr) {
    const [, owner, repo, num] = shortPr;
    return {
      type: "pr",
      owner,
      repo,
      pullNumber: Number(num),
      url: `https://github.com/${owner}/${repo}/pull/${num}`,
    };
  }

  // Shorthand: owner/repo
  const shortRepo = trimmed.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (shortRepo) {
    const [, owner, repo] = shortRepo;
    const cleanRepo = repo.replace(/\.git$/, "");
    return {
      type: "repo",
      owner,
      repo: cleanRepo,
      url: `https://github.com/${owner}/${cleanRepo}`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error(
      `Invalid GitHub URL "${trimmed}". Use https://github.com/owner/repo or https://github.com/owner/repo/pull/123.`
    );
  }

  if (!/^(www\.)?github\.com$/i.test(parsed.hostname)) {
    throw new Error(`Unsupported host "${parsed.hostname}". Only github.com URLs are supported.`);
  }

  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length < 2) {
    throw new Error("GitHub URL must include both owner and repository name.");
  }

  const owner = parts[0];
  const repo = parts[1].replace(/\.git$/, "");

  if (parts[2] === "pull" && parts[3] && /^\d+$/.test(parts[3])) {
    const pullNumber = Number(parts[3]);
    return {
      type: "pr",
      owner,
      repo,
      pullNumber,
      url: `https://github.com/${owner}/${repo}/pull/${pullNumber}`,
    };
  }

  if (parts[2] === "tree" && parts[3]) {
    return {
      type: "repo",
      owner,
      repo,
      branch: parts[3],
      url: `https://github.com/${owner}/${repo}`,
    };
  }

  return {
    type: "repo",
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
  };
}

/**
 * Extracts valid target-file line numbers from a unified diff patch.
 */
export function extractValidLinesFromPatch(patch?: string): number[] {
  if (!patch) return [];
  const validLines: number[] = [];
  const lines = patch.split("\n");
  let currentNewLine = 0;

  for (const line of lines) {
    const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      currentNewLine = Number(hunkMatch[1]);
      continue;
    }

    if (currentNewLine <= 0) continue;

    if (line.startsWith("+") && !line.startsWith("+++")) {
      validLines.push(currentNewLine);
      currentNewLine += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      // Deleted line does not advance new-file line number
      continue;
    } else if (!line.startsWith("\\")) {
      validLines.push(currentNewLine);
      currentNewLine += 1;
    }
  }

  return validLines;
}

/**
 * Annotates a unified diff with explicit new-file line numbers so LLMs cite exact lines.
 */
export function annotatePatchWithLineNumbers(patch: string): string {
  const lines = patch.split("\n");
  const out: string[] = [];
  let newLine = 0;

  for (const line of lines) {
    const hunkMatch = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (hunkMatch) {
      newLine = Number(hunkMatch[1]);
      out.push(line);
      continue;
    }

    if (line.startsWith("+") && !line.startsWith("+++")) {
      out.push(`L${newLine} | ${line}`);
      newLine += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      out.push(`     | ${line}`);
    } else if (newLine > 0 && !line.startsWith("\\")) {
      out.push(`L${newLine} | ${line}`);
      newLine += 1;
    } else {
      out.push(line);
    }
  }

  return out.join("\n");
}

/**
 * Annotates plain file content with explicit line numbers.
 */
export function annotateFileWithLineNumbers(content: string, maxLines = 220): string {
  const lines = content.split("\n");
  const slice = lines.slice(0, maxLines);
  const annotated = slice.map((line, i) => `L${i + 1} | ${line}`).join("\n");
  if (lines.length > maxLines) {
    return `${annotated}\n... (${lines.length - maxLines} more lines truncated)`;
  }
  return annotated;
}

async function githubFetch<T>(url: string, token?: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "DiffLens-AI-Reviewer/1.0",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token?.trim()) {
    headers.Authorization = `Bearer ${token.trim()}`;
  }

  const response = await fetch(url, { headers });
  if (!response.ok) {
    const remaining = response.headers.get("x-ratelimit-remaining");
    if (response.status === 403 && remaining === "0") {
      throw new Error(
        "GitHub API rate limit reached (60 req/hr unauthenticated). Add a free GitHub Personal Access Token in Settings to raise it to 5,000 req/hr."
      );
    }
    if (response.status === 404) {
      throw new Error(
        "GitHub repository or Pull Request not found (if it is private, provide a GitHub token with repo read access)."
      );
    }
    const body = await response.text().catch(() => "");
    throw new Error(`GitHub API error (${response.status}): ${body.slice(0, 200)}`);
  }

  return (await response.json()) as T;
}

interface GitHubPrResponse {
  title: string;
  body: string | null;
  user?: { login: string };
  base?: { ref: string };
  head?: { ref: string };
  additions: number;
  deletions: number;
}

interface GitHubPrFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
}

interface GitHubRepoResponse {
  name: string;
  full_name: string;
  description: string | null;
  default_branch: string;
  language: string | null;
  stargazers_count: number;
  owner?: { login: string };
}

interface GitHubTreeResponse {
  tree: Array<{
    path: string;
    type: "blob" | "tree";
    size?: number;
  }>;
}

interface GitHubContentResponse {
  content?: string;
  encoding?: string;
}

function scoreRepoFilePriority(filePath: string): number {
  const lower = filePath.toLowerCase();
  let score = 0;

  // Prefer core source folders
  if (/^(src|app|lib|server|api|backend|core|pkg|cmd)\//.test(lower)) score += 30;
  if (/auth|security|middleware|route|controller|service|db|model|schema|agent|config/.test(lower)) {
    score += 20;
  }
  if (/readme\.md$/i.test(lower)) score += 10;
  if (/dockerfile|docker-compose|package\.json|pyproject\.toml|requirements\.txt/i.test(lower)) {
    score += 12;
  }

  const extMatch = lower.match(/\.[a-z0-9]+$/);
  if (extMatch && PRIORITY_EXTENSIONS.has(extMatch[0])) score += 15;

  // Penalize tests slightly so main implementation is reviewed first
  if (/(\.test\.|\.spec\.|__tests__|tests\/)/.test(lower)) score -= 8;

  // Prefer shallower paths slightly
  const depth = filePath.split("/").length;
  score -= depth * 1.5;

  return score;
}

export async function fetchGitHubReviewContext(
  target: ParsedGitHubTarget,
  token?: string
): Promise<ReviewContext> {
  if (target.type === "pr") {
    return fetchPullRequestContext(target, token);
  }
  return fetchRepositoryContext(target, token);
}

async function fetchPullRequestContext(
  target: Extract<ParsedGitHubTarget, { type: "pr" }>,
  token?: string
): Promise<ReviewContext> {
  const baseUrl = `https://api.github.com/repos/${target.owner}/${target.repo}/pulls/${target.pullNumber}`;
  const [pr, rawFiles] = await Promise.all([
    githubFetch<GitHubPrResponse>(baseUrl, token),
    githubFetch<GitHubPrFile[]>(`${baseUrl}/files?per_page=100`, token),
  ]);

  const files: FileChange[] = [];
  const skippedFiles: string[] = [];

  for (const f of rawFiles) {
    if (shouldIgnoreFile(f.filename) || !f.patch) {
      skippedFiles.push(f.filename);
      continue;
    }

    const status =
      f.status === "added" ||
      f.status === "modified" ||
      f.status === "removed" ||
      f.status === "renamed"
        ? f.status
        : "modified";

    files.push({
      filename: f.filename,
      status,
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch,
      validLines: extractValidLinesFromPatch(f.patch),
    });
  }

  return {
    target,
    title: pr.title || `Pull Request #${target.pullNumber}`,
    description: pr.body || "No PR description provided.",
    author: pr.user?.login,
    baseBranch: pr.base?.ref,
    headBranch: pr.head?.ref,
    files,
    skippedFiles,
    totalAdditions: pr.additions ?? files.reduce((s, f) => s + f.additions, 0),
    totalDeletions: pr.deletions ?? files.reduce((s, f) => s + f.deletions, 0),
  };
}

async function fetchRepositoryContext(
  target: Extract<ParsedGitHubTarget, { type: "repo" }>,
  token?: string
): Promise<ReviewContext> {
  const repoUrl = `https://api.github.com/repos/${target.owner}/${target.repo}`;
  const repoInfo = await githubFetch<GitHubRepoResponse>(repoUrl, token);
  const branch = target.branch || repoInfo.default_branch || "main";

  const treeRes = await githubFetch<GitHubTreeResponse>(
    `${repoUrl}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
    token
  );

  const candidates = treeRes.tree
    .filter(
      (item) =>
        item.type === "blob" &&
        !shouldIgnoreFile(item.path) &&
        (item.size ?? 0) > 0 &&
        (item.size ?? 0) <= 45_000
    )
    .sort((a, b) => scoreRepoFilePriority(b.path) - scoreRepoFilePriority(a.path));

  const maxRepoFiles = 12;
  const selected = candidates.slice(0, maxRepoFiles);
  const skippedFiles = candidates.slice(maxRepoFiles).map((c) => c.path);

  const fetched = await Promise.all(
    selected.map(async (item): Promise<FileChange | null> => {
      try {
        const res = await githubFetch<GitHubContentResponse>(
          `${repoUrl}/contents/${item.path
            .split("/")
            .map(encodeURIComponent)
            .join("/")}?ref=${encodeURIComponent(branch)}`,
          token
        );
        if (!res.content || res.encoding !== "base64") return null;
        const decoded = Buffer.from(res.content, "base64").toString("utf8");
        const lineCount = decoded.split("\n").length;
        const validLines = Array.from({ length: Math.min(lineCount, 220) }, (_, i) => i + 1);
        return {
          filename: item.path,
          status: "repo-file",
          additions: lineCount,
          deletions: 0,
          content: decoded,
          validLines,
        };
      } catch {
        return null;
      }
    })
  );

  const files = fetched.filter((f): f is FileChange => f !== null);

  return {
    target: { ...target, branch },
    title: `${repoInfo.full_name} (Repository Audit)`,
    description: repoInfo.description || "Repository architecture, security, and quality audit.",
    author: repoInfo.owner?.login,
    baseBranch: branch,
    language: repoInfo.language ?? undefined,
    stars: repoInfo.stargazers_count,
    files,
    skippedFiles,
    totalAdditions: files.reduce((s, f) => s + f.additions, 0),
    totalDeletions: 0,
  };
}
