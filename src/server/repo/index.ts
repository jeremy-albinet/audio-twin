import "server-only";
import { isDemoMode, isSupabaseConfigured } from "@/lib/env";
import { memoryRepo } from "./memory";
import { supabaseRepo } from "./supabase";
import type { Repo } from "./types";

export function getRepo(): Repo {
  if (isSupabaseConfigured()) return supabaseRepo;
  if (isDemoMode()) return memoryRepo;
  throw new Error("Supabase is not configured. Copy .env.example to .env.local and fill it in.");
}
