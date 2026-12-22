// Supabase-klient. Auth + Postgres + realtid + RLS för familjedelning.
// Sätt VITE_SUPABASE_URL och VITE_SUPABASE_ANON_KEY i .env (se .env.example).

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** True när miljön är konfigurerad — låter UI köra i demo-läge utan backend. */
export const harSupabase = Boolean(url && anonKey);

export const supabase = harSupabase
  ? createClient(url!, anonKey!)
  : null;

export async function loggaInMedEpost(epost: string) {
  if (!supabase) throw new Error("Supabase är inte konfigurerat ännu.");
  return supabase.auth.signInWithOtp({
    email: epost,
    options: { emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).href },
  });
}

/** Raderar kontot. Är personen ensam i hushållet raderas även dess data. */
export async function raderaKonto() {
  if (!supabase) throw new Error("Supabase är inte konfigurerat ännu.");
  const { error } = await supabase.rpc("delete_my_account");
  if (error) throw error;
  // Kontot finns inte längre, så sessionen kan bara rensas lokalt.
  await supabase.auth.signOut({ scope: "local" });
}

export async function loggaUt() {
  if (!supabase) return;
  await supabase.auth.signOut();
}
