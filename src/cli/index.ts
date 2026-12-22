#!/usr/bin/env node
import "dotenv/config";
import fs from "fs";
import { ALL_AGENT_IDS, runReview } from "../core/agents.js";
import { AgentId, ProviderId } from "../core/types.js";

function parseArgs(argv: string[]) {
  const args = argv.slice(2);
  let url = "";
  let provider: ProviderId = "demo";
  let model: string | undefined;
  let outFile: string | undefined;
  let postComment = false;
  let agents: AgentId[] = ALL_AGENT_IDS;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === "--provider" && args[i + 1]) {
      provider = args[++i] as ProviderId;
    } else if (token === "--model" && args[i + 1]) {
      model = args[++i];
    } else if (token === "--out" && args[i + 1]) {
      outFile = args[++i];
    } else if (token === "--agents" && args[i + 1]) {
      agents = args[++i].split(",").map((s) => s.trim()) as AgentId[];
    } else if (token === "--post-comment") {
      postComment = true;
    } else if (token === "--help" || token === "-h") {
      printUsage();
      process.exit(0);
    } else if (!token.startsWith("-") && !url) {
      url = token;
    }
  }

  return { url, provider, model, outFile, postComment, agents };
}

function printUsage() {
  console.log(`
DiffLens AI — GitHub PR & Repo Reviewer CLI

Usage:
  npm run review -- <github-pr-or-repo-url> [options]

Options:
  --provider <demo|gemini|groq|openrouter|ollama|openai>  AI provider (default: demo)
  --model <model-name>                                    Override default model
  --agents <security,bugs,architecture,performance>       Comma-separated agents
  --out <path/to/report.md>                               Write Markdown report to file
  --post-comment                                          Post Markdown report to the GitHub PR (requires GITHUB_TOKEN)
  -h, --help                                              Show this help

Examples:
  npm run review -- auth-pr --provider demo
  npm run review -- https://github.com/owner/repo/pull/12 --provider gemini
  npm run review -- https://github.com/owner/repo --provider ollama --model qwen2.5-coder:7b
`);
}

async function postPrComment(owner: string, repo: string, pullNumber: number, body: string) {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    throw new Error("GITHUB_TOKEN is required to post a PR comment.");
  }
  const res = await fetch(
    `https://api.github.com/repos/${owner}/${repo}/issues/${pullNumber}/comments`,
    {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "DiffLens-AI-Reviewer/1.0",
      },
      body: JSON.stringify({ body }),
    }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Failed to post GitHub PR comment (${res.status}): ${text.slice(0, 200)}`);
  }
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!opts.url && opts.provider !== "demo") {
    printUsage();
    process.exit(1);
  }

  console.error(
    `Running DiffLens AI review (${opts.provider}${opts.model ? `/${opts.model}` : ""}) on ${opts.url || "auth-pr demo"}...`
  );

  const result = await runReview({
    url: opts.url || "auth-pr",
    provider: opts.provider,
    model: opts.model,
    agents: opts.agents,
    demoSampleId: opts.provider === "demo" ? opts.url || "auth-pr" : undefined,
  });

  if (opts.outFile) {
    fs.writeFileSync(opts.outFile, result.markdownReport, "utf8");
    console.error(`Saved Markdown report to ${opts.outFile}`);
  } else {
    console.log(result.markdownReport);
  }

  if (opts.postComment && result.context.target.type === "pr" && result.mode === "live") {
    await postPrComment(
      result.context.target.owner,
      result.context.target.repo,
      result.context.target.pullNumber,
      result.markdownReport
    );
    console.error("Posted review comment to GitHub Pull Request.");
  }
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
