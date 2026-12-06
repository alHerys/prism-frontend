import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

/**
 * The production preview the browser suites run against. Without PRISM_PREVIEW_URL, each
 * checkout builds and serves its own preview on a port derived from its folder, so worktrees
 * can run their suites side by side without a preview started by hand.
 */
const root = fileURLToPath(new URL("..", import.meta.url));
const port = 5500 + (createHash("sha256").update(root).digest().readUInt16BE(0) % 400);

export const previewURL = process.env.PRISM_PREVIEW_URL || `http://127.0.0.1:${port}`;

export const previewServer = process.env.PRISM_PREVIEW_URL
  ? undefined
  : {
      cwd: root,
      command: `npx vite build && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
      url: previewURL,
      reuseExistingServer: false,
      timeout: 240_000,
    };
