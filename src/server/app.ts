import cors from "cors";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import { AGENT_DEFINITIONS, ALL_AGENT_IDS, runReview } from "../core/agents.js";
import { DEMO_SAMPLES } from "../core/demo.js";
import { PROVIDERS } from "../core/providers.js";

const ReviewRequestSchema = z.object({
  url: z.string().default(""),
  provider: z.enum(["demo", "gemini", "groq", "openrouter", "ollama", "openai"]).default("demo"),
  model: z.string().optional(),
  apiKey: z.string().optional(),
  ollamaUrl: z.string().optional(),
  githubToken: z.string().optional(),
  agents: z.array(z.enum(["security", "bugs", "architecture", "performance"])).optional(),
  demoSampleId: z.string().optional(),
});

export function createApp() {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "difflens-ai-reviewer",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/providers", (_req, res) => {
    res.json({
      providers: PROVIDERS,
      agents: ALL_AGENT_IDS.map((id) => ({
        id,
        label: AGENT_DEFINITIONS[id].label,
        focus: AGENT_DEFINITIONS[id].focus,
      })),
    });
  });

  app.get("/api/demo-samples", (_req, res) => {
    res.json({ samples: DEMO_SAMPLES });
  });

  app.post("/api/review", async (req, res) => {
    const parsed = ReviewRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: "Invalid review request payload.",
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    try {
      const result = await runReview(parsed.data);
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to run AI review.";
      res.status(400).json({ error: message });
    }
  });

  // Serve built React frontend in production if dist/client exists
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const candidateDistPaths = [
    path.resolve(currentDir, "../../client"),
    path.resolve(process.cwd(), "dist/client"),
  ];
  const staticDir = candidateDistPaths.find((p) => fs.existsSync(path.join(p, "index.html")));

  if (staticDir) {
    app.use(express.static(staticDir));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api/")) return next();
      res.sendFile(path.join(staticDir, "index.html"));
    });
  }

  return app;
}
