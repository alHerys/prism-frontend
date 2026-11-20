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
import { useLocation } from "react-router";
import { Hint } from "../../shared/ui/hint";
import { AppRoutes } from "../router/AppRoutes";
import { isSecondLevelRoute } from "../router/navigation-level";
import { useHelpSearch } from "../../shared/ui/help-search";
import { useSession } from "../../shared/ui/session";
import { initials } from "../../shared/formatting/initials";
import { useWorkspaceShortcuts } from "./useWorkspaceShortcuts";
import { useUnfinishedReadings } from "../../modules/documents/presentation/binding";

const descriptions: Record<string, string> = {
  "/pengaturan": "Atur profil dan pemberitahuan Anda.",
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const helpSearch = useHelpSearch();
  const session = useSession();
  const readings = useUnfinishedReadings();
  const searchInput = useRef<HTMLInputElement>(null);
  const mobileMenu = useRef<HTMLButtonElement>(null);
  const logoutOpener = useRef<HTMLElement | null>(null);
  const logoutCancel = useRef<HTMLButtonElement>(null);
  useWorkspaceShortcuts(searchInput);
  const drawer = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(subscribeViewport, narrowViewport, () => false);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  // First-level pages have exact addresses; anything longer under the shell is "not found".
  const pathname = location.pathname.replace(/(.)\/+$/, "$1");
  const active = [...links, ...generalLinks].find(([url]) => pathname === url);
  const title = active?.[1] || "Halaman tidak ditemukan";
  const description = descriptions[active?.[0] || ""];
  const content = <AppRoutes />;
  if (isSecondLevelRoute(location.pathname)) return content;
  const closeNavigation = () => setMobileOpen(false);
  const openLogout = (element: HTMLElement) => {
    logoutOpener.current = element;
    setMobileOpen(false);
    setLogoutOpen(true);
  };
  const isHelp = location.pathname === "/bantuan";
  // The guard renders the shell only with a signed in Akun.
  const name = session.account?.name ?? "";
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
                    const panel = drawer.current;
                    (
                      panel?.querySelector<HTMLElement>('[aria-current="page"]') ??
                      panel?.querySelector<HTMLElement>("a")
                    )?.focus();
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
            showSearch={isHelp}
            query={helpSearch.query}
            onQueryChange={helpSearch.setQuery}
            searchInput={searchInput}
            initials={initials(name)}
            name={name}
          />
        </header>
        <section className="shell-surface">
          {location.pathname !== "/" && (
            <ShellPageHeading title={title} description={description} />
          )}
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
          // The dialog stays over the page until the guard replaces it with Masuk, so nothing is
          // done without an Akun and Back opens no work page.
          setLeaving(true);
          void session.signOut();
        }}
        leaving={leaving}
        readings={readings}
      />
    </div>
  );
}
