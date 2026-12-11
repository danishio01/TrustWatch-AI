import "server-only";
import { SignJWT, jwtVerify } from "jose";

export interface RealtimeTokenClaims {
  userId: string;
  role: "STUDENT" | "TEACHER" | "ADMIN";
  examId: string;
  attemptId?: string;
}

function getSecretKey(): Uint8Array {
  const secret =
    process.env.REALTIME_TOKEN_SECRET || process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error("REALTIME_TOKEN_SECRET is not configured.");
  }
  return new TextEncoder().encode(secret);
}

export async function signRealtimeToken(
  claims: RealtimeTokenClaims
): Promise<string> {
  return new SignJWT({
    role: claims.role,
    examId: claims.examId,
    ...(claims.attemptId ? { attemptId: claims.attemptId } : {}),
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(claims.userId)
    .setIssuedAt()
    .setExpirationTime("2h")
    .sign(getSecretKey());
}

export async function verifyRealtimeToken(
  token: string
): Promise<RealtimeTokenClaims> {
  const { payload } = await jwtVerify(token, getSecretKey());
  if (!payload.sub || !payload.role || !payload.examId) {
    throw new Error("Invalid realtime token claims.");
  }
  return {
    userId: payload.sub,
    role: payload.role as RealtimeTokenClaims["role"],
    examId: String(payload.examId),
    attemptId: payload.attemptId ? String(payload.attemptId) : undefined,
  };
}
