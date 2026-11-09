import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import type { RefObject } from "react";
import { Link } from "react-router";
export function ShellSearchHeader({
  isHelp,
  isDashboard,
  showSearch,
  query,
  onQueryChange,
  onSubmit,
  searchInput,
  initials,
  profile,
}: {
  isHelp: boolean;
  isDashboard: boolean;
  showSearch: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  onSubmit: () => void;
  searchInput: RefObject<HTMLInputElement | null>;
  initials: string;
  profile: { name: string; role: string };
}) {
  return (
    <>
      {showSearch && (
        <form
          className="shell-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            onSubmit();
          }}
        >
          <MagnifyingGlass size={20} aria-hidden="true" />
          <input
            ref={searchInput}
            aria-label={
              isHelp
                ? "Cari artikel bantuan"
                : isDashboard
                  ? "Cari pengadaan"
                  : "Cari pengadaan di ruang kerja"
            }
            name="cari"
            placeholder={isHelp ? "Cari artikel bantuan…" : "Cari pengadaan…"}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </form>
      )}
      <div className="shell-context">
        <Link to="/pengaturan" className="workspace-profile" aria-label="Buka profil ruang kerja">
          <span className="workspace-avatar" aria-hidden="true">
            {initials}
          </span>
          <span className="workspace-profile-name">
            {profile.name || "Ruang kerja PRISM"}
            <small>{profile.role || "Evaluasi pengadaan"}</small>
          </span>
        </Link>
      </div>
    </>
  );
}
