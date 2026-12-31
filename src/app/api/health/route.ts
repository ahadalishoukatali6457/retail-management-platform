import { prisma } from "@/lib/prisma";
import { json } from "@/lib/http";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return json({ ok: true, app: "Retail Management Platform", database: "connected" });
  } catch {
    return json({ ok: false, app: "Retail Management Platform", database: "unavailable" }, 503);
  }
}
