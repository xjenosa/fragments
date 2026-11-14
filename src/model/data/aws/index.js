// src/model/data/aws/index.js

const s3Client = require('./s3Client');
const { PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const logger = require('../../../logger');

// XXX: temporary use of memory-db until we add DynamoDB. Fragment data lives in S3 from
// here on, but metadata is still in memory and still lost on restart.
const MemoryDB = require('../memory/memory-db');

const metadata = new MemoryDB();

// An object's key is the owner and the fragment id as a path. S3 has no directories, but
// keys sharing a prefix can be listed as though it did, which is what makes this shape
// worth having rather than joining the two with any other separator.
const key = (ownerId, id) => `${ownerId}/${id}`;

// Write a fragment's metadata to memory db. Returns a Promise<void>
function writeFragment(fragment) {
  // Serialize, the same as the memory strategy does, because DynamoDB will store a
  // document rather than a live object and the round trip should fail here first if it
  // is going to fail at all.
  const serialized = JSON.stringify(fragment);
  return metadata.put(fragment.ownerId, fragment.id, serialized);
}

// Read a fragment's metadata from memory db. Returns a Promise<Object>
async function readFragment(ownerId, id) {
  const serialized = await metadata.get(ownerId, id);
  return typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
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
    // The bucket and key, but never the data. The error is what we need to debug with.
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

// Get a list of fragment ids/objects for the given user from memory db. Returns a Promise
async function listFragments(ownerId, expand = false) {
  const fragments = await metadata.query(ownerId);

  if (expand || !fragments) {
    return fragments;
  }

  return fragments.map((fragment) => JSON.parse(fragment).id);
}

// Delete a fragment's metadata from memory db and its data from S3. Returns a Promise
async function deleteFragment(ownerId, id) {
  const params = {
    Bucket: process.env.AWS_S3_BUCKET_NAME,
    Key: key(ownerId, id),
  };

  // The metadata delete throws when the fragment is unknown, and running it first means a
  // request for something that does not exist never reaches S3. Promise.all would have run
  // both regardless, and a DeleteObjectCommand for a missing key succeeds silently, so the
  // ordering here is what keeps "unknown fragment" an error rather than a quiet no-op.
  await metadata.del(ownerId, id);

  try {
    await s3Client.send(new DeleteObjectCommand(params));
  } catch (err) {
    const { Bucket, Key } = params;
    logger.error({ err, Bucket, Key }, 'Error deleting fragment data from S3');
    throw new Error('unable to delete fragment data', { cause: err });
  }
}

module.exports.listFragments = listFragments;
module.exports.writeFragment = writeFragment;
module.exports.readFragment = readFragment;
module.exports.writeFragmentData = writeFragmentData;
module.exports.readFragmentData = readFragmentData;
module.exports.deleteFragment = deleteFragment;
