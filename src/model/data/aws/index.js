// src/model/data/aws/index.js

const s3Client = require('./s3Client');
const ddbDocClient = require('./ddbDocClient');
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { PutCommand, GetCommand, QueryCommand, DeleteCommand } = require('@aws-sdk/lib-dynamodb');
const logger = require('../../../logger');

// A fragment is split across two services: its data lives in S3 and its metadata in
// DynamoDB. The two are tied together by the same (ownerId, id) pair, which is the S3 key
// here and the composite primary key there.
const key = (ownerId, id) => `${ownerId}/${id}`;

// Writes a fragment's metadata to DynamoDB. Returns a Promise<void>
async function writeFragment(fragment) {
  const params = {
    TableName: process.env.AWS_DYNAMODB_TABLE_NAME,
    Item: fragment,
  };

  try {
    // Put rather than Update, so a save always writes the whole item. The model treats a
    // fragment's metadata as a single value, and a partial update could leave size and
    // updated disagreeing with the stored data.
    await ddbDocClient.send(new PutCommand(params));
  } catch (err) {
    logger.error({ err, TableName: params.TableName }, 'error writing fragment to DynamoDB');
    throw new Error('unable to write fragment metadata', { cause: err });
  }
}

// Reads a fragment's metadata from DynamoDB. Returns a Promise<Object|undefined>
async function readFragment(ownerId, id) {
  const params = {
    TableName: process.env.AWS_DYNAMODB_TABLE_NAME,
    // Both halves of the composite key. DynamoDB cannot answer a Get with only the
    // partition key, which is what listFragments() uses a Query for instead.
    Key: { ownerId, id },
  };

  try {
    const data = await ddbDocClient.send(new GetCommand(params));
    // Undefined rather than an error for a key that is not there. Fragment.byId() turns
    // that into the 404 the routes answer with.
    return data?.Item;
  } catch (err) {
    logger.error({ err, TableName: params.TableName }, 'error reading fragment from DynamoDB');
    throw new Error('unable to read fragment metadata', { cause: err });
  }
}

// Get a list of fragment ids, or full metadata objects, for the given user.
// Returns a Promise<Array<Object>|Array<string>>
async function listFragments(ownerId, expand = false) {
  const params = {
    TableName: process.env.AWS_DYNAMODB_TABLE_NAME,
    KeyConditionExpression: 'ownerId = :ownerId',
    ExpressionAttributeValues: {
      ':ownerId': ownerId,
    },
  };

  // Ask DynamoDB for only the attribute we need. Without this every attribute comes back,
  // which is read capacity spent on data the caller is about to discard.
  if (!expand) {
    params.ProjectionExpression = 'id';
  }

  try {
    const data = await ddbDocClient.send(new QueryCommand(params));
    const items = data?.Items ?? [];
    return expand ? items : items.map((item) => item.id);
  } catch (err) {
    logger.error({ err, TableName: params.TableName }, 'error listing fragments from DynamoDB');
    throw new Error('unable to list fragment metadata', { cause: err });
  }
}

// Writes a fragment's data to an S3 Object in a Bucket. Returns a Promise<void>
async function writeFragmentData(ownerId, id, data) {
  const params = {
    Bucket: process.env.AWS_S3_BUCKET_NAME,
    Key: key(ownerId, id),
    Body: data,
  };

  try {
    await s3Client.send(new PutObjectCommand(params));
  } catch (err) {
    // The bucket and key, but never the data.
    const { Bucket, Key } = params;
    logger.error({ err, Bucket, Key }, 'Error uploading fragment data to S3');
    throw new Error('unable to upload fragment data', { cause: err });
  }
}

// Collect a stream into a single Buffer.
//
// S3 hands back a stream so that a large object need not be held in memory all at once.
// The rest of this service is written against Buffers, so the two are bridged here rather
// than in every caller. A route could pipe the stream straight to the response instead,
// which would be the better shape for large objects and is worth revisiting.
const streamToBuffer = (stream) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  });

// Reads a fragment's data from S3. Returns a Promise<Buffer>
async function readFragmentData(ownerId, id) {
  const params = {
    Bucket: process.env.AWS_S3_BUCKET_NAME,
    Key: key(ownerId, id),
  };

  try {
    const data = await s3Client.send(new GetObjectCommand(params));
    return streamToBuffer(data.Body);
  } catch (err) {
    const { Bucket, Key } = params;
    logger.error({ err, Bucket, Key }, 'Error streaming fragment data from S3');
    throw new Error('unable to read fragment data', { cause: err });
  }
}

// Delete a fragment's metadata from DynamoDB and its data from S3. Returns a Promise<void>
async function deleteFragment(ownerId, id) {
  const metadataParams = {
    TableName: process.env.AWS_DYNAMODB_TABLE_NAME,
    Key: { ownerId, id },
  };
  const dataParams = {
    Bucket: process.env.AWS_S3_BUCKET_NAME,
    Key: key(ownerId, id),
  };

  // Both services are asked, and neither one reports a missing key as an error, so a
  // delete of something that does not exist succeeds quietly here. The route checks the
  // fragment exists with Fragment.byId() before calling this, which is where a 404 for an
  // unknown id comes from.
  //
  // In parallel rather than in sequence: there is no ordering between the two, and a
  // failure of either has to surface, which Promise.all gives.
  await Promise.all([
    ddbDocClient.send(new DeleteCommand(metadataParams)).catch((err) => {
      logger.error(
        { err, TableName: metadataParams.TableName },
        'error deleting fragment metadata'
      );
      throw new Error('unable to delete fragment metadata', { cause: err });
    }),
    s3Client.send(new DeleteObjectCommand(dataParams)).catch((err) => {
      const { Bucket, Key } = dataParams;
      logger.error({ err, Bucket, Key }, 'Error deleting fragment data from S3');
      throw new Error('unable to delete fragment data', { cause: err });
    }),
  ]);
}

module.exports.listFragments = listFragments;
module.exports.writeFragment = writeFragment;
module.exports.readFragment = readFragment;
module.exports.writeFragmentData = writeFragmentData;
module.exports.readFragmentData = readFragmentData;
module.exports.deleteFragment = deleteFragment;
