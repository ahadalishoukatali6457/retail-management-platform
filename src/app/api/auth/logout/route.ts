import { destroySession } from "@/lib/auth";
import { assertSameOrigin, errorJson, json } from "@/lib/http";

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return errorJson("Cross-site request blocked.", 403);
  await destroySession();
  return json({ ok: true });
}
