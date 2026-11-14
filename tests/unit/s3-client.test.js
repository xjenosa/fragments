// tests/unit/s3-client.test.js

// The client is configured from the environment at require time, so each case has to reset
// the module registry and build a fresh one rather than reconfiguring a shared instance.
describe('s3Client', () => {
  const realEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...realEnv };
  });

  afterAll(() => {
    process.env = realEnv;
  });

  const loadClient = () => require('../../src/model/data/aws/s3Client');

  test('always uses path style addressing', () => {
    // MiniStack serves buckets as a path on localhost, where the virtual-host style that
    // real S3 prefers would have no DNS name to resolve.
    expect(loadClient().config.forcePathStyle).toBe(true);
  });

  test('takes its region from the environment', async () => {
    process.env.AWS_REGION = 'us-east-2';
    await expect(loadClient().config.region()).resolves.toBe('us-east-2');
  });

  test('uses credentials from the environment when both are set', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'an-access-key';
    process.env.AWS_SECRET_ACCESS_KEY = 'a-secret-key';
    process.env.AWS_SESSION_TOKEN = 'a-session-token';

    await expect(loadClient().config.credentials()).resolves.toEqual(
      expect.objectContaining({
        accessKeyId: 'an-access-key',
        secretAccessKey: 'a-secret-key',
        sessionToken: 'a-session-token',
      })
    );
  });

  test('leaves the session token undefined when there is none', async () => {
    process.env.AWS_ACCESS_KEY_ID = 'an-access-key';
    process.env.AWS_SECRET_ACCESS_KEY = 'a-secret-key';
    delete process.env.AWS_SESSION_TOKEN;

    const credentials = await loadClient().config.credentials();
    expect(credentials.sessionToken).toBe(undefined);
  });

  test('uses an alternate endpoint when one is set', async () => {
    process.env.AWS_REGION = 'us-east-2';
    process.env.AWS_S3_ENDPOINT_URL = 'http://ministack:4566';

    const endpoint = await loadClient().config.endpoint();
    expect(endpoint.hostname).toBe('ministack');
    expect(endpoint.port).toBe(4566);
  });

  test('sets no endpoint at all when none is configured', () => {
    process.env.AWS_REGION = 'us-east-2';
    delete process.env.AWS_S3_ENDPOINT_URL;

    // Passing undefined leaves the key absent rather than empty, so the SDK resolves the
    // real regional host through its own provider. This is the deployed behaviour on ECS.
    expect(loadClient().config.endpoint).toBe(undefined);
  });
});
