"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { fromLagosInput } from "@/lib/lagos-time";
import { parseCriteria } from "@/lib/peer-review";
import { createClient } from "@/lib/supabase/server";

// Peer review settings for course staff. Writes run as the signed-in user:
// RLS allows only course managers, and the database freezes the rubric and
// the reviewer list once the first review is in.

export type SettingsState = { ok: boolean; message: string | null };

const uuid = z.string().uuid();

// Our own database messages are safe to show; anything else gets a generic one.
function friendly(message: string | undefined, fallback: string): string {
  const known = [
    "Reviews have started, so the criteria can no longer change",
    "Reviews have started, so reviewers can no longer be reassigned",
    "At least two students must submit before peer review can start",
    "Add between 1 and 10 criteria",
  ];
  return known.find((k) => message?.includes(k)) ?? fallback;
}

function refresh(courseId: string, assignmentId: string) {
  revalidatePath(`/learn/${courseId}/manage/assignments/${assignmentId}`, "layout");
  revalidatePath(`/learn/${courseId}/assignments/${assignmentId}`, "layout");
}

export async function savePeerSettings(_prev: SettingsState, formData: FormData): Promise<SettingsState> {
  const parsed = z
    .object({ courseId: uuid, assignmentId: uuid, criteria: z.string().max(5000), perStudent: z.coerce.number().int().min(1).max(5), dueAt: z.string() })
    .safeParse({
      courseId: formData.get("courseId"),
      assignmentId: formData.get("assignmentId"),
      criteria: formData.get("criteria") ?? "",
      perStudent: formData.get("perStudent"),
      dueAt: formData.get("dueAt") ?? "",
    });
  if (!parsed.success) return { ok: false, message: "Check the settings." };
  const d = parsed.data;
  const criteria = parseCriteria(d.criteria);
  if (!criteria.length) return { ok: false, message: "Add at least one criterion, one per line." };
  const dueAt = d.dueAt ? fromLagosInput(d.dueAt) : null;
  if (d.dueAt && !dueAt) return { ok: false, message: "Check the review deadline." };

  const supabase = await createClient();
  const lms = supabase.schema("lms");
  const { data: existing } = await lms.from("peer_review_settings").select("assignment_id").eq("assignment_id", d.assignmentId).maybeSingle();
  const values = { criteria, reviews_per_student: d.perStudent, due_at: dueAt };
  const { error } = existing
    ? await lms.from("peer_review_settings").update(values).eq("assignment_id", d.assignmentId)
    : await lms.from("peer_review_settings").insert({ assignment_id: d.assignmentId, ...values });
  if (error) return { ok: false, message: friendly(error.message, "You don't have permission to change this assignment.") };
  refresh(d.courseId, d.assignmentId);
  return { ok: true, message: existing ? "Saved." : "Peer review is on. Assign reviewers once students have submitted." };
}

function ids(formData: FormData) {
  return z.object({ courseId: uuid, assignmentId: uuid }).safeParse({ courseId: formData.get("courseId"), assignmentId: formData.get("assignmentId") });
}

export async function assignReviewers(formData: FormData) {
  const parsed = ids(formData);
  if (!parsed.success) return;
  const { courseId, assignmentId } = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.schema("lms").rpc("assign_peer_reviews", { p_assignment_id: assignmentId });
  refresh(courseId, assignmentId);
  const base = `/learn/${courseId}/manage/assignments/${assignmentId}/peer-review`;
  if (error) redirect(`${base}?error=${encodeURIComponent(friendly(error.message, "Couldn't assign reviewers. Try again."))}`);
  redirect(`${base}?assigned=${Number(data) || 0}`);
}

export async function turnOffPeerReview(formData: FormData) {
  const parsed = ids(formData);
  if (!parsed.success) return;
  const { courseId, assignmentId } = parsed.data;
  const supabase = await createClient();
  await supabase.schema("lms").from("peer_review_settings").delete().eq("assignment_id", assignmentId);
  refresh(courseId, assignmentId);
  redirect(`/learn/${courseId}/manage/assignments/${assignmentId}/peer-review`);
}
