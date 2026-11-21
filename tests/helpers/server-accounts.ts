import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import path from "node:path";

/** Two Akun made for one run of the server suite. */
export type ServerAccount = { name: string; email: string; password: string };

const backendDir = () => path.resolve(process.env.PRISM_BACKEND_DIR || "../backend");
const backendUrl = () => process.env.PRISM_BACKEND_URL || "http://127.0.0.1:8000";

// Runs the backend's Akun command in its container. The password goes through stdin, never
// through an argument or a file, the same way it is typed at the command's prompt.
const CLI = [
  "import sys",
  "from app.modules.accounts.cli import main",
  "secret = sys.stdin.readline().rstrip('\\n')",
  "sys.exit(main(sys.argv[1:], read_password=lambda _prompt: secret))",
].join("\n");

function accountCommand(args: string[], password = "") {
  execFileSync("docker", ["compose", "exec", "-T", "app", "python", "-c", CLI, ...args], {
    cwd: backendDir(),
    input: `${password}\n`,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

async function requireBackend() {
  const health = `${backendUrl()}/api/health`;
  const answer = await fetch(health).catch(() => undefined);
  if (!answer?.ok)
    throw new Error(
      `The backend does not answer at ${health}. Start it with "docker compose up -d" in ${backendDir()}.`,
    );
}

/** The Akun of this run, passed from the global setup to the test through the environment. */
export function serverAccounts(): [ServerAccount, ServerAccount] {
  const accounts = JSON.parse(process.env.PRISM_SERVER_ACCOUNTS ?? "null");
  if (!accounts) throw new Error("Run this suite with npm run test:server.");
  return accounts;
}

/**
 * Makes two fresh MEMBER Akun with random passwords that live only in this run's memory, and
 * deactivates them afterwards, which also ends their sessions.
 */
export default async function setup() {
  await requireBackend();
  const run = `${Date.now().toString(36)}${randomBytes(2).toString("hex")}`;
  const accounts: ServerAccount[] = ["Satu", "Dua"].map((suffix) => ({
    name: `Evaluator E2E ${suffix}`,
    email: `uji.e2e.${suffix.toLowerCase()}.${run}@contoh.test`,
    password: randomBytes(18).toString("base64url"),
  }));
  const created: ServerAccount[] = [];
  const teardown = async () => {
    for (const account of created) accountCommand(["deactivate", account.email]);
  };
  try {
    for (const account of accounts) {
      accountCommand(
        ["create-member", "--name", account.name, "--email", account.email],
        account.password,
      );
      created.push(account);
    }
  } catch (error) {
    await teardown();
    throw error;
  }
  process.env.PRISM_SERVER_ACCOUNTS = JSON.stringify(accounts);
  process.env.PRISM_SERVER_RUN = run;
  return teardown;
}
