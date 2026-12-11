import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig, getRoleHomePath } from "@/lib/auth/auth.config";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname } = req.nextUrl;
  const session = req.auth;

  const isStudentRoute =
    pathname.startsWith("/student") || pathname.startsWith("/exam");
  const isTeacherRoute =
    pathname.startsWith("/teacher") || pathname.startsWith("/evaluation");
  const isAdminRoute = pathname.startsWith("/admin");

  if (!isStudentRoute && !isTeacherRoute && !isAdminRoute) {
    return NextResponse.next();
  }

  if (!session?.user) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const role = session.user.role;
  if (isStudentRoute && role !== "STUDENT") {
    return NextResponse.redirect(new URL(getRoleHomePath(role), req.url));
  }
  if (isTeacherRoute && role !== "TEACHER") {
    return NextResponse.redirect(new URL(getRoleHomePath(role), req.url));
  }
  if (isAdminRoute && role !== "ADMIN") {
    return NextResponse.redirect(new URL(getRoleHomePath(role), req.url));
  }

  return NextResponse.next();
});

export const config = {
  matcher: [
    "/student/:path*",
    "/exam/:path*",
    "/teacher/:path*",
    "/evaluation/:path*",
    "/admin/:path*",
  ],
};
