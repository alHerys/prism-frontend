import { lazy, Suspense } from "react";
import { Link, Navigate, Route, Routes, useLocation, useParams } from "react-router";
import { Dashboard } from "../../pages/dashboard/Dashboard";
import { LoadingState } from "../../shared/ui/loading-state";
import { EmptyState as Empty } from "../../shared/ui/empty-state";
import { secondLevelRoutes } from "./navigation-level";
import { PageErrorBoundary } from "./PageErrorBoundary";
import { VersionUpdateToast } from "./VersionUpdateToast";

const ProcurementList = lazy(() =>
  import("../../modules/procurement/presentation/ProcurementList").then((m) => ({
    default: m.ProcurementList,
  })),
);
const ProcurementDetail = lazy(() =>
  import("../../pages/procurement/ProcurementDetail").then((m) => ({
    default: m.ProcurementDetail,
  })),
);
const VendorDocuments = lazy(() =>
  import("../../pages/procurement/VendorDocuments").then((m) => ({ default: m.VendorDocuments })),
);
const Review = lazy(() =>
  import("../../modules/documents/presentation/Review").then((m) => ({ default: m.Review })),
);
const A5IntakeReview = lazy(() =>
  import("../../modules/documents/presentation/A5IntakeReview").then((m) => ({
    default: m.A5IntakeReview,
  })),
);
const DriveBatchReview = lazy(() =>
  import("../../modules/documents/presentation/DriveBatchReview").then((m) => ({
    default: m.DriveBatchReview,
  })),
);
const Bank = lazy(() => import("../../modules/historical-prices/presentation/BankPage"));
const BankCalculator = lazy(
  () => import("../../modules/historical-prices/presentation/CalculatorPage"),
);
const WorkspacePickerPage = lazy(() => import("../../pages/bank/WorkspacePickerPage"));
const OeWorkspacePage = lazy(
  () => import("../../modules/historical-prices/presentation/OeWorkspacePage"),
);
const HistoryPage = lazy(() => import("../../pages/history/HistoryPage"));
const SettingsPage = lazy(() => import("../../pages/settings/SettingsPage"));
const HelpPage = lazy(() => import("../../pages/help/HelpPage"));
const WhatIfListPage = lazy(() => import("../../pages/what-if/WhatIfListPage"));
const WhatIfPage = lazy(() => import("../../pages/what-if/WhatIfPage"));

/** The reading page is gone: a file is read on its upload card, so its old address leads there. */
function RetiredReadingPage() {
  const { id = "" } = useParams();
  return <Navigate replace to={`/pengadaan/${encodeURIComponent(id)}`} />;
}

export function AppRoutes() {
  const location = useLocation();
  return (
    <PageErrorBoundary pathname={location.pathname}>
      <Suspense
        fallback={
          <div className="page">
            <LoadingState label="Menyiapkan ruang kerja" />
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/pengadaan" element={<ProcurementList />} />
          <Route
            path={secondLevelRoutes.procurementDetail}
            element={<ProcurementDetail key={location.pathname} />}
          />
          <Route
            path={secondLevelRoutes.vendorDocuments}
            element={<VendorDocuments key={location.pathname} />}
          />
          <Route
            path={secondLevelRoutes.documentReview}
            element={<Review key={location.pathname} />}
          />
          <Route path={secondLevelRoutes.spreadsheetReading} element={<RetiredReadingPage />} />
          <Route
            path={secondLevelRoutes.a5IntakeReview}
            element={<A5IntakeReview key={location.pathname} />}
          />
          <Route
            path={secondLevelRoutes.driveBatchReview}
            element={<DriveBatchReview key={location.pathname} />}
          />
          <Route path="/what-if" element={<WhatIfListPage />} />
          <Route path={secondLevelRoutes.whatIf} element={<WhatIfPage key={location.pathname} />} />
          <Route path="/bank" element={<Bank />} />
          <Route path="/bank/kalkulator" element={<BankCalculator />} />
          <Route path="/bank/workspace" element={<WorkspacePickerPage />} />
          <Route
            path={secondLevelRoutes.oeWorkspace}
            element={<OeWorkspacePage key={location.pathname} />}
          />
          <Route path="/pengaturan" element={<SettingsPage />} />
          <Route path="/bantuan" element={<HelpPage />} />
          <Route path="/riwayat" element={<HistoryPage />} />
          <Route
            path="*"
            element={
              <div className="page">
                <Empty title="Halaman tidak ditemukan">
                  Kembali ke <Link to="/">Dashboard</Link> untuk melanjutkan.
                </Empty>
              </div>
            }
          />
        </Routes>
        {/* Drawn with the page, so it never speaks over a page that failed. */}
        <VersionUpdateToast />
      </Suspense>
    </PageErrorBoundary>
  );
}
