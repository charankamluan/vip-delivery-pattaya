import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && publishableKey);
export const supabase = supabaseConfigured
  ? createClient(url, publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

export async function deliveryApi(payload) {
  if (!supabase) throw new Error("Supabase is not configured yet. Add the two VITE_SUPABASE values to your .env file.");
  const { data, error } = await supabase.functions.invoke("vip-delivery-api", { body: payload });
  if (error) {
    const detail = data?.error || error.message || "The server request failed.";
    throw new Error(detail);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
