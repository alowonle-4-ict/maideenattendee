import "server-only";

import type { loadCourse } from "@/lib/courses";
import { createAdminClient } from "@/lib/supabase/admin";

import { computeBadges, mergeStored, type BadgeStatus } from "./badges.ts";

type Course = Awaited<ReturnType<typeof loadCourse>>;

/**
 * A student's badges for one course. Progress is read as the student (RLS
 * returns only their own); newly earned badges are then stored with the
 * service role, which is the only way badges get written. Returns the keys
 * earned just now, so the page can celebrate them once.
 */
export async function loadCourseBadges(c: Course): Promise<{ badges: BadgeStatus[]; fresh: string[] }> {
  const { supabase, user, course, sections, lessons, progress } = c;
  const lms = supabase.schema("lms");
  const [{ data: quizzes }, { data: attempts }, { data: assignments }, { data: submissions }, { data: stored }] = await Promise.all([
    lms.from("assessments").select("id, pass_mark").eq("course_id", course.id).eq("is_published", true),
    lms.from("attempts").select("assessment_id, score, max_score, submitted_at").eq("course_id", course.id).eq("student_id", user.id).in("status", ["submitted", "graded"]),
    lms.from("assignments").select("id, due_at").eq("course_id", course.id).eq("is_published", true),
    lms.from("assignment_submissions").select("assignment_id, is_late, submitted_at").eq("course_id", course.id).eq("student_id", user.id),
    lms.from("badges_earned").select("badge_key, title, earned_at").eq("course_id", course.id).eq("user_id", user.id),
  ]);

  const published = lessons.filter((l) => l.is_published !== false);
  const completedAt = new Map<string, string>();
  for (const l of published) {
    const at = progress.get(l.id)?.completed_at;
    if (at) completedAt.set(l.id, at);
  }
  const computed = computeBadges({
    sections: sections.map((s) => ({ id: s.id, title: s.title })),
    lessons: published.map((l) => ({ id: l.id, section_id: l.section_id })),
    completedAt,
    quizzes: (quizzes ?? []).map((q) => ({ id: q.id as string, passMark: q.pass_mark === null ? null : Number(q.pass_mark) })),
    attempts: (attempts ?? []).map((a) => ({
      assessmentId: a.assessment_id as string,
      score: a.score === null ? null : Number(a.score),
      maxScore: a.max_score === null ? null : Number(a.max_score),
      submittedAt: a.submitted_at as string | null,
    })),
    assignments: (assignments ?? []).map((a) => ({ id: a.id as string, dueAt: a.due_at as string | null })),
    submissions: (submissions ?? []).map((s) => ({ assignmentId: s.assignment_id as string, isLate: s.is_late as boolean, submittedAt: s.submitted_at as string })),
  });

  const have = new Set((stored ?? []).map((s) => s.badge_key as string));
  const toStore = computed.filter((b) => b.earned && !have.has(b.key));
  let fresh: string[] = [];
  if (toStore.length) {
    const { data: inserted, error } = await createAdminClient()
      .schema("lms")
      .from("badges_earned")
      .upsert(
        toStore.map((b) => ({ user_id: user.id, course_id: course.id, badge_key: b.key, title: b.title, earned_at: b.earnedAt ?? new Date().toISOString() })),
        { onConflict: "user_id,course_id,badge_key", ignoreDuplicates: true },
      )
      .select("badge_key");
    if (error) console.error("storing badges failed", error.message);
    fresh = (inserted ?? []).map((r) => r.badge_key as string);
  }

  const all = [
    ...(stored ?? []).map((s) => ({ key: s.badge_key as string, title: s.title as string, earnedAt: s.earned_at as string })),
    ...toStore.map((b) => ({ key: b.key, title: b.title, earnedAt: b.earnedAt ?? new Date().toISOString() })),
  ];
  return { badges: mergeStored(computed, all), fresh };
}
