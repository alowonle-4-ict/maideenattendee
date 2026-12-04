"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, UserMinus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { removeStudentsFromCourse } from "@/lib/actions/registrations";

export type RosterColumn = { label: string; className?: string };
export type RosterRow = { studentId: string; name: string; cells: React.ReactNode[] };

/** A course roster with tick boxes for removing several students at once. */
export function BulkRemoveRoster({
  courseId,
  courseCode,
  columns,
  rows,
}: {
  courseId: string;
  courseCode: string;
  columns: RosterColumn[];
  rows: RosterRow[];
}) {
  const router = useRouter();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [pending, startTransition] = React.useTransition();

  // Drop selections for students no longer on the roster after a refresh.
  React.useEffect(() => {
    setSelected((current) => {
      const ids = new Set(rows.map((row) => row.studentId));
      const next = new Set([...current].filter((id) => ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [rows]);

  const allSelected = rows.length > 0 && selected.size === rows.length;
  const someSelected = selected.size > 0 && !allSelected;

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function removeSelected() {
    const ids = [...selected];
    if (ids.length === 0) return;
    const names = rows.filter((row) => selected.has(row.studentId)).map((row) => row.name);
    const preview = names.slice(0, 5).join(", ") + (names.length > 5 ? ` and ${names.length - 5} more` : "");
    if (
      !window.confirm(
        `Remove ${ids.length} student${ids.length === 1 ? "" : "s"} from ${courseCode}?\n\n${preview}\n\nThey will no longer be expected in this course or appear in its register. Past attendance records are kept, and re-uploading a student registers them again.`
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await removeStudentsFromCourse(courseId, ids);
      if (result.ok) {
        toast.success(result.message ?? "Students removed.");
        setSelected(new Set());
        router.refresh();
      } else {
        toast.error(result.message ?? "Could not remove the students.");
      }
    });
  }

  return (
    <div>
      <div className="flex min-h-12 items-center justify-between gap-3 border-b bg-muted/30 px-4 py-2">
        <p className="text-xs text-muted-foreground">
          {selected.size > 0
            ? `${selected.size} of ${rows.length} selected`
            : `Tick students to remove several at once`}
        </p>
        <Button size="sm" variant="destructive" disabled={selected.size === 0 || pending} onClick={removeSelected}>
          {pending ? <Loader2 className="animate-spin" /> : <UserMinus />}
          {pending ? "Removing…" : `Remove selected${selected.size > 0 ? ` (${selected.size})` : ""}`}
        </Button>
      </div>
      <div className="max-h-[32rem] overflow-y-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all students"
                  checked={allSelected ? true : someSelected ? "indeterminate" : false}
                  onCheckedChange={(value) =>
                    setSelected(value === true ? new Set(rows.map((row) => row.studentId)) : new Set())
                  }
                />
              </TableHead>
              {columns.map((column) => (
                <TableHead key={column.label} className={column.className}>
                  {column.label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.studentId} data-state={selected.has(row.studentId) ? "selected" : undefined}>
                <TableCell>
                  <Checkbox
                    aria-label={`Select ${row.name}`}
                    checked={selected.has(row.studentId)}
                    onCheckedChange={(value) => toggle(row.studentId, value === true)}
                  />
                </TableCell>
                {row.cells.map((cell, index) => (
                  <TableCell key={index} className={columns[index]?.className}>
                    {cell}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
