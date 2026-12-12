import { createClient } from "./server";

export async function getVaultHistory() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) return [];

  const { data, error } = await supabase
    .from('performance_logs')
    .select('*')
    .eq('user_id', user.id)
    .order('captured_at', { ascending: false });

  if (error) {
    console.error("Vault Query Exception:", error.message);
    return [];
  }
  return data;
}