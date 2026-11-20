export const SIGN_IN_PATH = "/masuk";

/**
 * The PRISM address to open after signing in. Only a path inside PRISM is accepted, so a link from
 * outside cannot send the Evaluator to another site (`//host` and `/\host` leave the origin, and
 * the browser drops control characters such as a tab, so `/<tab>/host` would too).
 */
export function returnPath(target: string | null) {
  if (
    !target ||
    !target.startsWith("/") ||
    target.startsWith("//") ||
    target.includes("\\") ||
    /[\u0000-\u001f\u007f]/.test(target)
  )
    return "/";
  if (target === SIGN_IN_PATH || target.startsWith(`${SIGN_IN_PATH}?`)) return "/";
  return target;
}

/** The Masuk address that comes back to `target` after signing in. */
export function signInPathFor(target: string) {
  return target === "/" ? SIGN_IN_PATH : `${SIGN_IN_PATH}?ke=${encodeURIComponent(target)}`;
}
