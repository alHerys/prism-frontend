/** Moves focus without touching the URL, so it never trips an unsaved-changes guard. */
export function SkipToContent() {
  return (
    <a
      className="skip-link"
      href="#main-content"
      onClick={(event) => {
        event.preventDefault();
        document.getElementById("main-content")?.focus();
      }}
    >
      Lewati ke konten
    </a>
  );
}
