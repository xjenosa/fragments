// tests/unit/aws.test.js

const { Readable } = require('stream');
const { mockClient } = require('aws-sdk-client-mock');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');

// AWS_REGION has to be set before the strategy is required, because src/model/data/index.js
// reads it once at require time to choose a backend. Requiring the aws module directly
// sidesteps that choice, which is what this suite wants: the switch itself is tested
// separately, and these tests are about the strategy.
const aws = require('../../src/model/data/aws');

const s3Mock = mockClient(S3Client);

const ownerId = 'owner-1';
const id = 'fragment-1';
// The key shape the routes depend on, asserted rather than assumed.
const Key = `${ownerId}/${id}`;

const fragment = {
  ownerId,
  id,
  created: '2026-10-01T00:00:00.000Z',
  updated: '2026-10-01T00:00:00.000Z',
  type: 'text/plain',
  size: 9,
};

describe('aws data strategy', () => {
  beforeEach(() => {
    s3Mock.reset();
    process.env.AWS_S3_BUCKET_NAME = 'test-bucket';
  });

  describe('metadata', () => {
    test('writeFragment() then readFragment() round trips through JSON', async () => {
      await aws.writeFragment(fragment);
      const read = await aws.readFragment(ownerId, id);
      // A new object rather than the same one, which is what proves it was serialized.
      expect(read).toEqual(fragment);
      expect(read).not.toBe(fragment);
    });

    test('readFragment() returns nothing for an unknown id', async () => {
      expect(await aws.readFragment(ownerId, 'no-such-id')).toBe(undefined);
    });

    test('listFragments() returns ids by default', async () => {
      await aws.writeFragment({ ...fragment, id: 'a' });
      await aws.writeFragment({ ...fragment, id: 'b' });
      expect((await aws.listFragments(ownerId)).sort()).toEqual(['a', 'b', id].sort());
    });

    test('listFragments() returns full records when expanded', async () => {
      await aws.writeFragment({ ...fragment, ownerId: 'owner-expand' });
      const fragments = await aws.listFragments('owner-expand', true);
      expect(JSON.parse(fragments[0])).toEqual({ ...fragment, ownerId: 'owner-expand' });
    });

    test('listFragments() returns an empty list for an unknown owner', async () => {
      expect(await aws.listFragments('no-such-owner')).toEqual([]);
    });
  });

  describe('writeFragmentData()', () => {
    test('sends a PutObjectCommand with the bucket, key and body', async () => {
      s3Mock.on(PutObjectCommand).resolves({});
      await aws.writeFragmentData(ownerId, id, Buffer.from('Hello S3!'));

      const calls = s3Mock.commandCalls(PutObjectCommand);
      expect(calls).toHaveLength(1);
      expect(calls[0].args[0].input).toEqual({
        Bucket: 'test-bucket',
        Key,
        Body: Buffer.from('Hello S3!'),
      });
    });

    test('throws a generic error when S3 fails', async () => {
      s3Mock.on(PutObjectCommand).rejects(new Error('access denied'));
      // The S3 error is wrapped rather than surfaced, so a bucket name or a credential
      // problem cannot reach a client through the route's error handler.
      await expect(aws.writeFragmentData(ownerId, id, Buffer.from('x'))).rejects.toThrow(
        'unable to upload fragment data'
      );
    });
  });

  describe('readFragmentData()', () => {
    test('collects the response stream into a Buffer', async () => {
      s3Mock.on(GetObjectCommand).resolves({ Body: Readable.from([Buffer.from('Hello S3!')]) });
      const data = await aws.readFragmentData(ownerId, id);
      expect(Buffer.isBuffer(data)).toBe(true);
      expect(data.toString()).toBe('Hello S3!');
      expect(s3Mock.commandCalls(GetObjectCommand)[0].args[0].input).toEqual({
        Bucket: 'test-bucket',
        Key,
      });
    });

    test('reassembles a stream that arrives in several chunks', async () => {
      s3Mock.on(GetObjectCommand).resolves({
        Body: Readable.from([Buffer.from('Hello'), Buffer.from(' '), Buffer.from('S3!')]),
      });
      expect((await aws.readFragmentData(ownerId, id)).toString()).toBe('Hello S3!');
    });

    test('rejects when the stream errors part way through', async () => {
      const broken = new Readable({
        read() {
          this.destroy(new Error('connection reset'));
        },
      });
      s3Mock.on(GetObjectCommand).resolves({ Body: broken });
      await expect(aws.readFragmentData(ownerId, id)).rejects.toThrow('connection reset');
    });

    test('throws a generic error when S3 fails', async () => {
      s3Mock.on(GetObjectCommand).rejects(new Error('no such key'));
      await expect(aws.readFragmentData(ownerId, id)).rejects.toThrow(
        'unable to read fragment data'
      );
    });
  });

  describe('deleteFragment()', () => {
    test('removes the metadata and sends a DeleteObjectCommand', async () => {
      s3Mock.on(DeleteObjectCommand).resolves({});
      await aws.writeFragment({ ...fragment, id: 'to-delete' });

      await aws.deleteFragment(ownerId, 'to-delete');

      expect(await aws.readFragment(ownerId, 'to-delete')).toBe(undefined);
      expect(s3Mock.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({
        Bucket: 'test-bucket',
        Key: `${ownerId}/to-delete`,
      });
    });

    test('throws for an unknown fragment without calling S3', async () => {
      s3Mock.on(DeleteObjectCommand).resolves({});
      await expect(aws.deleteFragment(ownerId, 'no-such-id')).rejects.toThrow();
      // The ordering in deleteFragment() is what makes this true: a DeleteObjectCommand
      // for a missing key succeeds, so reaching S3 at all would turn this into a no-op.
      expect(s3Mock.commandCalls(DeleteObjectCommand)).toHaveLength(0);
    });

    test('throws a generic error when S3 fails', async () => {
      s3Mock.on(DeleteObjectCommand).rejects(new Error('access denied'));
      await aws.writeFragment({ ...fragment, id: 'delete-fails' });
      await expect(aws.deleteFragment(ownerId, 'delete-fails')).rejects.toThrow(
        'unable to delete fragment data'
      );
    });
  });
});
