import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase";

export const BASE_VISIT_COUNT = 100;
export const BASE_LINKS_GENERATED = 45;

export interface SiteStats {
  visits: number;
  linksGenerated: number;
}

interface SiteStatsRow {
  visit_count: number;
  links_generated: number;
}

// Graceful in-memory fallback if site_stats table has not been provisioned yet
const fallbackStats: SiteStats = {
  visits: BASE_VISIT_COUNT,
  linksGenerated: BASE_LINKS_GENERATED,
};

function parseRpcStats(data: unknown): SiteStats | null {
  const row = (Array.isArray(data) ? data[0] : data) as
    | Partial<SiteStatsRow>
    | null
    | undefined;
  if (
    row &&
    typeof row.visit_count === "number" &&
    typeof row.links_generated === "number"
  ) {
    return {
      visits: row.visit_count,
      linksGenerated: row.links_generated,
    };
  }
  return null;
}

export async function getSiteStats(): Promise<SiteStats> {
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from("site_stats")
      .select("visit_count, links_generated")
      .eq("id", 1)
      .maybeSingle<SiteStatsRow>();

    if (!error && data) {
      const parsed = {
        visits: Number(data.visit_count),
        linksGenerated: Number(data.links_generated),
      };
      fallbackStats.visits = parsed.visits;
      fallbackStats.linksGenerated = parsed.linksGenerated;
      return parsed;
    }
  } catch {
    // Fall back to in-memory counters if Supabase is unavailable
  }

  return { ...fallbackStats };
}

export async function incrementVisitCount(): Promise<SiteStats> {
  try {
    const supabase = getSupabaseAdmin();

    // Prefer atomic Postgres RPC
    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "increment_visit_count",
    );
    const parsedRpc = !rpcError ? parseRpcStats(rpcData) : null;
    if (parsedRpc) {
      fallbackStats.visits = parsedRpc.visits;
      fallbackStats.linksGenerated = parsedRpc.linksGenerated;
      return parsedRpc;
    }

    // Fallback to direct table update if RPC isn't installed yet
    const { data: existing, error: selectError } = await supabase
      .from("site_stats")
      .select("visit_count, links_generated")
      .eq("id", 1)
      .maybeSingle<SiteStatsRow>();

    if (!selectError && existing) {
      const nextVisits = Number(existing.visit_count) + 1;
      const { error: updateError } = await supabase
        .from("site_stats")
        .update({ visit_count: nextVisits, updated_at: new Date().toISOString() })
        .eq("id", 1);

      if (!updateError) {
        const result = {
          visits: nextVisits,
          linksGenerated: Number(existing.links_generated),
        };
        fallbackStats.visits = result.visits;
        fallbackStats.linksGenerated = result.linksGenerated;
        return result;
      }
    }
  } catch {
    // Fall back gracefully
  }

  fallbackStats.visits += 1;
  return { ...fallbackStats };
}

export async function incrementLinksGenerated(): Promise<SiteStats> {
  try {
    const supabase = getSupabaseAdmin();

    const { data: rpcData, error: rpcError } = await supabase.rpc(
      "increment_links_generated",
    );
    const parsedRpc = !rpcError ? parseRpcStats(rpcData) : null;
    if (parsedRpc) {
      fallbackStats.visits = parsedRpc.visits;
      fallbackStats.linksGenerated = parsedRpc.linksGenerated;
      return parsedRpc;
    }

    const { data: existing, error: selectError } = await supabase
      .from("site_stats")
      .select("visit_count, links_generated")
      .eq("id", 1)
      .maybeSingle<SiteStatsRow>();

    if (!selectError && existing) {
      const nextLinks = Number(existing.links_generated) + 1;
      const { error: updateError } = await supabase
        .from("site_stats")
        .update({
          links_generated: nextLinks,
          updated_at: new Date().toISOString(),
        })
        .eq("id", 1);

      if (!updateError) {
        const result = {
          visits: Number(existing.visit_count),
          linksGenerated: nextLinks,
        };
        fallbackStats.visits = result.visits;
        fallbackStats.linksGenerated = result.linksGenerated;
        return result;
      }
    }
  } catch {
    // Fall back gracefully
  }

  fallbackStats.linksGenerated += 1;
  return { ...fallbackStats };
}
