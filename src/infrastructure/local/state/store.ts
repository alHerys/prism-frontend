import type { Activity } from "../../../modules/evaluations/domain/models";
import type { LocalState } from "./state";
import { HISTORICAL_FIXTURES } from "../fixtures/prepared";
import { copy, DomainError } from "../../../shared/kernel/validation";
import { actorOf } from "../../../shared/kernel/actor";
import type { Actor, SignedInAccount } from "../../../shared/kernel/actor";
// Only the facade owns this mutable store; React receives frozen copies.
export class LocalStore {
  private view!: LocalState;
  state: LocalState;
  private listeners = new Set<() => void>();
  private sequence = 20;
  private transactionDepth = 0;
  private pendingPublication = false;
  constructor(private readonly signedInAccount: SignedInAccount = () => null) {
    this.state = {
      procurements: [],
      vendors: [],
      documents: [],
      snapshots: [],
      historicalItems: copy(HISTORICAL_FIXTURES),
      events: [],
      estimates: [],
    };
  }
  getState = () => this.view;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  id = (prefix: string) => `${prefix}-${++this.sequence}`;
  doc = (id: string) => {
    const d = this.state.documents.find((d) => d.id === id);
    if (!d) throw new DomainError("NOT_FOUND", "Dokumen tidak ditemukan.");
    return d;
  };
  proc = (id: string) => {
    const p = this.state.procurements.find((p) => p.id === id);
    if (!p) throw new DomainError("NOT_FOUND", "Pengadaan tidak ditemukan.");
    return p;
  };
  check = (current: number, expected: number) => {
    if (current !== expected)
      throw new DomainError("STALE_REVISION", "Data telah berubah. Buka kembali versi terbaru.");
  };
  updateView = () => {
    const freeze = (value: unknown): void => {
      if (value && typeof value === "object") {
        Object.values(value).forEach(freeze);
        Object.freeze(value);
      }
    };
    this.view = copy(this.state);
    freeze(this.view);
  };
  emit = () => {
    if (this.transactionDepth) {
      this.pendingPublication = true;
      return;
    }
    this.updateView();
    this.listeners.forEach((fn) => fn());
  };
  transaction<T>(change: () => T): T {
    const previous = this.state,
      sequence = this.sequence,
      pending = this.pendingPublication;
    this.state = copy(previous);
    this.transactionDepth++;
    let result: T;
    try {
      result = change();
    } catch (error) {
      this.state = previous;
      this.sequence = sequence;
      this.pendingPublication = pending;
      this.transactionDepth--;
      throw error;
    }
    this.transactionDepth--;
    if (!this.transactionDepth) {
      if (this.pendingPublication) {
        this.pendingPublication = false;
        this.emit();
      } else this.state = previous;
    }
    return result;
  }
  /** The Akun doing the current action, copied now so a later rename or Nonaktif changes nothing. */
  actor = (): Actor | null => {
    const account = this.signedInAccount();
    return account ? actorOf(account) : null;
  };
  event = (event: Omit<Activity, "id" | "createdAt" | "actor">) => {
    this.state.events.unshift({
      ...event,
      id: this.id("event"),
      createdAt: new Date().toISOString(),
      actor: this.actor(),
    });
  };
}
