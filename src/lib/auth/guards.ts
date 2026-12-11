import "server-only";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { auth } from "@/lib/auth/auth";
import { getRoleHomePath } from "@/lib/auth/auth.config";

export async function requirePageSession(allowedRoles?: UserRole[]) {
  const session = await auth();
  if (!session?.user) {
    redirect("/login");
  }
  if (allowedRoles && !allowedRoles.includes(session.user.role)) {
    redirect(getRoleHomePath(session.user.role));
  }
  return session;
}

export async function requireApiSession(allowedRoles?: UserRole[]) {
  const session = await auth();
  if (!session?.user) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(session.user.role)) {
    return {
      session: null,
      errorResponse: NextResponse.json(
        { error: "Forbidden: insufficient role permissions." },
        { status: 403 }
      ),
    };
  }
  return { session, errorResponse: null };
}
