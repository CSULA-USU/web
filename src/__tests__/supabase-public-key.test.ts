import {
  assertPublicSupabaseEnv,
  classifySupabaseKey,
  findPublicSupabaseKeyProblems,
  isPrivilegedSupabaseKey,
} from 'lib/supabasePublicKey';

// Unsigned stand-ins with the claims Supabase's legacy keys carry. Nothing here is a real key.
const fakeJwt = (claims: Record<string, unknown>) =>
  [
    Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
      'base64url',
    ),
    Buffer.from(JSON.stringify(claims)).toString('base64url'),
    'not-a-real-signature',
  ].join('.');

const SERVICE_ROLE_JWT = fakeJwt({
  iss: 'supabase',
  ref: 'testproject',
  role: 'service_role',
});
const ANON_JWT = fakeJwt({ iss: 'supabase', ref: 'testproject', role: 'anon' });
const SECRET_KEY = 'sb_secret_TESTONLY0000000000000000';
const PUBLISHABLE_KEY = 'sb_publishable_TESTONLY000000000000';

describe('classifySupabaseKey', () => {
  it.each([
    [PUBLISHABLE_KEY, 'publishable'],
    [SECRET_KEY, 'secret'],
    [SERVICE_ROLE_JWT, 'legacy-service-role'],
    [ANON_JWT, 'legacy-anon'],
    [fakeJwt({ role: 'authenticated' }), 'jwt-other'],
    ['test-anon-key', 'unknown'],
    ['', 'missing'],
    [undefined, 'missing'],
  ])('%s → %s', (value, kind) => {
    expect(classifySupabaseKey(value)).toBe(kind);
  });

  it('treats every non-anon role as privileged, not just service_role', () => {
    expect(isPrivilegedSupabaseKey(SECRET_KEY)).toBe(true);
    expect(isPrivilegedSupabaseKey(SERVICE_ROLE_JWT)).toBe(true);
    expect(isPrivilegedSupabaseKey(fakeJwt({ role: 'supabase_admin' }))).toBe(
      true,
    );
    expect(isPrivilegedSupabaseKey(PUBLISHABLE_KEY)).toBe(false);
    expect(isPrivilegedSupabaseKey(ANON_JWT)).toBe(false);
  });
});

describe('assertPublicSupabaseEnv (the build gate)', () => {
  const baseEnv = {
    NEXT_PUBLIC_SUPABASE_URL: 'https://testproject.supabase.co',
    NEXT_PUBLIC_SUPABASE_ANON_KEY: PUBLISHABLE_KEY,
    SUPABASE_SERVICE_ROLE_KEY: SECRET_KEY,
  };

  it('passes a publishable public key with the secret kept server-side', () => {
    expect(() => assertPublicSupabaseEnv(baseEnv)).not.toThrow();
  });

  it.each([
    ['a legacy service_role JWT', SERVICE_ROLE_JWT],
    ['a new-style secret key', SECRET_KEY],
  ])('rejects %s in the public variable', (_label, value) => {
    expect(() =>
      assertPublicSupabaseEnv({
        ...baseEnv,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: value,
      }),
    ).toThrow(/NEXT_PUBLIC_SUPABASE_ANON_KEY holds/);
  });

  it('rejects a privileged key in any NEXT_PUBLIC_ variable, whatever it is called', () => {
    const problems = findPublicSupabaseKeyProblems({
      ...baseEnv,
      NEXT_PUBLIC_SOMETHING_ELSE: SERVICE_ROLE_JWT,
    });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^NEXT_PUBLIC_SOMETHING_ELSE holds/);
  });

  it('ignores the secret key in its own, server-only variable', () => {
    expect(findPublicSupabaseKeyProblems(baseEnv)).toEqual([]);
  });

  it.each([
    ['a legacy anon JWT', ANON_JWT, /legacy anon JWT/],
    ['an unrecognizable value', 'test-anon-key', /not a recognizable/],
    ['nothing at all', undefined, /not set/],
  ])('requires the real publishable key, not %s', (_label, value, message) => {
    expect(() =>
      assertPublicSupabaseEnv({
        ...baseEnv,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: value,
      }),
    ).toThrow(message);
  });

  it('never echoes a key value in its error', () => {
    let message = '';
    try {
      assertPublicSupabaseEnv({
        ...baseEnv,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: SERVICE_ROLE_JWT,
        NEXT_PUBLIC_OTHER: SECRET_KEY,
      });
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).not.toBe('');
    for (const secretPart of [
      ...SERVICE_ROLE_JWT.split('.'),
      SECRET_KEY,
      'TESTONLY',
    ]) {
      expect(message).not.toContain(secretPart);
    }
  });
});

describe('lib/supabase (the browser client)', () => {
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  afterEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  const loadClient = () =>
    jest.isolateModules(() => {
      require('lib/supabase');
    });

  it('refuses to start with a privileged key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = SERVICE_ROLE_JWT;
    expect(loadClient).toThrow(/privileged key/);
  });

  it('starts with a publishable key', () => {
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = PUBLISHABLE_KEY;
    expect(loadClient).not.toThrow();
  });
});
