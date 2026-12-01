/**
 * Guards the one Supabase credential allowed into the browser.
 *
 * Every `NEXT_PUBLIC_*` value is inlined into the JavaScript served to every visitor, so a secret
 * or service_role key placed there gives every visitor admin access, bypassing row-level security.
 * RLS cannot defend against a key that skips it; the check has to happen where the key enters the
 * build.
 *
 * CommonJS on purpose: `next.config.js` loads this before anything is compiled.
 *
 * Messages name the variable and what kind of key it holds, never the value — build logs are
 * readable by everyone with access to the Vercel project.
 */

const PUBLIC_KEY_VARIABLE = 'NEXT_PUBLIC_SUPABASE_ANON_KEY';

/** Claims of a JWT-shaped string, or null when it is not one. Signature is not checked. */
const decodeJwtClaims = (value) => {
  const parts = value.split('.');
  if (parts.length !== 3) return null;
  try {
    // atob, not Buffer: lib/supabase.ts runs this in the browser too, where webpack 5 provides no
    // Buffer. Node 16+ has atob globally. Supabase claims are ASCII, so its binary string is fine.
    const json = atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json);
    return claims && typeof claims === 'object' ? claims : null;
  } catch {
    return null;
  }
};

/**
 * 'publishable' | 'secret' | 'legacy-service-role' | 'legacy-anon' | 'jwt-other' | 'unknown' | 'missing'
 */
const classifySupabaseKey = (value) => {
  if (!value) return 'missing';
  if (value.startsWith('sb_publishable_')) return 'publishable';
  if (value.startsWith('sb_secret_')) return 'secret';
  const claims = decodeJwtClaims(value);
  if (claims) {
    if (claims.role === 'service_role') return 'legacy-service-role';
    if (claims.role === 'anon') return 'legacy-anon';
    return 'jwt-other';
  }
  return 'unknown';
};

/** Kinds that grant more than the public `anon` role. A JWT with any other role counts. */
const PRIVILEGED_KINDS = new Set([
  'secret',
  'legacy-service-role',
  'jwt-other',
]);

const isPrivilegedSupabaseKey = (value) =>
  PRIVILEGED_KINDS.has(classifySupabaseKey(value));

const DESCRIPTIONS = {
  secret: 'a Supabase secret key (sb_secret_…)',
  'legacy-service-role': 'a legacy service_role JWT',
  'jwt-other': 'a JWT with a role other than anon',
  'legacy-anon':
    'a legacy anon JWT; use the publishable key (sb_publishable_…) from Supabase → Settings → API Keys',
  unknown: 'not a recognizable Supabase publishable key',
  missing: 'not set',
};

/**
 * Problems with the public environment, as messages safe to print. Empty when it is fine.
 *
 * Checks every NEXT_PUBLIC_* variable for privileged credentials, not just the Supabase one: a
 * secret pasted into the wrong variable leaks the same way whatever it is called.
 */
const findPublicSupabaseKeyProblems = (env) => {
  const problems = [];

  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith('NEXT_PUBLIC_') || typeof value !== 'string') continue;
    if (isPrivilegedSupabaseKey(value)) {
      problems.push(
        `${name} holds ${
          DESCRIPTIONS[classifySupabaseKey(value)]
        }. NEXT_PUBLIC_* values ship to every visitor's browser; a privileged key belongs only in SUPABASE_SERVICE_ROLE_KEY.`,
      );
    }
  }

  const publicKeyKind = classifySupabaseKey(env[PUBLIC_KEY_VARIABLE]);
  if (publicKeyKind !== 'publishable' && !PRIVILEGED_KINDS.has(publicKeyKind)) {
    problems.push(
      `${PUBLIC_KEY_VARIABLE} is ${DESCRIPTIONS[publicKeyKind]}. It must be the project's publishable key (sb_publishable_…).`,
    );
  }

  return problems;
};

/** Throws, without echoing any value, when the public environment would leak or misconfigure. */
const assertPublicSupabaseEnv = (env) => {
  const problems = findPublicSupabaseKeyProblems(env);
  if (problems.length) {
    throw new Error(
      `Refusing to build with an unsafe Supabase configuration:\n- ${problems.join(
        '\n- ',
      )}`,
    );
  }
};

module.exports = {
  PUBLIC_KEY_VARIABLE,
  classifySupabaseKey,
  isPrivilegedSupabaseKey,
  findPublicSupabaseKeyProblems,
  assertPublicSupabaseEnv,
};
