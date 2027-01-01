import { isPrerendering } from "../../../shared/utils/prerender";

const KEY = "boolforge_tour_seen";

export function shouldOfferTour() {
  if (isPrerendering()) return false;
  try {
    return localStorage.getItem(KEY) !== "1";
  } catch {
    return false; // storage is blocked: better no tour than one on every visit
  }
}

export function markTourSeen() {
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Nothing to do; shouldOfferTour won't offer it either.
  }
}
