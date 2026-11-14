// tests/unit/aws.test.js

const { Readable } = require('stream');
const { mockClient } = require('aws-sdk-client-mock');
const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require('@aws-sdk/client-s3');
const {
  DynamoDBDocumentClient,
  PutCommand,
  GetCommand,
  QueryCommand,
  DeleteCommand,
} = require('@aws-sdk/lib-dynamodb');

const aws = require('../../src/model/data/aws');

// Both clients are intercepted at the client rather than stubbed as modules, so these
// tests assert on the commands the strategy actually sends, including their parameters.
const s3Mock = mockClient(S3Client);
const ddbMock = mockClient(DynamoDBDocumentClient);

const ownerId = 'owner-1';
const id = 'fragment-1';
// The S3 key shape the two services are tied together by, asserted rather than assumed.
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
    ddbMock.reset();
    process.env.AWS_S3_BUCKET_NAME = 'test-bucket';
    process.env.AWS_DYNAMODB_TABLE_NAME = 'test-table';
  });

  describe('writeFragment()', () => {
    test('sends a PutCommand with the table and the whole item', async () => {
      ddbMock.on(PutCommand).resolves({});
      await aws.writeFragment(fragment);

      const calls = ddbMock.commandCalls(PutCommand);
      expect(calls).toHaveLength(1);
      expect(calls[0].args[0].input).toEqual({ TableName: 'test-table', Item: fragment });
    });

    test('throws a generic error when DynamoDB fails', async () => {
      ddbMock.on(PutCommand).rejects(new Error('ProvisionedThroughputExceeded'));
      // Wrapped rather than surfaced, so a table name or a credential problem cannot reach
      // a client through the route's error handler.
      await expect(aws.writeFragment(fragment)).rejects.toThrow('unable to write fragment metadata');
    });
  });

  describe('readFragment()', () => {
    test('sends a GetCommand with both halves of the composite key', async () => {
      ddbMock.on(GetCommand).resolves({ Item: fragment });
      expect(await aws.readFragment(ownerId, id)).toEqual(fragment);

      expect(ddbMock.commandCalls(GetCommand)[0].args[0].input).toEqual({
        TableName: 'test-table',
        Key: { ownerId, id },
      });
    });

    test('returns undefined for a key that is not there', async () => {
      // Not an error. Fragment.byId() turns this into the 404 the routes answer with.
      ddbMock.on(GetCommand).resolves({});
      expect(await aws.readFragment(ownerId, 'no-such-id')).toBe(undefined);
    });

    test('throws a generic error when DynamoDB fails', async () => {
      ddbMock.on(GetCommand).rejects(new Error('ResourceNotFound'));
      await expect(aws.readFragment(ownerId, id)).rejects.toThrow(
        'unable to read fragment metadata'
      );
    });
  });

  describe('listFragments()', () => {
    test('queries on the partition key and projects only the id by default', async () => {
      ddbMock.on(QueryCommand).resolves({ Items: [{ id: 'a' }, { id: 'b' }] });
      expect(await aws.listFragments(ownerId)).toEqual(['a', 'b']);

      const input = ddbMock.commandCalls(QueryCommand)[0].args[0].input;
      expect(input.KeyConditionExpression).toBe('ownerId = :ownerId');
      expect(input.ExpressionAttributeValues).toEqual({ ':ownerId': ownerId });
      // Read capacity not spent on attributes the caller is about to discard.
      expect(input.ProjectionExpression).toBe('id');
    });

    test('returns whole items and no projection when expanded', async () => {
      ddbMock.on(QueryCommand).resolves({ Items: [fragment] });
      expect(await aws.listFragments(ownerId, true)).toEqual([fragment]);
      expect(ddbMock.commandCalls(QueryCommand)[0].args[0].input.ProjectionExpression).toBe(
        undefined
      );
    });

    test('returns an empty array when the owner has no fragments', async () => {
      ddbMock.on(QueryCommand).resolves({});
      expect(await aws.listFragments('no-such-owner')).toEqual([]);
    });

    test('throws a generic error when DynamoDB fails', async () => {
      ddbMock.on(QueryCommand).rejects(new Error('ValidationException'));
      await expect(aws.listFragments(ownerId)).rejects.toThrow('unable to list fragment metadata');
    });
  });

  describe('writeFragmentData()', () => {
    test('sends a PutObjectCommand with the bucket, key and body', async () => {
      s3Mock.on(PutObjectCommand).resolves({});
      await aws.writeFragmentData(ownerId, id, Buffer.from('Hello S3!'));

      expect(s3Mock.commandCalls(PutObjectCommand)[0].args[0].input).toEqual({
        Bucket: 'test-bucket',
        Key,
        Body: Buffer.from('Hello S3!'),
      });
    });

    test('throws a generic error when S3 fails', async () => {
      s3Mock.on(PutObjectCommand).rejects(new Error('access denied'));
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
    test('deletes the metadata from DynamoDB and the data from S3', async () => {
      ddbMock.on(DeleteCommand).resolves({});
      s3Mock.on(DeleteObjectCommand).resolves({});

      await aws.deleteFragment(ownerId, id);

      // A fragment lives in two services, so both have to be asked or it is only half gone.
      expect(ddbMock.commandCalls(DeleteCommand)[0].args[0].input).toEqual({
        TableName: 'test-table',
        Key: { ownerId, id },
      });
      expect(s3Mock.commandCalls(DeleteObjectCommand)[0].args[0].input).toEqual({
        Bucket: 'test-bucket',
        Key,
      });
    });

    test('throws when the metadata delete fails', async () => {
      ddbMock.on(DeleteCommand).rejects(new Error('access denied'));
      s3Mock.on(DeleteObjectCommand).resolves({});
      await expect(aws.deleteFragment(ownerId, id)).rejects.toThrow(
        'unable to delete fragment metadata'
      );
    });

    test('throws when the data delete fails', async () => {
      ddbMock.on(DeleteCommand).resolves({});
      s3Mock.on(DeleteObjectCommand).rejects(new Error('access denied'));
      await expect(aws.deleteFragment(ownerId, id)).rejects.toThrow(
        'unable to delete fragment data'
      );
    });
  });
});
