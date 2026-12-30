import { once } from "node:events";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../apps/api/src/app.js";

let server: Server;
let baseUrl: string;
const logs: object[] = [];

beforeAll(async () => {
  server = createApp((entry) => logs.push(entry)).listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Server has no TCP address");
  baseUrl = "http://127.0.0.1:" + address.port;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
});

describe("foundation API", () => {
  it("returns liveness and a request ID without integration credentials", async () => {
    const response = await fetch(baseUrl + "/api/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(logs).toContainEqual(
      expect.objectContaining({
        requestId: response.headers.get("X-Request-Id"),
        status: 200,
      }),
    );
  });

  it("returns a consistent error for unknown routes", async () => {
    const response = await fetch(baseUrl + "/api/missing");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Route not found.",
        requestId: response.headers.get("X-Request-Id"),
      },
    });
  });

  it("reports malformed JSON without echoing request data", async () => {
    const response = await fetch(baseUrl + "/api/health", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"private":',
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { code: "INVALID_JSON" },
    });
    expect(JSON.stringify(logs)).not.toContain("private");
  });
});
