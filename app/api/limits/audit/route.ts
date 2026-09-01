import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { listAudit } from "@/lib/makerChecker";

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
  return NextResponse.json({ audit: listAudit() });
}
