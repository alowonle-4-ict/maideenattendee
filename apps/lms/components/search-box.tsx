import { Search } from "lucide-react";

/** A plain GET form to the course search page; works without JavaScript. */
export function SearchBox({ courseId, defaultValue = "", dark = false }: { courseId: string; defaultValue?: string; dark?: boolean }) {
  return (
    <form action={`/learn/${courseId}/search`} method="get" role="search" className="relative w-full max-w-md">
      <Search className={`pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 ${dark ? "text-slate-400" : "text-muted-foreground"}`} aria-hidden />
      <input
        type="search"
        name="q"
        defaultValue={defaultValue}
        minLength={2}
        maxLength={100}
        required
        placeholder="Search this course"
        aria-label="Search this course"
        className={`w-full rounded-full border py-2 pl-9 pr-4 text-sm ${
          dark ? "border-slate-600 bg-slate-800 text-white placeholder:text-slate-400" : "border-input bg-background"
        }`}
      />
    </form>
  );
}
