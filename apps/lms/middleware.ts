import { NextResponse, type NextRequest } from "next/server";

import { createServerClient, type CookieOptions } from "@supabase/ssr";

import { env, isSupabaseConfigured } from "@/lib/env";

// Everything under these prefixes needs a signed-in user.
const PROTECTED_PREFIXES = ["/learn", "/admin"];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!isSupabaseConfigured()) return response;

  const supabase = createServerClient(env.supabaseUrl, env.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const pathname = request.nextUrl.pathname;
  const guarded = PROTECTED_PREFIXES.some((prefix) => pathname.startsWith(prefix));

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user && guarded) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }
  } catch {
    if (guarded) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?notice=auth_unavailable";
      return NextResponse.redirect(url);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|tinymce/|icons/|samples/|sw\\.js|manifest\\.webmanifest|offline|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
