import {
  links,
  generalLinks,
  Brand,
  Navigation,
  GeneralNavigation,
  SidebarFooter,
} from "./ShellNavigation";
import { ShellPageHeading } from "./ShellPageHeading";
import { ShellSearchHeader } from "./ShellSearchHeader";
import { ShellLogoutDialog } from "./ShellLogoutDialog";
import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { List } from "@phosphor-icons/react/dist/csr/List";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router";
import { useProcurementData } from "../../modules/procurement/presentation/binding";
import { Hint } from "../../shared/ui/hint";
import { AppRoutes } from "../router/AppRoutes";
import { useWorkspacePreferences } from "../../shared/ui/workspace-preferences";
import { useWorkspaceTime } from "../../shared/ui/workspace-time";
import { useHelpSearch } from "../../shared/ui/help-search";
import { useToast } from "../../shared/ui/toast-provider";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";
import "../../shared/styles/features/workspace.css";

const descriptions: Record<string, string> = {
  "/": "Pantau pengadaan, pemeriksaan dokumen, dan pekerjaan yang perlu ditindaklanjuti.",
  "/pengadaan": "Kelola vendor, dokumen, dan hasil evaluasi dalam satu ruang kerja.",
  "/bank": "Susun estimasi dari seluruh referensi OE historis dengan satuan yang sama.",
  "/riwayat": "Tinjau aktivitas dan jejak perubahan pengadaan.",
  "/pengaturan": "Atur profil, pemberitahuan, dan tampilan ruang kerja Anda.",
  "/bantuan": "Temukan panduan penggunaan PRISM dan pintasan untuk ruang kerja Anda.",
};
function subscribeViewport(listener: () => void) {
  const media = window.matchMedia("(max-width: 1023px)");
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}
const narrowViewport = () => window.matchMedia("(max-width: 1023px)").matches;
export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const state = useProcurementData();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { preferences } = useWorkspacePreferences();
  const dateTime = useWorkspaceTime();
  const helpSearch = useHelpSearch();
  const toast = useToast();
  const searchInput = useRef<HTMLInputElement>(null);
  const mobileMenu = useRef<HTMLButtonElement>(null);
  const logoutOpener = useRef<HTMLElement | null>(null);
  const logoutCancel = useRef<HTMLButtonElement>(null);
  useWorkspaceShortcuts(searchInput);
  useEffect(() => {
    document.documentElement.dataset.workspaceAccent = preferences.accent;
    return () => {
      delete document.documentElement.dataset.workspaceAccent;
    };
  }, [preferences.accent]);
  const drawer = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(subscribeViewport, narrowViewport, () => false);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  const focus =
    location.pathname.includes("/review/") ||
    location.pathname.includes("/impor-a5/") ||
    location.pathname.includes("/vendor/");
  const procurement = state.procurements.find((p) => location.pathname === `/pengadaan/${p.id}`);
  const vendorCount = procurement
    ? state.vendors.filter((vendor) => vendor.procurementId === procurement.id).length
    : 0;
  const active = [...links, ...generalLinks].find(([url]) =>
    url === "/" ? location.pathname === url : location.pathname.startsWith(url),
  );
  const title = procurement?.name || active?.[1] || "Halaman tidak ditemukan";
  const description = descriptions[active?.[0] || ""];
  const content = <AppRoutes />;
  if (focus) return content;
  const closeNavigation = () => setMobileOpen(false);
  const openLogout = (element: HTMLElement) => {
    logoutOpener.current = element;
    setMobileOpen(false);
    setLogoutOpen(true);
  };
  const isHelp = location.pathname === "/bantuan";
  const initials =
    preferences.profile.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toLocaleUpperCase("id-ID") || "PR";
  return (
    <div className={`app ${!narrow && collapsed ? "nav-collapsed" : ""}`}>
      <a className="skip-link" href="#main-content">
        Lewati navigasi
      </a>
      {!narrow && (
        <aside className="sidebar">
          <div className="sidebar-content">
            <Brand />
            <Navigation collapsed={collapsed} />
            <GeneralNavigation collapsed={collapsed} onLogout={openLogout} />
            <SidebarFooter />
          </div>
          <Hint label={collapsed ? "Perluas navigasi" : "Ringkas navigasi"}>
            <button
              className="sidebar-toggle"
              onClick={() => setCollapsed((value) => !value)}
              aria-label={collapsed ? "Perluas navigasi" : "Ringkas navigasi"}
              aria-expanded={!collapsed}
            >
              {collapsed ? <CaretRight size={16} /> : <CaretLeft size={16} />}
            </button>
          </Hint>
        </aside>
      )}
      <main className="workspace" id="main-content" tabIndex={-1}>
        <header className="topbar">
          {narrow && (
            <Dialog.Root open={mobileOpen} onOpenChange={setMobileOpen}>
              <Dialog.Trigger asChild>
                <button
                  className="icon-button mobile-menu"
                  ref={mobileMenu}
                  aria-label="Buka navigasi"
                >
                  <List size={22} />
                </button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="navigation-scrim" />
                <Dialog.Content
                  className="navigation-drawer"
                  ref={drawer}
                  onCloseAutoFocus={(event) => {
                    if (logoutOpen) event.preventDefault();
                  }}
                  onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    drawer.current?.querySelector<HTMLElement>('[aria-current="page"]')?.focus();
                  }}
                >
                  <Dialog.Title className="sr-only">Navigasi ruang kerja</Dialog.Title>
                  <Dialog.Description className="sr-only">
                    Pilih halaman PRISM. Tekan Escape untuk menutup navigasi.
                  </Dialog.Description>
                  <div className="navigation-drawer-content">
                    <div className="drawer-heading">
                      <Brand onNavigate={closeNavigation} />
                    </div>
                    <Navigation onNavigate={closeNavigation} />
                    <GeneralNavigation onNavigate={closeNavigation} onLogout={openLogout} />
                    <SidebarFooter />
                  </div>
                  <Dialog.Close asChild>
                    <button className="sidebar-toggle drawer-close" aria-label="Tutup navigasi">
                      <CaretLeft size={16} aria-hidden="true" />
                    </button>
                  </Dialog.Close>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          )}
          <ShellSearchHeader
            isHelp={isHelp}
            isDashboard={location.pathname === "/"}
            query={isHelp ? helpSearch.query : search}
            onQueryChange={isHelp ? helpSearch.setQuery : setSearch}
            onSubmit={() => {
              if (!isHelp) navigate(`/pengadaan?cari=${encodeURIComponent(search)}`);
            }}
            searchInput={searchInput}
            initials={initials}
            profile={preferences.profile}
          />
        </header>
        <section className="shell-surface">
          <ShellPageHeading
            procurement={procurement}
            title={title}
            description={description}
            vendorCount={vendorCount}
            dateTime={dateTime}
          />
          {content}
        </section>
      </main>
      <ShellLogoutDialog
        logoutOpen={logoutOpen}
        setLogoutOpen={setLogoutOpen}
        logoutCancel={logoutCancel}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          logoutCancel.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          (logoutOpener.current?.isConnected ? logoutOpener.current : mobileMenu.current)?.focus();
        }}
        onConfirm={() => {
          setLogoutOpen(false);
          toast("Logout belum tersedia. Anda tetap berada di PRISM.");
        }}
      />
    </div>
  );
}
