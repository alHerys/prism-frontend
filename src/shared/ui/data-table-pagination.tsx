import { CaretLeft } from "@phosphor-icons/react/dist/csr/CaretLeft";
import { CaretRight } from "@phosphor-icons/react/dist/csr/CaretRight";
import { SelectField } from "./select-field";
export function DataTablePagination({
  label,
  size,
  current,
  pages,
  onSize,
  onPage,
}: {
  label: string;
  size: string;
  current: number;
  pages: number;
  onSize: (size: string) => void;
  onPage: (page: number) => void;
}) {
  return (
    <div className="table-pagination">
      <label className="page-size">
        Tampilkan{" "}
        <SelectField
          ariaLabel={`Jumlah baris ${label} per halaman`}
          value={size}
          onValueChange={(value) => {
            onSize(value);
          }}
          items={["10", "25", "50"].map((value) => ({ value, label: value }))}
        />
      </label>
      <div className="pagination-controls">
        <button
          type="button"
          className="btn small"
          disabled={current === 1}
          onClick={() => onPage(current - 1)}
        >
          <CaretLeft /> Sebelumnya
        </button>
        <span className="page-number" aria-label={`Halaman ${current} dari ${pages}`}>
          {current}
        </span>
        <button
          type="button"
          className="btn small"
          disabled={current === pages}
          onClick={() => onPage(current + 1)}
        >
          Selanjutnya <CaretRight />
        </button>
      </div>
    </div>
  );
}
