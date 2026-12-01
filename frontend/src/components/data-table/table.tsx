"use client";

import { Fragment, type ReactNode } from "react";
import { useTable, type ColumnDef, type RowData } from "@tanstack/react-table";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { features, type DataTableFeatures } from "./features";

/**
 * What a column asks of its header and cells, through `meta`: classes for
 * each, such as `hidden md:table-cell` to drop a column on narrow screens.
 */
export type DataTableColumnMeta = {
  headerClassName?: string;
  cellClassName?: string;
};

const metaOf = (column: { columnDef: { meta?: unknown } }) =>
  (column.columnDef.meta ?? {}) as DataTableColumnMeta;

type DataTableProps<TData extends RowData> = {
  columns: ColumnDef<DataTableFeatures, TData>[];
  data: TData[];
  /** A stable id per row, so row state survives reordering and paging. */
  getRowId?: (row: TData) => string;
  /** Shown in place of the rows when there are none. */
  empty?: ReactNode;
  /**
   * A line under a row across every column, such as a refusal about that
   * row. Nothing is rendered when it returns null.
   */
  renderRowDetail?: (row: TData) => ReactNode;
  /** Names the table for assistive technology. */
  "aria-label"?: string;
  className?: string;
};

/**
 * The table every tabular view uses: TanStack Table with the features in
 * `features.ts`, rendered with the `ui/table` primitives. Columns are built
 * with `columnHelper` and may carry `DataTableColumnMeta`. Each row carries
 * `data-row-id`, and the table takes focus from script, for
 * `planFocusAfterRowRemoval`. A row holding an element marked
 * `aria-current="true"`, such as the item open beside the table, is
 * highlighted. Rows are a `group/row`, for controls shown on hover.
 */
export function DataTable<TData extends RowData>({
  columns,
  data,
  getRowId,
  empty = "No results.",
  renderRowDetail,
  "aria-label": ariaLabel,
  className,
}: DataTableProps<TData>) {
  const table = useTable({
    features,
    data,
    columns,
    // Every list pages on the server and hands over the rows to show; left
    // to itself, the table would cut them to its own first page of ten.
    manualPagination: true,
    ...(getRowId && { getRowId: (row: TData) => getRowId(row) }),
  });
  const rows = table.getRowModel().rows;

  return (
    <div className={cn("overflow-hidden rounded-md border", className)}>
      {/* Focusable from script only, for focus to land on when the last row
          is removed (see focus-after-row-removal.ts); the outline is drawn
          inside, since the frame clips what is outside. */}
      <Table
        aria-label={ariaLabel}
        tabIndex={-1}
        className="focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2"
      >
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  className={metaOf(header.column).headerClassName}
                >
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {rows.length ? (
            rows.map((row) => {
              const detail = renderRowDetail?.(row.original) ?? null;
              // Keyed by row, so a row keeps its element (and its state and
              // focus) when a row before it is removed.
              return (
                <Fragment key={row.id}>
                  <TableRow
                    data-row-id={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className={cn(
                      // `group/row` lets a cell show controls on the row's
                      // hover or focus (`group-hover/row:`).
                      "group/row",
                      // A row holding the item open elsewhere on the page.
                      "has-aria-[current=true]:bg-muted",
                      detail !== null && "border-b-0",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell
                        key={cell.id}
                        className={metaOf(cell.column).cellClassName}
                      >
                        <table.FlexRender cell={cell} />
                      </TableCell>
                    ))}
                  </TableRow>
                  {detail !== null && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell
                        colSpan={columns.length}
                        className="pt-0 whitespace-normal"
                      >
                        {detail}
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })
          ) : (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="text-muted-foreground h-24 text-center"
              >
                {empty}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
