import { ClockCounterClockwise } from "@phosphor-icons/react/dist/csr/ClockCounterClockwise";
import { Database } from "@phosphor-icons/react/dist/csr/Database";
import { Folder } from "@phosphor-icons/react/dist/csr/Folder";
import { SquaresFour } from "@phosphor-icons/react/dist/csr/SquaresFour";
import { SlidersHorizontal } from "@phosphor-icons/react/dist/csr/SlidersHorizontal";
import { Gear } from "@phosphor-icons/react/dist/csr/Gear";
import { Question } from "@phosphor-icons/react/dist/csr/Question";
import { SignOut } from "@phosphor-icons/react/dist/csr/SignOut";
import { Link, NavLink } from "react-router";
import { Hint } from "../../shared/ui/hint";
export const links = [
  ["/", "Dashboard", SquaresFour],
  ["/pengadaan", "Pengadaan", Folder],
  ["/what-if", "What-if", SlidersHorizontal],
  ["/bank", "Bank Data OE", Database],
  ["/riwayat", "Riwayat & Statistik", ClockCounterClockwise],
] as const;
export const generalLinks = [
  ["/pengaturan", "Pengaturan", Gear],
  ["/bantuan", "Bantuan", Question],
] as const;
export function GeneralNavigation({
  onNavigate,
  collapsed = false,
  onLogout,
}: {
  onNavigate?: () => void;
  collapsed?: boolean;
  onLogout: (element: HTMLElement) => void;
}) {
  return (
    <nav className="nav general-navigation" aria-label="Navigasi umum">
      <div className="nav-group-divider" aria-hidden="true" />
      {generalLinks.map(([url, label, Icon]) => {
        const link = (
          <NavLink to={url} aria-label={label} onClick={onNavigate}>
            {({ isActive }) => (
              <>
                <Icon size={21} weight={isActive ? "fill" : "regular"} aria-hidden="true" />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        );
        return (
          <div key={url} className="nav-entry">
            {collapsed ? <Hint label={label}>{link}</Hint> : link}
          </div>
        );
      })}
      <div className="nav-entry">
        {collapsed ? (
          <Hint label="Keluar">
            <button
              className="nav-logout"
              aria-label="Keluar"
              onClick={(event) => onLogout(event.currentTarget)}
            >
              <SignOut size={21} aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </Hint>
        ) : (
          <button
            className="nav-logout"
            aria-label="Keluar"
            onClick={(event) => onLogout(event.currentTarget)}
          >
            <SignOut size={21} aria-hidden="true" />
            <span>Keluar</span>
          </button>
        )}
      </div>
    </nav>
  );
}
export function Navigation({
  onNavigate,
  collapsed = false,
}: {
  onNavigate?: () => void;
  collapsed?: boolean;
}) {
  return (
    <nav className="nav" aria-label="Navigasi utama">
      {links.map(([url, label, Icon]) => {
        const link = (
          <NavLink to={url} end={url === "/"} aria-label={label} onClick={onNavigate}>
            {({ isActive }) => (
              <>
                <Icon size={21} weight={isActive ? "fill" : "regular"} aria-hidden="true" />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        );
        return (
          <div key={url} className="nav-entry">
            {collapsed ? <Hint label={label}>{link}</Hint> : link}
          </div>
        );
      })}
    </nav>
  );
}
export function Brand({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link className="brand" to="/" aria-label="PRISM Dashboard" onClick={onNavigate}>
      <img
        className="logo-full"
        src="/prism-white-expand.svg"
        alt="PRISM"
        width={2172}
        height={724}
      />
      <img
        className="logo-symbol"
        src="/prism-white-shrink.svg"
        alt="PRISM"
        width={344}
        height={415}
      />
    </Link>
  );
}
export function SidebarFooter() {
  return (
    <div className="sidebar-foot">
      <p className="sidebar-organization">
        <span>PT Pertamina Patra Niaga</span>
        <span>Regional Kalimantan</span>
      </p>
    </div>
  );
}
