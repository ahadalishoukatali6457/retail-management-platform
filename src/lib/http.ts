import { NextResponse } from "next/server";

export function json(data: unknown, status = 200) {
  return NextResponse.json(
    JSON.parse(
      JSON.stringify(data, (_key, value) =>
        value && typeof value === "object" && value.constructor?.name === "Decimal"
          ? Number(value)
          : value,
      ),
    ),
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export function errorJson(message: string, status = 400) {
  return json({ error: message }, status);
}

export function assertSameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (fetchSite === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
