import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { getLmsAccess } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";

import { ConfirmButton } from "@/components/confirm-button";

import { setLmsEnabled } from "./actions";

export const metadata: Metadata = { title: "LMS access by institution" };

const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeZone: "Africa/Lagos" });

export default async function InstitutionsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin/institutions");
  const access = await getLmsAccess(supabase, user.id);
  if (!access.isSuperAdmin) notFound();

  const { q = "" } = await searchParams;
  let query = supabase.from("institutions").select("id, name, short_name, status").neq("status", "deleted").order("name");
  if (q.trim()) query = query.ilike("name", `%${q.trim().replace(/[%_]/g, "")}%`);

  const [{ data: institutions }, { data: accessRows }] = await Promise.all([
    query.limit(500),
    supabase.schema("lms").from("institution_access").select("institution_id, lms_enabled, enabled_at"),
  ]);
  const accessById = new Map((accessRows ?? []).map((a) => [a.institution_id as string, a]));
  const enabledCount = (accessRows ?? []).filter((a) => a.lms_enabled).length;

  return (
    <main className="container max-w-4xl space-y-6 py-10">
      <header className="space-y-1">
        <h1 className="font-display text-3xl font-bold">LMS access by institution</h1>
        <p className="text-muted-foreground">
          MaideenAttendee works on its own for every institution. Switch the LMS on only for institutions that use
          courses, lessons and quizzes. {enabledCount} enabled.
        </p>
      </header>

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={q}
          placeholder="Search institutions"
          className="w-full max-w-sm rounded-lg border border-input bg-background px-3 py-2 text-sm"
        />
        <button type="submit" className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted">
          Search
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-4 py-2 font-medium">Institution</th>
              <th className="px-4 py-2 font-medium">Attendance account</th>
              <th className="px-4 py-2 font-medium">LMS</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y">
            {(institutions ?? []).map((inst) => {
              const row = accessById.get(inst.id as string);
              const enabled = Boolean(row?.lms_enabled);
              return (
                <tr key={inst.id as string}>
                  <td className="px-4 py-3">
                    <span className="font-medium">{inst.name as string}</span>
                    {inst.short_name ? <span className="text-muted-foreground"> · {inst.short_name as string}</span> : null}
                  </td>
                  <td className="px-4 py-3 capitalize text-muted-foreground">{inst.status as string}</td>
                  <td className="px-4 py-3">
                    {enabled ? (
                      <span className="text-success">
                        On{row?.enabled_at ? ` since ${dateFormat.format(new Date(row.enabled_at as string))}` : ""}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">Off</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <form action={setLmsEnabled}>
                      <input type="hidden" name="institutionId" value={inst.id as string} />
                      <input type="hidden" name="enabled" value={String(!enabled)} />
                      {enabled ? (
                        <ConfirmButton
                          message={`Switch the LMS off for ${inst.name}? Their lecturers and students lose access to courses and quizzes (nothing is deleted, and attendance is unaffected).`}
                          className="rounded-md border px-3 py-1.5 text-xs font-medium text-destructive hover:bg-muted"
                        >
                          Switch off
                        </ConfirmButton>
                      ) : (
                        <button
                          type="submit"
                          className="rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                        >
                          Switch on
                        </button>
                      )}
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {(institutions ?? []).length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No institutions found.</p>
        ) : null}
      </div>
    </main>
  );
}
