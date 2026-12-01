import { createColumnHelper, type RowData } from "@tanstack/react-table";
import type { DataTableFeatures } from "@/components/data-table/features";

// Use `accessor` for data columns and `display` for columns without one.
export const columnHelper = <TData extends RowData>() =>
  createColumnHelper<DataTableFeatures, TData>();
