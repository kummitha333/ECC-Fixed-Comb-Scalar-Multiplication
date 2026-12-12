import useSWR from 'swr';
import { supabase } from '@/app/lib/supabase';

const fetchVault = async (userId: string) => {
  const { data } = await supabase
    .from('vault_configs')
    .select('*')
    .eq('user_id', userId)
    .single();
  return data;
};

export function useVault(userId: string) {
  const { data, error, isLoading } = useSWR(
    userId ? `vault/${userId}` : null,
    () => fetchVault(userId),
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000, 
    }
  );

  return { vault: data, error, isLoading };
}