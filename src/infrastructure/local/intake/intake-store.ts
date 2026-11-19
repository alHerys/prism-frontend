import type { IntakeStore } from "../../../modules/documents/application/intake-ports";
import type { IntakeData } from "../../../modules/documents/domain/intake";
import { createSessionStore } from "../state/session-store";

export const createIntakeStore = (): IntakeStore => createSessionStore<IntakeData>({ batches: [] });
