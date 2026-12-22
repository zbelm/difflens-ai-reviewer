import { AddressInfo } from "net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";

describe("Express API Endpoints", () => {
  let baseUrl = "";
  let closeServer: () => Promise<void>;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      const server = app.listen(0, () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        closeServer = () =>
          new Promise<void>((res, rej) => server.close((err) => (err ? rej(err) : res())));
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (closeServer) await closeServer();
  });

  it("returns health, providers, and demo samples", async () => {
    const health = await fetch(`${baseUrl}/api/health`).then((r) => r.json());
    expect(health.status).toBe("ok");

    const providers = await fetch(`${baseUrl}/api/providers`).then((r) => r.json());
    expect(providers.providers.length).toBeGreaterThanOrEqual(5);
    expect(providers.agents).toHaveLength(4);

    const samples = await fetch(`${baseUrl}/api/demo-samples`).then((r) => r.json());
    expect(samples.samples).toHaveLength(2);
  });

  it("executes a full Demo Mode review via POST /api/review", async () => {
    const res = await fetch(`${baseUrl}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "https://github.com/acme-cloud/billing-service/pull/142",
        provider: "demo",
        demoSampleId: "auth-pr",
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.verdict).toBe("REQUEST_CHANGES");
    expect(body.findings.length).toBeGreaterThanOrEqual(4);
    expect(body.groundingSummary.droppedHallucinations).toBe(1);
  });

  it("rejects invalid provider values with 400", async () => {
    const res = await fetch(`${baseUrl}/api/review`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "owner/repo",
        provider: "invalid-provider",
      }),
    });
    expect(res.status).toBe(400);
  });
});
