import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { decideOverrideRequest, MakerCheckerError } from "@/lib/makerChecker";

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body?.requestId || typeof body.approve !== "boolean") {
    return NextResponse.json({ error: "requestId and approve required" }, { status: 400 });
  }

  try {
    const decided = decideOverrideRequest({
      requestId: body.requestId,
      approve: body.approve,
      checkerUsername: session.sub,
      checkerRole: session.role,
      note: body.note,
    });
    return NextResponse.json({ request: decided });
  } catch (e) {
    if (e instanceof MakerCheckerError) {
      const status = e.code === "SELF_APPROVAL" || e.code === "FORBIDDEN_CHECKER" ? 403 : 422;
      return NextResponse.json({ error: e.message, code: e.code }, { status });
    }
    return NextResponse.json({ error: "unexpected error" }, { status: 500 });
  }
}
