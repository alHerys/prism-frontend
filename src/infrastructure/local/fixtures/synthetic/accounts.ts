import type { Actor } from "../../../../shared/kernel/actor";

/**
 * Example Akun for the mock sign in. Every address ends in `contoh.test`; none is a real person.
 * The passwords are public in the README: this login protects nothing.
 */
export interface SampleAccount {
  /** The Akun as the backend would return it (data-contracts §20.1). */
  account: {
    id: string;
    name: string;
    email: string | null;
    username: string | null;
    role: "MEMBER" | "ADMIN";
  };
  password: string;
  active: boolean;
  /** The case this Akun triggers for testers. */
  trigger?:
    | "TOO_MANY_ATTEMPTS"
    | "UNREACHABLE"
    | "SLOW"
    | "SHORT_SESSION"
    /** Deactivated by the Admin PRISM one minute after signing in. */
    | "DEACTIVATED_WHILE_WORKING";
}

const member = (id: string, name: string, email: string) => ({
  id,
  name,
  email,
  username: null,
  role: "MEMBER" as const,
});

export const SAMPLE_ACCOUNTS: readonly SampleAccount[] = [
  {
    account: member("akun-dewi", "Dewi Anggraini", "dewi@contoh.test"),
    password: "Dewi-Prism-26",
    active: true,
  },
  {
    account: member("akun-bayu", "Bayu Pratama", "bayu@contoh.test"),
    password: "Bayu-Prism-26",
    active: true,
  },
  {
    account: member("akun-sari", "Sari Kusuma", "sari@contoh.test"),
    password: "Sari-Prism-26",
    active: true,
  },
  {
    account: {
      id: "akun-admin",
      name: "Admin PRISM Pertamina",
      email: null,
      username: "Admin PRISM Pertamina",
      role: "ADMIN",
    },
    password: "&53ti-prism-admin",
    active: true,
  },
  {
    account: member("akun-nonaktif", "Akun Nonaktif", "nonaktif@contoh.test"),
    password: "Contoh-Prism-26",
    active: false,
  },
  {
    account: member("akun-terkunci", "Akun Terkunci", "terkunci@contoh.test"),
    password: "Contoh-Prism-26",
    active: true,
    trigger: "TOO_MANY_ATTEMPTS",
  },
  {
    account: member("akun-putus", "Akun Putus", "putus@contoh.test"),
    password: "Contoh-Prism-26",
    active: true,
    trigger: "UNREACHABLE",
  },
  {
    account: member("akun-lambat", "Akun Lambat", "lambat@contoh.test"),
    password: "Contoh-Prism-26",
    active: true,
    trigger: "SLOW",
  },
  {
    account: member("akun-sesi-singkat", "Akun Sesi Singkat", "sesi-singkat@contoh.test"),
    password: "Contoh-Prism-26",
    active: true,
    trigger: "SHORT_SESSION",
  },
  {
    account: member("akun-dinonaktifkan", "Akun Dinonaktifkan", "dinonaktifkan@contoh.test"),
    password: "Contoh-Prism-26",
    active: true,
    trigger: "DEACTIVATED_WHILE_WORKING",
  },
];

/** The members whose names the example Aktivitas carry; none of them triggers a special case. */
const EXAMPLE_ACTORS = SAMPLE_ACCOUNTS.filter(
  ({ account, active, trigger }) => account.role === "MEMBER" && active && !trigger,
).map(({ account }) => ({ accountId: account.id, name: account.name }));

/**
 * Gives each example Aktivitas present when PRISM opens one of the example members in turn, oldest
 * first, so the same Aktivitas always shows the same name whoever is signed in.
 */
export function attributeExampleActivities(events: { actor: Actor | null }[]) {
  [...events].reverse().forEach((event, index) => {
    event.actor = { ...EXAMPLE_ACTORS[index % EXAMPLE_ACTORS.length] };
  });
}

/**
 * Gives each example Hasil Evaluasi present when PRISM opens the example member of the Aktivitas
 * that records its calculation, so the result and its Aktivitas name the same Akun.
 */
export function attributeExampleResults(
  results: { id: string; actor: Actor | null }[],
  events: { type: string; snapshotId?: string; actor: Actor | null }[],
) {
  for (const result of results) {
    const evaluated = events.find(
      (event) => event.type === "EVALUATED" && event.snapshotId === result.id,
    );
    result.actor = evaluated?.actor ? { ...evaluated.actor } : null;
  }
}
