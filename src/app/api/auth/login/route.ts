import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession, verifyPassword } from "@/lib/auth";
import { assertSameOrigin, errorJson, json } from "@/lib/http";

const schema = z.object({
  email: z.string().email().max(200),
  password: z.string().min(1).max(128),
});

// Small in-memory throttle; use Redis/Upstash for multi-instance production.
const attempts = new Map<string, { count: number; resetAt: number }>();

export async function POST(request: Request) {
  if (!assertSameOrigin(request)) return errorJson("Cross-site request blocked.", 403);
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return errorJson("Enter a valid email and password.", 400);

  const email = parsed.data.email.trim().toLowerCase();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const key = `${ip}:${email}`;
  const now = Date.now();
  const record = attempts.get(key);
  if (record && record.resetAt > now && record.count >= 8) {
    return errorJson("Too many login attempts. Please wait 15 minutes and try again.", 429);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  const ok = await verifyPassword(parsed.data.password, user?.passwordHash);
  if (!user || !user.isActive || !ok) {
    const current = record && record.resetAt > now ? record : { count: 0, resetAt: now + 15 * 60000 };
    current.count += 1;
    attempts.set(key, current);
    return errorJson("Invalid email or password.", 401);
  }

  attempts.delete(key);
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  await createSession(user.id);
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return json({ user: safeUser });
}
