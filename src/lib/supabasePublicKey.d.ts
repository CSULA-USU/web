export type SupabaseKeyKind =
  | 'publishable'
  | 'secret'
  | 'legacy-service-role'
  | 'legacy-anon'
  | 'jwt-other'
  | 'unknown'
  | 'missing';

export const PUBLIC_KEY_VARIABLE: 'NEXT_PUBLIC_SUPABASE_ANON_KEY';
export function classifySupabaseKey(value: string | undefined): SupabaseKeyKind;
export function isPrivilegedSupabaseKey(value: string | undefined): boolean;
export function findPublicSupabaseKeyProblems(
  env: Record<string, string | undefined>,
): string[];
export function assertPublicSupabaseEnv(
  env: Record<string, string | undefined>,
): void;
