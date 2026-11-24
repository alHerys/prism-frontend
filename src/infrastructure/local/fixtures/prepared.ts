import type { PricePair } from "../../../modules/price-deviation/domain/models";
import { syntheticPairs } from "./synthetic/price-files";
/** Pasangan Item prepared for a registered Penawaran; none for any other file. */
export const pairFixtures = (fixtureId: string): PricePair[] => syntheticPairs(fixtureId) ?? [];
