import { NextResponse, type NextRequest } from "next/server";
import {
  isValidCreationId,
  mapRowToCreationRecord,
  type CreationRow,
} from "@/lib/creations";
import { getSupabaseAdmin } from "@/lib/supabase";

const EXPIRED_ERROR_MESSAGE =
  "This ASCII art link has expired after 24 hours.";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;

  if (!id || !isValidCreationId(id)) {
    return NextResponse.json(
      { error: EXPIRED_ERROR_MESSAGE },
      {
        status: 410,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }

  try {
    const supabase = getSupabaseAdmin();

    const { data, error } = await supabase
      .from("ascii_creations")
      .select(
        "id, media_type, phrase, language_preset, config, compressed_frame_data, created_at, expires_at",
      )
      .eq("id", id)
      .maybeSingle<CreationRow>();

    if (error) {
      console.error("[GET /api/creations/[id]] Supabase fetch failed:", error.message);
      return NextResponse.json(
        { error: "Failed to load this ASCII art creation." },
        {
          status: 500,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    if (!data) {
      return NextResponse.json(
        { error: EXPIRED_ERROR_MESSAGE },
        {
          status: 410,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    const expiresAtMs = new Date(data.expires_at).getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
      // Delete expired row immediately on read
      const { error: deleteError } = await supabase
        .from("ascii_creations")
        .delete()
        .eq("id", id);

      if (deleteError) {
        console.error(
          "[GET /api/creations/[id]] Failed to delete expired row:",
          deleteError.message,
        );
      }

      return NextResponse.json(
        { error: EXPIRED_ERROR_MESSAGE },
        {
          status: 410,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    return NextResponse.json(mapRowToCreationRecord(data), {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    console.error("[GET /api/creations/[id]] Unexpected server error:", err);
    return NextResponse.json(
      { error: "Server storage is temporarily unavailable." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
