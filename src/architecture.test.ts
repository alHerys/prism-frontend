// @vitest-environment node
import { expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Linter } from "eslint";
import parser from "@typescript-eslint/parser";
// @ts-expect-error The repository's ESLint plugin is a JavaScript tooling module.
import { architecture, createArchitectureRule } from "../eslint.architecture.js";
const root = new URL("..", import.meta.url).pathname;
const linter = new Linter();
function inspect(file: string, code: string) {
  return linter.verify(
    code,
    [
      {
        files: ["**/*.ts"],
        languageOptions: { parser },
        plugins: { prism: { rules: { architecture } } },
        rules: { "prism/architecture": "error" },
      },
    ],
    { filename: root + file },
  );
}
it.each([
  [
    "src/pages/dashboard/bad.ts",
    'import { HEAPanel } from "../../modules/hea/presentation/internal/HEAPanel";',
  ],
  [
    "src/pages/dashboard/bad.ts",
    'import { binding } from "../../modules/hea/presentation/internal/binding";',
  ],
  [
    "src/modules/documents/application/bad.ts",
    'import type { Gateway } from "../../hea/application/internal/ports";',
  ],
  [
    "src/app/bootstrap/bad.ts",
    'import { createTestApplication } from "../../testing/application";',
  ],
  ["src/shared/kernel/bad.ts", 'export { data } from "./example.test";'],

  ["src/modules/documents/domain/bad.ts", 'import { useState } from "react";'],
  [
    "src/modules/documents/application/bad.ts",
    'export { createLocalRuntime } from "../../../infrastructure/local/runtime";',
  ],
  ["src/modules/documents/presentation/bad.ts", 'import("@/infrastructure/local/runtime");'],
  [
    "src/shared/ui/bad.ts",
    'import type { DocumentRecord } from "../../modules/documents/domain/models";',
  ],
  [
    "src/modules/documents/presentation/bad.ts",
    'import { BankPage } from "../../historical-prices/presentation/BankPage";',
  ],
  [
    "src/pages/dashboard/bad.ts",
    'import { useBankPage } from "../../modules/historical-prices/presentation/useBankPage";',
  ],
  ["src/modules/documents/domain/bad.ts", "export const read = () => window.location.href;"],
  [
    "src/modules/documents/application/bad.ts",
    'type Data = import("../../../infrastructure/local/state").LocalState;',
  ],
  ["src/modules/documents/domain/bad.ts", 'export { value } from "./bad";'],
  [
    "src/modules/documents/application/bad.ts",
    'import { reviewedMetadata } from "../../historical-prices/domain/publication";',
  ],
  ["src/modules/documents/application/bad.ts", "const read = () => globalThis.document;"],
  ["src/modules/documents/presentation/bad.ts", "const read = (name: string) => import(name);"],
  [
    "src/pages/dashboard/bad.ts",
    'import { createLocalRuntime } from "../../infrastructure/local/runtime";',
  ],
  ["src/app/bootstrap/bad.ts", 'import { LocalStore } from "../../infrastructure/local/store";'],
  [
    "src/modules/documents/presentation/bad.ts",
    'import { value } from "../../hea/application/internal";',
  ],
  [
    "src/pages/sign-in/bad.ts",
    'import { createMockSession } from "../../infrastructure/local/session/mock-session";',
  ],
  ["src/app/bootstrap/bad.ts", 'import { readSignIn } from "../../infrastructure/http/session";'],
])("rejects a forbidden dependency in %s", (file, code) => {
  expect(inspect(file, code).some((message) => message.ruleId === "prism/architecture")).toBe(true);
});
it.each([
  [
    "src/modules/documents/application/valid.ts",
    'import type { DocumentRecord } from "../domain/models";',
  ],
  ["src/modules/documents/application/valid.ts", 'import { workflow } from "./internal-workflow";'],
  [
    "src/modules/documents/domain/valid.ts",
    "export const id = (document: { id: string }) => document.id;",
  ],
  [
    "src/pages/procurement/valid.ts",
    'import { HEAPanel } from "../../modules/hea/presentation/HEAPanel";',
  ],
  [
    "src/app/bootstrap/valid.ts",
    'import { createLocalRuntime } from "../../infrastructure/local/runtime";',
  ],
  [
    "src/app/bootstrap/valid.ts",
    'import { createMockSession } from "../../infrastructure/local/session/mock-session";',
  ],
])("permits an intentional dependency in %s", (file, code) => {
  expect(inspect(file, code)).toEqual([]);
});

it.each([
  'import type { Value } from "./branch";',
  'export { value } from "./branch";',
  'const load = () => import("./branch");',
  'type Value = import("./branch").Value;',
  'import { value } from "@kernel/branch";',
])("detects cycles through resolved directory entries: %s", (code) => {
  const fixture = mkdtempSync(path.join(tmpdir(), "prism-architecture-"));
  try {
    mkdirSync(path.join(fixture, "src/shared/kernel/branch"), { recursive: true });
    writeFileSync(
      path.join(fixture, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          moduleResolution: "bundler",
          baseUrl: ".",
          paths: { "@kernel/*": ["src/shared/kernel/*"] },
        },
      }),
    );
    const entry = path.join(fixture, "src/shared/kernel/entry.ts");
    const child = path.join(fixture, "src/shared/kernel/branch/index.ts");
    writeFileSync(entry, code);
    writeFileSync(child, 'export { value } from "../entry";');
    const verify = () =>
      new Linter({ cwd: fixture }).verify(
        code,
        [
          {
            files: ["**/*.ts"],
            languageOptions: { parser },
            plugins: { prism: { rules: { architecture: createArchitectureRule(fixture) } } },
            rules: { "prism/architecture": "error" },
          },
        ],
        { filename: entry },
      );
    expect(verify().some((message) => message.message.includes("circular"))).toBe(true);
    // A fresh lint session must not reuse the previous graph after a file changes.
    writeFileSync(child, "export const value = 1; export type Value = number;");
    expect(verify()).toEqual([]);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
