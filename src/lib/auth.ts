import { cookies, headers } from "next/headers";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./prisma";

export const SESSION_COOKIE = "retail_session";
const SESSION_DAYS = 7;
const DUMMY_HASH = "$2a$12$abcdefghijklmnopqrstuuVzvJqJqJqJqJqJqJqJqJqJqJqJqJqJq";

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash?: string | null): Promise<boolean> {
  return bcrypt.compare(password, hash || DUMMY_HASH);
}

export async function createSession(userId: string) {
  const token = crypto.randomBytes(32).toString("base64url");
  const headerList = await headers();
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_DAYS * 86400000),
      ipAddress: headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
      userAgent: headerList.get("user-agent"),
    },
  });
  const cookieStore = await cookies();
  const isHttps = headerList.get("x-forwarded-proto") === "https";
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: isHttps,
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  const headerList = await headers();
  cookieStore.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: headerList.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: 0,
  });
}

export async function getCurrentUser() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
    if (session) await prisma.session.delete({ where: { id: session.id } }).catch(() => null);
    return null;
  }
  const { passwordHash: _passwordHash, ...user } = session.user;
  return user;
}
