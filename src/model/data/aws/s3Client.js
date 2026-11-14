// src/model/data/aws/s3Client.js

/**
 * S3 specific config and objects. See:
 * https://www.npmjs.com/package/@aws-sdk/client-s3
 */
const { S3Client } = require('@aws-sdk/client-s3');
const logger = require('../../../logger');

/**
 * Credentials from the environment, when they are there.
 *
 * Deployed on ECS the task assumes an IAM role and the SDK finds credentials on its own, so
 * returning undefined is the normal case and is what lets the SDK fall through to its own
 * provider chain. These are only set when running locally against real S3, or against the
 * MiniStack mock, which wants credentials present but never checks them.
 * @returns Object | undefined
 */
const getCredentials = () => {
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    const credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      // Present only for the temporary credentials the course's lab accounts issue.
      // Undefined is correct for long-lived keys, and the SDK ignores it.
      sessionToken: process.env.AWS_SESSION_TOKEN,
    };
    logger.debug('Using extra S3 Credentials AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY');
    return credentials;
  }
};

/**
 * An alternate endpoint, when one is set. This is the single switch between real S3 and the
 * MiniStack container, and it is why no other file in the project has to know which is in use.
 * @returns string | undefined
 */
const getS3Endpoint = () => {
  if (process.env.AWS_S3_ENDPOINT_URL) {
    logger.debug({ endpoint: process.env.AWS_S3_ENDPOINT_URL }, 'Using alternate S3 endpoint');
    return process.env.AWS_S3_ENDPOINT_URL;
  }
};

/**
 * One client for every call in this module.
 *
 * Undefined is passed deliberately for the optional settings rather than omitting the keys:
 * the SDK treats an undefined value as absent, so one construction covers all three
 * environments. forcePathStyle is required because MiniStack serves buckets as a path on
 * localhost, where the virtual-host style that real S3 prefers has no DNS name to resolve.
 */
module.exports = new S3Client({
  region: process.env.AWS_REGION,
  credentials: getCredentials(),
  endpoint: getS3Endpoint(),
  forcePathStyle: true,
});
