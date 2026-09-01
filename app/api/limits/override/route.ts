import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  createOverrideRequest,
  listRequests,
  MakerCheckerError,
} from "@/lib/makerChecker";

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json({ requests: listRequests() });
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid body" }, { status: 400 });

  try {
    const request = createOverrideRequest({
      desk: body.desk,
      symbol: body.symbol,
      currentLimit: Number(body.currentLimit),
      requestedLimit: Number(body.requestedLimit),
      reason: String(body.reason ?? ""),
      makerUsername: session.sub,
      makerRole: session.role,
    });
    return NextResponse.json({ request }, { status: 201 });
  } catch (e) {
    if (e instanceof MakerCheckerError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: 422 });
    }
    return NextResponse.json({ error: "unexpected error" }, { status: 500 });
  }
}
