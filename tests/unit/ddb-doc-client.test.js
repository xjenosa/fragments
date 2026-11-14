// tests/unit/ddb-doc-client.test.js

// The client is configured from the environment at require time, so each case has to reset
// the module registry and build a fresh one rather than reconfiguring a shared instance.
describe('ddbDocClient', () => {
  const realEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...realEnv };
  });

  afterAll(() => {
    process.env = realEnv;
  });

  const loadClient = () => require('../../src/model/data/aws/ddbDocClient');

  test('marshalls class instances, so a Fragment can be stored directly', () => {
    // Fragment instances are class instances, not plain objects. Without this the
    // marshaller refuses them and every save fails.
    expect(loadClient().config.translateConfig.marshallOptions.convertClassInstanceToMap).toBe(
      true
    );
  });

  test('returns native numbers rather than strings', () => {
    // So that `size` arrives as a number and the routes do not have to coerce it back.
    expect(loadClient().config.translateConfig.unmarshallOptions.wrapNumbers).toBe(false);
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

  test('uses an alternate endpoint when one is set', async () => {
    process.env.AWS_REGION = 'us-east-2';
    process.env.AWS_DYNAMODB_ENDPOINT_URL = 'http://dynamodb-local:8000';

    const endpoint = await loadClient().config.endpoint();
    expect(endpoint.hostname).toBe('dynamodb-local');
    expect(endpoint.port).toBe(8000);
  });

  test('sets no endpoint at all when none is configured', () => {
    process.env.AWS_REGION = 'us-east-2';
    delete process.env.AWS_DYNAMODB_ENDPOINT_URL;

    // Passing undefined leaves the key absent rather than empty, so the SDK resolves the
    // real regional host through its own provider. This is the deployed behaviour on ECS.
    expect(loadClient().config.endpoint).toBe(undefined);
  });
});
