// tests/unit/auth.test.js

// aws-jwt-verify is mocked so requiring the Cognito strategy does not reach the network.
// The real module downloads the pool's JWKS at startup, which would make these tests
// depend on both a live pool and an internet connection.
const mockVerify = jest.fn();
const mockHydrate = jest.fn(() => Promise.resolve());

jest.mock('aws-jwt-verify', () => ({
  CognitoJwtVerifier: {
    create: () => ({ hydrate: mockHydrate, verify: mockVerify }),
  },
}));

const COGNITO_ENV = {
  AWS_COGNITO_POOL_ID: 'us-east-2_TestPool',
  AWS_COGNITO_CLIENT_ID: 'test-client-id',
};

// Load src/auth with exactly the given environment, and nothing left over from the last load
const loadAuth = (env) => {
  jest.resetModules();

  const saved = { ...process.env };
  delete process.env.AWS_COGNITO_POOL_ID;
  delete process.env.AWS_COGNITO_CLIENT_ID;
  delete process.env.HTPASSWD_FILE;
  Object.assign(process.env, env);

  try {
    return require('../../src/auth');
  } finally {
    // Restore in a finally, so a module that throws on load still leaves the env clean
    // for the suites that run after this one.
    process.env = saved;
  }
};

describe('auth strategy selection', () => {
  afterAll(() => jest.resetModules());

  test('Cognito is used when the pool and client ids are set', () => {
    const auth = loadAuth(COGNITO_ENV);
    expect(typeof auth.strategy).toBe('function');
    expect(typeof auth.authenticate).toBe('function');
  });

  test('Basic Auth is used when only HTPASSWD_FILE is set', () => {
    const auth = loadAuth({ HTPASSWD_FILE: 'tests/.htpasswd' });
    expect(typeof auth.strategy).toBe('function');
    expect(typeof auth.authenticate).toBe('function');
  });

  test('configuring both at once is refused', () => {
    expect(() => loadAuth({ ...COGNITO_ENV, HTPASSWD_FILE: 'tests/.htpasswd' })).toThrow(
      /both AWS Cognito and HTTP Basic Auth/
    );
  });

  test('configuring neither is refused', () => {
    expect(() => loadAuth({})).toThrow(/no authorization configuration found/);
  });

  test('Basic Auth is refused in production', () => {
    // Basic Auth reads a plaintext htpasswd file. It exists for tests, and falling back
    // to it on a deployed server would silently downgrade the whole auth story.
    const saved = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      expect(() => loadAuth({ HTPASSWD_FILE: 'tests/.htpasswd' })).toThrow(
        /no authorization configuration found/
      );
    } finally {
      process.env.NODE_ENV = saved;
    }
  });
});

describe('basic-auth', () => {
  afterAll(() => jest.resetModules());

  test('refuses to load without HTPASSWD_FILE', () => {
    jest.resetModules();
    const saved = process.env.HTPASSWD_FILE;
    delete process.env.HTPASSWD_FILE;
    try {
      expect(() => require('../../src/auth/basic-auth')).toThrow(/HTPASSWD_FILE/);
    } finally {
      process.env.HTPASSWD_FILE = saved;
    }
  });
});

describe('cognito', () => {
  // Build the strategy and hand back the verify callback it was constructed with, so the
  // token handling can be driven directly without standing up an HTTP request.
  const strategyCallback = () => {
    jest.resetModules();
    Object.assign(process.env, COGNITO_ENV);
    const cognito = require('../../src/auth/cognito');
    const strategy = cognito.strategy();
    return strategy._verify;
  };

  afterAll(() => {
    delete process.env.AWS_COGNITO_POOL_ID;
    delete process.env.AWS_COGNITO_CLIENT_ID;
    jest.resetModules();
  });

  test('refuses to load without the pool and client ids', () => {
    jest.resetModules();
    const saved = { ...process.env };
    delete process.env.AWS_COGNITO_POOL_ID;
    delete process.env.AWS_COGNITO_CLIENT_ID;
    try {
      expect(() => require('../../src/auth/cognito')).toThrow(/AWS_COGNITO_POOL_ID/);
    } finally {
      process.env = saved;
    }
  });

  test('a failure caching the JWKS is logged, not thrown', async () => {
    // The pool's public keys are fetched at startup. A network blip there must not take
    // the process down, since the verifier fetches them again on first use.
    mockHydrate.mockRejectedValueOnce(new Error('network unreachable'));
    jest.resetModules();
    Object.assign(process.env, COGNITO_ENV);

    expect(() => require('../../src/auth/cognito')).not.toThrow();
    // Let the rejected hydrate() settle so its handler runs before the test ends.
    await Promise.resolve();
  });

  test('a valid token resolves to the user email', async () => {
    mockVerify.mockResolvedValueOnce({ sub: 'opaque-sub', email: 'user@example.com' });
    const done = jest.fn();

    await strategyCallback()('a.valid.token', done);

    expect(done).toHaveBeenCalledWith(null, 'user@example.com');
  });

  test('an invalid token is rejected without throwing', async () => {
    mockVerify.mockRejectedValueOnce(new Error('invalid signature'));
    const done = jest.fn();

    await strategyCallback()('a.bad.token', done);

    expect(done).toHaveBeenCalledWith(null, false);
  });
});
