import { FileXIcon } from "@phosphor-icons/react/dist/csr/FileX";
import { Button } from "../../shared/ui/button";
import { browserTab } from "./page-reload";

/**
 * What a tab shows when a page cannot be drawn. It needs no provider, so it also stands in for the
 * whole app (`standalone`); inside the shell its heading sits under the page title.
 */
export function PageError({ standalone = false }: { standalone?: boolean }) {
  const Heading = standalone ? "h1" : "h2";
  return (
    <section className={standalone ? "page-error standalone" : "page-error"} role="alert">
      <div className="page-error-art" aria-hidden="true">
        <FileXIcon size={72} weight="light" />
      </div>
      <Heading className="prism-text-title">Halaman tidak dapat dibuka</Heading>
      <p>Data yang sudah disimpan tetap aman.</p>
      <div className="page-error-actions">
        <Button variant="primary" onClick={() => browserTab.reload()}>
          Muat ulang
        </Button>
        {/* A full load, so a page file that failed is fetched again. */}
        <Button onClick={() => browserTab.open("/")}>Ke Dashboard</Button>
      </div>
    </section>
  );
}
