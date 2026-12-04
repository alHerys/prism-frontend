/** The browser tab itself; tests replace these. */
export const browserTab = {
  reload: () => window.location.reload(),
  open: (address: string) => window.location.assign(address),
};

const RELOADED_AT = "prism.version-reload.at";
const ANNOUNCE = "prism.version-reload.announce";
/** A file still missing this soon after a reload will not come back by reloading again. */
const RETRY_AFTER_MS = 30_000;

/**
 * A tab opened before a deploy asks for page files the new deploy no longer has. Browsers word the
 * failed import differently; a missing file served as index.html fails as a wrong MIME type.
 */
export function isMissingPageFile(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return [
    "Failed to fetch dynamically imported module", // Chrome
    "error loading dynamically imported module", // Firefox
    "Importing a module script failed", // Safari
    "is not a valid JavaScript MIME type",
    "Unable to preload CSS", // Vite, a page's stylesheet
  ].some((text) => message.includes(text));
}

function storage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Reloads the tab once to fetch the new version. Returns false, and leaves the tab as it is, when
 * the tab was just reloaded and the file is still missing, so the tab never reloads in a loop.
 */
export function reloadForNewVersion() {
  const tab = storage();
  if (!tab) return false;
  try {
    const last = Number(tab.getItem(RELOADED_AT));
    if (last && Date.now() - last < RETRY_AFTER_MS) {
      // The update did not bring the page: no page may say it did.
      tab.removeItem(ANNOUNCE);
      return false;
    }
    tab.setItem(RELOADED_AT, String(Date.now()));
    tab.setItem(ANNOUNCE, "1");
  } catch {
    return false;
  }
  browserTab.reload();
  return true;
}

/** True once after a reload for a new version, so the page can say PRISM was updated. */
export function takeVersionAnnouncement() {
  const tab = storage();
  try {
    if (!tab?.getItem(ANNOUNCE)) return false;
    tab.removeItem(ANNOUNCE);
    return true;
  } catch {
    return false;
  }
}
