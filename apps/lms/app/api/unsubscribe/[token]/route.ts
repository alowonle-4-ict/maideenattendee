import { readKind, unsubscribe } from "@/lib/unsubscribe";

// One-click unsubscribe (RFC 8058): mail apps POST here from the
// List-Unsubscribe header, with no page and no confirmation.

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const kind = readKind(new URL(request.url).searchParams.get("kind"));
  const ok = await unsubscribe(token, kind);
  return new Response(ok ? "Unsubscribed" : "Link not recognised", { status: ok ? 200 : 404, headers: { "Content-Type": "text/plain" } });
}
