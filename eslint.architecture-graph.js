import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { isTestSource } from "./eslint.architecture-policy.js";

// Each lint invocation (or fixture test) owns its resolver and lazy graph.
export function createDependencyGraph(root) {
  const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json");
  const config = configPath ? ts.readConfigFile(configPath, ts.sys.readFile).config : {};
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const relative = (file) => path.relative(root, file).replaceAll(path.sep, "/");
  const key = (file) => relative(file).replace(/\.(tsx?|jsx?)$/, "");
  const resolve = (from, specifier) => {
    const result = ts.resolveModuleName(specifier, from, options, ts.sys).resolvedModule;
    if (result && !result.isExternalLibraryImport) return result.resolvedFileName;
    // Still check boundaries on incomplete imports while a file is being edited.
    if (specifier.startsWith("@/")) return path.resolve(root, "src", specifier.slice(2));
    return specifier.startsWith(".") ? path.resolve(path.dirname(from), specifier) : null;
  };
  let graph;
  function dependencies() {
    if (graph) return graph;
    graph = new Map();
    function directory(folder) {
      if (!fs.existsSync(folder)) return;
      for (const item of fs.readdirSync(folder, { withFileTypes: true })) {
        const file = path.join(folder, item.name);
        if (item.isDirectory()) {
          directory(file);
          continue;
        }
        if (!/\.tsx?$/.test(file) || isTestSource(key(file))) continue;
        const source = ts.createSourceFile(
          file,
          fs.readFileSync(file, "utf8"),
          ts.ScriptTarget.Latest,
          true,
        );
        const edges = new Set();
        function visit(node) {
          let argument;
          if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
            argument = node.moduleSpecifier;
          else if (
            ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword
          )
            argument = node.arguments[0];
          else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
            argument = node.argument.literal;
          if (argument && ts.isStringLiteralLike(argument)) {
            const target = resolve(file, argument.text);
            if (target) edges.add(key(target));
          }
          ts.forEachChild(node, visit);
        }
        visit(source);
        graph.set(key(file), edges);
      }
    }
    directory(path.join(root, "src"));
    return graph;
  }
  function reaches(start, destination, visited = new Set()) {
    if (start === destination) return true;
    if (visited.has(start)) return false;
    visited.add(start);
    return [...(dependencies().get(start) ?? [])].some((next) =>
      reaches(next, destination, visited),
    );
  }
  return { relative, resolve, reaches };
}
