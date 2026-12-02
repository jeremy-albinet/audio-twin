import { NextResponse, type NextRequest } from "next/server";
import { resolveCity, searchCities } from "@/lib/cities";

/**
 * City autocomplete: GET /api/cities?q=Brussels, Belgium
 * With &resolve=1, returns at most the one confident match for an OCR'd place.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const query = (params.get("q") ?? "").slice(0, 100);
  const resolved = params.get("resolve") === "1" ? resolveCity(query) : null;
  const cities = params.get("resolve") === "1" ? (resolved ? [resolved] : []) : searchCities(query, 8);
  return NextResponse.json({ cities }, { headers: { "Cache-Control": "public, max-age=86400" } });
}
