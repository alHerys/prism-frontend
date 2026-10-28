import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  publicViews,
  publicContracts,
  publicBindings,
  adapterFactories,
  isTestSource,
} from "./eslint.architecture-policy.js";
import { createDependencyGraph } from "./eslint.architecture-graph.js";
const defaultRoot = path.dirname(fileURLToPath(import.meta.url));
export function createArchitectureRule(root = defaultRoot) {
  const { resolve, relative, reaches } = createDependencyGraph(root);
  const stripExtension = (file) => file.replace(/\.(tsx?|jsx?)$/, "");
  return {
    meta: {
      type: "problem",
      schema: [],
      messages: { boundary: "Architecture boundary: {{reason}}" },
    },
    create(context) {
      const from = stripExtension(relative(context.filename));
      if (isTestSource(from)) return {};
      const match =
        /^src\/modules\/([^/]+)\/(domain|application|presentation|infrastructure)\//.exec(from);
      const isCore = match && ["domain", "application"].includes(match[2]);
      const report = (node, reason) =>
        context.report({ node, messageId: "boundary", data: { reason } });
      const check = (node) => {
        if (typeof node?.value !== "string") return;
        const destination = resolve(context.filename, node.value);
        if (!destination) {
          if (isCore || from.startsWith("src/shared/kernel/"))
            report(
              node,
              "core code uses language primitives and explicit internal contracts, not framework packages.",
            );
          return;
        }
        const to = stripExtension(relative(destination));
        const target =
          /^src\/modules\/([^/]+)\/(domain|application|presentation|infrastructure)\//.exec(to);
        let reason;
        if (isTestSource(to)) reason = "the regression harness is only accessible from tests.";
        else if (from.startsWith("src/shared/") && !to.startsWith("src/shared/"))
          reason = "shared cannot depend on business modules, pages, bootstrap or adapters.";
        else if (from.startsWith("src/shared/kernel/") && !to.startsWith("src/shared/kernel/"))
          reason = "kernel cannot import UI or formatting adapters.";
        else if (
          from.startsWith("src/pages/") &&
          (/^src\/(app|infrastructure)\//.test(to) || target?.[2] === "infrastructure")
        )
          reason = "pages compose application/presentation contracts, not bootstrap or adapters.";
        else if (
          from.startsWith("src/app/") &&
          (to.startsWith("src/infrastructure/") || target?.[2] === "infrastructure") &&
          !adapterFactories.has(to)
        )
          reason =
            "bootstrap uses declared adapter factories, not mutable implementation internals.";
        else if (match && target && target[1] !== match[1] && !publicContracts.has(to))
          reason =
            "other modules expose domain models and application contracts, not internal implementation.";
        else if (isCore) {
          const allowed =
            to.startsWith("src/shared/kernel/") ||
            target?.[2] === "domain" ||
            (match[2] === "application" &&
              target?.[2] === "application" &&
              (target[1] === match[1] || publicContracts.has(to)));
          if (!allowed)
            reason =
              "domain/application cannot depend on React, presentation, bootstrap or infrastructure.";
        } else if (from.startsWith("src/infrastructure/") || match?.[2] === "infrastructure") {
          if (
            /^src\/(app|pages)\//.test(to) ||
            target?.[2] === "presentation" ||
            to.startsWith("src/shared/ui/")
          )
            reason = "adapters implement application ports and never import React presentation.";
        } else if (match?.[2] === "presentation") {
          if (/^src\/(app|pages|infrastructure)\//.test(to) || target?.[2] === "infrastructure")
            reason = "presentation uses application contracts, not adapters or composition roots.";
          else if (target && target[1] !== match[1] && target[2] === "presentation")
            reason =
              "compose cross-module views in pages/app instead of importing another module's presentation.";
        } else if (/^src\/(app|pages)\//.test(from) && target?.[2] === "presentation") {
          if (!publicBindings.has(to) && !publicViews.has(to))
            reason =
              "composition roots import declared public views/bindings, not internal controllers or views.";
        }
        if (!reason && reaches(to, from))
          reason = "circular source dependencies are not allowed, including type-only imports.";
        if (reason) report(node, reason);
      };
      return {
        ImportDeclaration: (node) => check(node.source),
        ExportNamedDeclaration: (node) => check(node.source),
        ExportAllDeclaration: (node) => check(node.source),
        ImportExpression: (node) => {
          if (typeof node.source?.value !== "string")
            report(node, "dynamic imports must be literal so module boundaries can be checked.");
          else check(node.source);
        },
        TSImportType: (node) => check(node.source ?? node.argument?.literal ?? node.argument),
        MemberExpression: (node) => {
          if (
            isCore &&
            node.object.type === "Identifier" &&
            node.object.name === "globalThis" &&
            [
              "document",
              "window",
              "File",
              "Blob",
              "fetch",
              "navigator",
              "localStorage",
              "sessionStorage",
            ].includes(node.property.name ?? node.property.value)
          )
            report(
              node,
              "core code cannot access browser globals through globalThis; inject a port.",
            );
        },
        Identifier: (node) => {
          if (
            isCore &&
            [
              "window",
              "document",
              "localStorage",
              "sessionStorage",
              "File",
              "Blob",
              "fetch",
              "navigator",
              "HTMLElement",
            ].includes(node.name)
          ) {
            const scope = context.sourceCode.getScope(node);
            const reference = [...scope.references, ...scope.through].find(
              (item) => item.identifier === node,
            );
            if (reference && (!reference.resolved || reference.resolved.defs.length === 0))
              report(node, "core code cannot reference browser globals; inject a port.");
          }
        },
      };
    },
  };
}
export const architecture = createArchitectureRule();
