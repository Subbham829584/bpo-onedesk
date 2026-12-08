"use client";

import React from "react";
import { Download } from "lucide-react";
import { downloadCsv, toCsv, type CsvColumn } from "@/lib/csv";
import { Button } from "./ui";
import { useWorkspace } from "./workspace-context";

/**
 * Exports the rows the user is currently looking at (after search / filters /
 * sort) as a CSV file. Everything happens in the browser from data the user is
 * already allowed to see, so it never exposes more than the screen does.
 */
export function ExportButton<T>({
  filename,
  rows,
  columns,
  label = "Export CSV",
  className,
}: {
  filename: string;
  rows: readonly T[];
  columns: readonly CsvColumn<T>[];
  label?: string;
  className?: string;
}) {
  const { toast } = useWorkspace();
  return (
    <Button
      size="sm"
      variant="secondary"
      className={className}
      icon={<Download className="h-3.5 w-3.5" />}
      disabled={rows.length === 0}
      title={rows.length === 0 ? "Nothing to export" : `Download ${rows.length} row${rows.length === 1 ? "" : "s"} as CSV`}
      onClick={() => {
        downloadCsv(filename, toCsv(rows, columns));
        toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"}.`);
      }}
    >
      {label}
    </Button>
  );
}
