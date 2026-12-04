"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { createLecturerCourse, type ActionState } from "@/lib/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const initial: ActionState = { ok: false };

export function CreateCourseForm() {
  const router = useRouter();
  const [state, action, pending] = React.useActionState(createLecturerCourse, initial);
  React.useEffect(() => {
    if (state.ok && state.data?.courseId) router.push(`/lecturer/courses/${state.data.courseId}`);
  }, [state, router]);
  return <form action={action} className="grid gap-4 rounded-xl border bg-card p-5 sm:grid-cols-2">
    <div className="sm:col-span-2"><h2 className="font-semibold">Create a course</h2><p className="text-sm text-muted-foreground">Add a course, then upload its student roster.</p></div>
    <div className="space-y-1.5"><Label htmlFor="course-code">Course code</Label><Input id="course-code" name="code" required placeholder="CSC 101" />{state.fieldErrors?.code && <p className="text-xs text-destructive">{state.fieldErrors.code}</p>}</div>
    <div className="space-y-1.5"><Label htmlFor="course-title">Course title</Label><Input id="course-title" name="title" required placeholder="Introduction to Computing" />{state.fieldErrors?.title && <p className="text-xs text-destructive">{state.fieldErrors.title}</p>}</div>
    <div className="space-y-1.5"><Label htmlFor="course-units">Credit units</Label><Input id="course-units" name="credit_units" type="number" min="1" max="12" defaultValue="3" /></div>
    <div className="space-y-1.5"><Label htmlFor="course-level">Level (optional)</Label><Input id="course-level" name="level" placeholder="100" /></div>
    {state.message && !state.ok && <p className="text-sm text-destructive sm:col-span-2">{state.message}</p>}
    <div className="sm:col-span-2"><Button disabled={pending}>{pending ? <Loader2 className="animate-spin" /> : <Plus />}{pending ? "Creating…" : "Create course"}</Button></div>
  </form>;
}
