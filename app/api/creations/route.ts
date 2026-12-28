import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import {
  CREATION_TTL_MS,
  MAX_CREATION_REQUEST_BYTES,
  validateCreateCreationPayload,
} from "@/lib/creations";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { incrementLinksGenerated } from "@/lib/stats";
import { getSupabaseAdmin } from "@/lib/supabase";

const RATE_LIMIT_MAX_REQUESTS = 20;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes

export async function POST(request: Request) {
  // 1. Rate limiting per client IP
  const clientIp = getClientIp(request);
  const rate = checkRateLimit(
    `create:${clientIp}`,
    RATE_LIMIT_MAX_REQUESTS,
    RATE_LIMIT_WINDOW_MS,
  );

  if (!rate.allowed) {
    return NextResponse.json(
      {
        error: "Too many links created recently. Please wait a moment and try again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  // 2. Enforce 2 MB payload size limit before & after reading body
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredBytes = Number(contentLengthHeader);
    if (Number.isFinite(declaredBytes) && declaredBytes > MAX_CREATION_REQUEST_BYTES) {
      return NextResponse.json(
        { error: "Payload exceeds the 2 MB maximum size limit." },
        { status: 413 },
      );
    }
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json(
      { error: "Unable to read request body." },
      { status: 400 },
    );
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_CREATION_REQUEST_BYTES) {
    return NextResponse.json(
      { error: "Payload exceeds the 2 MB maximum size limit." },
      { status: 413 },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { error: "Request body is not valid JSON." },
      { status: 400 },
    );
  }

  // 3. Validate payload schema & FYM1 binary matrix integrity
  const validation = validateCreateCreationPayload(parsedJson);
  if (!validation.valid) {
    return NextResponse.json(
      { error: validation.error },
      { status: validation.status },
    );
  }

  const { mediaType, phrase, languagePreset, config, compressedFrameData } =
    validation.data;

  // 4. Generate 10-character URL-safe ID and insert with 24-hour TTL
  const id = nanoid(10);
  const expiresAt = new Date(Date.now() + CREATION_TTL_MS).toISOString();

  try {
    const supabase = getSupabaseAdmin();
    const { error: dbError } = await supabase.from("ascii_creations").insert({
      id,
      media_type: mediaType,
      phrase,
      language_preset: languagePreset,
      config,
      frame_data: { compressed: compressedFrameData },
      expires_at: expiresAt,
    });

    if (dbError) {
      console.error(
        "[POST /api/creations] Supabase insert failed:",
        dbError.code,
        dbError.message,
        dbError.hint,
      );
      return NextResponse.json(
        { error: "Failed to save your creation. Please try again." },
        { status: 500 },
      );
    }
  } catch (err) {
    console.error("[POST /api/creations] Unexpected server error:", err);
    return NextResponse.json(
      { error: "Server storage is temporarily unavailable." },
      { status: 500 },
    );
  }

  // Increment persistent global links counter (non-blocking if stats table is missing)
  void incrementLinksGenerated().catch((err) => {
    console.error("[POST /api/creations] Failed to increment links counter:", err);
  });

  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://foryou.magicprincebgb.tech"
  ).replace(/\/$/, "");

  return NextResponse.json(
    {
      id,
      url: `${siteUrl}/v/${id}`,
      expiresAt,
    },
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
