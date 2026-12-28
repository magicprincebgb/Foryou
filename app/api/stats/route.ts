import { NextResponse, connection } from "next/server";
import { getSiteStats, incrementVisitCount } from "@/lib/stats";

export async function GET() {
  await connection();
  const stats = await getSiteStats();
  return NextResponse.json(stats, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST() {
  const stats = await incrementVisitCount();
  return NextResponse.json(stats, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}
