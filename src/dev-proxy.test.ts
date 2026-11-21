// @vitest-environment node
import { expect, it } from "vitest";
import config from "../vite.config";

it("forwards /api to the local backend with the /api prefix kept", async () => {
  const resolved = await (typeof config === "function"
    ? config({ mode: "development", command: "serve" })
    : config);
  const proxy = resolved.server?.proxy?.["/api"];
  expect(proxy).toMatchObject({ target: "http://127.0.0.1:8000" });
  expect(typeof proxy === "object" && "rewrite" in proxy).toBe(false);
});
