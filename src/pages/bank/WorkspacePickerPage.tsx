import { useState } from "react";
import { useNavigate } from "react-router";
import { NewProcurementDialog } from "../../modules/procurement/presentation/NewProcurementDialog";
import { WorkspacePicker } from "../../modules/historical-prices/presentation/WorkspacePicker";

/** Pilih Pengadaan; a Pengadaan made here opens straight in its OE Workspace. */
export default function WorkspacePickerPage() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <>
      <WorkspacePicker onAddProcurement={() => setOpen(true)} />
      <NewProcurementDialog
        open={open}
        onOpenChange={setOpen}
        onCreated={(procurement) =>
          navigate(`/bank/workspace/${encodeURIComponent(procurement.id)}`)
        }
      />
    </>
  );
}
