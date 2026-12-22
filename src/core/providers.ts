import { ProviderId, ProviderMetadata } from "./types.js";

export const PROVIDERS: ProviderMetadata[] = [
  {
    id: "demo",
    name: "Demo Mode (Simulated)",
    badge: "No API Key",
    description:
      "Instant realistic multi-agent review on curated PR & Repo samples—great for live portfolio demos with zero setup.",
    requiresKey: false,
    defaultModel: "difflens-multi-agent-sim-v1",
    suggestedModels: ["difflens-multi-agent-sim-v1"],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    badge: "Free Tier",
    description:
      "Fast, generous free tier via Google AI Studio with native JSON mode. Best free cloud option for real PRs.",
    requiresKey: true,
    defaultModel: "gemini-2.5-flash",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro"],
    signupUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "groq",
    name: "Groq Cloud",
    badge: "Free Tier",
    description:
      "Ultra-fast inference on open-source Llama & Qwen models with a free developer tier.",
    requiresKey: true,
    defaultModel: "llama-3.3-70b-versatile",
    suggestedModels: [
      "llama-3.3-70b-versatile",
      "qwen/qwen3-32b",
      "llama-3.1-8b-instant",
    ],
    signupUrl: "https://console.groq.com/keys",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    badge: "Free Models",
    description:
      "Unified gateway to 100+ models including free `:free` open-source coding models.",
    requiresKey: true,
    defaultModel: "meta-llama/llama-3.3-70b-instruct:free",
    suggestedModels: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "qwen/qwen-2.5-coder-32b-instruct:free",
      "deepseek/deepseek-r1:free",
    ],
    signupUrl: "https://openrouter.ai/keys",
  },
  {
    id: "ollama",
    name: "Ollama (Local)",
    badge: "100% Free & Offline",
    description:
      "Run open-source coding models privately on your own machine—zero API keys, zero rate limits.",
    requiresKey: false,
    defaultModel: "qwen2.5-coder:7b",
    suggestedModels: ["qwen2.5-coder:7b", "llama3.2", "deepseek-coder-v2"],
    signupUrl: "https://ollama.com",
  },
  {
    id: "openai",
    name: "OpenAI",
    badge: "BYOK",
    description:
      "Optional pay-as-you-go OpenAI models using your own API key.",
    requiresKey: true,
    defaultModel: "gpt-4o-mini",
    suggestedModels: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"],
    signupUrl: "https://platform.openai.com/api-keys",
  },
];

export function getProviderMeta(id: ProviderId): ProviderMetadata {
  const found = PROVIDERS.find((p) => p.id === id);
  if (!found) {
    throw new Error(`Unsupported provider: ${id}`);
  }
  return found;
}

export interface LlmCallOptions {
  provider: ProviderId;
  model?: string;
  apiKey?: string;
  ollamaUrl?: string;
  systemPrompt: string;
  userPrompt: string;
}

export async function callLlmJson(options: LlmCallOptions): Promise<string> {
  const meta = getProviderMeta(options.provider);
  const model = options.model?.trim() || meta.defaultModel;

  switch (options.provider) {
    case "gemini": {
      const apiKey = options.apiKey?.trim() || process.env.GEMINI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error(
          "Missing Gemini API key. Get a free key at https://aistudio.google.com/apikey or switch to Demo Mode."
        );
      }
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: options.systemPrompt }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: options.userPrompt }],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(`Gemini API error (${res.status}): ${errText.slice(0, 260)}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error("Gemini returned an empty response.");
      return text;
    }

    case "groq": {
      const apiKey = options.apiKey?.trim() || process.env.GROQ_API_KEY?.trim();
      if (!apiKey) {
        throw new Error(
          "Missing Groq API key. Get a free key at https://console.groq.com/keys or switch to Demo Mode."
        );
      }
      return callOpenAiCompatible({
        endpoint: "https://api.groq.com/openai/v1/chat/completions",
        apiKey,
        model,
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
      });
    }

    case "openrouter": {
      const apiKey = options.apiKey?.trim() || process.env.OPENROUTER_API_KEY?.trim();
      if (!apiKey) {
        throw new Error(
          "Missing OpenRouter API key. Get a free key at https://openrouter.ai/keys or switch to Demo Mode."
        );
      }
      return callOpenAiCompatible({
        endpoint: "https://openrouter.ai/api/v1/chat/completions",
        apiKey,
        model,
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
        extraHeaders: {
          "HTTP-Referer": "https://github.com/difflens-ai-reviewer",
          "X-Title": "DiffLens AI GitHub Reviewer",
        },
      });
    }

    case "openai": {
      const apiKey = options.apiKey?.trim() || process.env.OPENAI_API_KEY?.trim();
      if (!apiKey) {
        throw new Error(
          "Missing OpenAI API key. Provide your key or switch to a free provider (Gemini, Groq, Ollama, or Demo Mode)."
        );
      }
      return callOpenAiCompatible({
        endpoint: "https://api.openai.com/v1/chat/completions",
        apiKey,
        model,
        systemPrompt: options.systemPrompt,
        userPrompt: options.userPrompt,
      });
    }

    case "ollama": {
      const baseUrl = (
        options.ollamaUrl?.trim() ||
        process.env.OLLAMA_BASE_URL?.trim() ||
        "http://localhost:11434"
      ).replace(/\/$/, "");
      const res = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          stream: false,
          format: "json",
          options: { temperature: 0.2 },
          messages: [
            { role: "system", content: options.systemPrompt },
            { role: "user", content: options.userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        throw new Error(
          `Ollama error (${res.status}) at ${baseUrl}. Ensure Ollama is running and model "${model}" is pulled. ${errText.slice(0, 180)}`
        );
      }
      const data = (await res.json()) as { message?: { content?: string } };
      const text = data.message?.content;
      if (!text) throw new Error("Ollama returned an empty response.");
      return text;
    }

    case "demo":
      throw new Error("Demo provider is handled directly by the demo engine.");
  }
}

async function callOpenAiCompatible(params: {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  extraHeaders?: Record<string, string>;
}): Promise<string> {
  const res = await fetch(params.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
      ...(params.extraHeaders ?? {}),
    },
    body: JSON.stringify({
      model: params.model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: params.systemPrompt },
        { role: "user", content: params.userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`LLM API error (${res.status}): ${errText.slice(0, 260)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("LLM returned an empty response.");
  return text;
}
