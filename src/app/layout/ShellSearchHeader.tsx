import { MagnifyingGlass } from "@phosphor-icons/react/dist/csr/MagnifyingGlass";
import type { RefObject } from "react";
import { Link } from "react-router";
export function ShellSearchHeader({
  showSearch,
  query,
  onQueryChange,
  searchInput,
  initials,
  name,
}: {
  showSearch: boolean;
  query: string;
  onQueryChange: (query: string) => void;
  searchInput: RefObject<HTMLInputElement | null>;
  initials: string;
  name: string;
}) {
  return (
    <>
      {showSearch && (
        <form className="shell-search" role="search" onSubmit={(event) => event.preventDefault()}>
          <MagnifyingGlass size={20} aria-hidden="true" />
          <input
            ref={searchInput}
            aria-label="Cari artikel bantuan"
            name="cari"
            placeholder="Cari artikel bantuan…"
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
          <span className="workspace-profile-name">{name}</span>
        </Link>
      </div>
    </>
  );
}
