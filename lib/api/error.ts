import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { UnauthorizedError } from "@/lib/auth/session";
import { DomainError } from "@/lib/domain/errors";

export function handleApiError(err: unknown): NextResponse {
  if (err instanceof UnauthorizedError) {
    return NextResponse.json({ error: err.code, message: err.message }, { status: 401 });
  }
  if (err instanceof DomainError) {
    return NextResponse.json(
      { error: err.code, message: err.message, ...(err.details ?? {}) },
      { status: err.status },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      { error: "VALIDATION_ERROR", message: "Invalid request input", issues: err.issues },
      { status: 400 },
    );
  }
  console.error("Unhandled API error:", err);
  return NextResponse.json(
    { error: "INTERNAL_ERROR", message: "Internal server error" },
    { status: 500 },
  );
}
