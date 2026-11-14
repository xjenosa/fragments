// src/model/data/aws/ddbDocClient.js

const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient } = require('@aws-sdk/lib-dynamodb');

const logger = require('../../../logger');

/**
 * Credentials from the environment, when they are there. Same rules as s3Client.js:
 * undefined is the normal deployed case, because an ECS task assumes an IAM role and the
 * SDK resolves credentials through its own provider chain.
 * @returns Object | undefined
 */
const getCredentials = () => {
  if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
    const credentials = {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
      sessionToken: process.env.AWS_SESSION_TOKEN,
    };
    logger.debug('Using extra DynamoDB Credentials');
    return credentials;
  }
};

/**
 * An alternate endpoint, when one is set. This is the switch between real DynamoDB and the
 * DynamoDB local container.
 * @returns string | undefined
 */
const getDynamoDBEndpoint = () => {
  if (process.env.AWS_DYNAMODB_ENDPOINT_URL) {
    logger.debug(
      { endpoint: process.env.AWS_DYNAMODB_ENDPOINT_URL },
      'Using alternate DynamoDB endpoint'
    );
    return process.env.AWS_DYNAMODB_ENDPOINT_URL;
  }
};

const ddbClient = new DynamoDBClient({
  region: process.env.AWS_REGION,
  endpoint: getDynamoDBEndpoint(),
  credentials: getCredentials(),
});

/**
 * The document client wraps the raw client so that plain JavaScript values can be sent and
 * received, instead of DynamoDB's typed attribute form where a number is `{ N: '42' }`.
 * Everything in this module therefore works with ordinary objects.
 */
module.exports = DynamoDBDocumentClient.from(ddbClient, {
  marshallOptions: {
    convertEmptyValues: false,
    removeUndefinedValues: false,
    // Fragment instances are class instances, not plain objects, and without this the
    // marshaller refuses them. Required for DynamoDB local as well as the real service.
    convertClassInstanceToMap: true,
  },
  unmarshallOptions: {
    // Native numbers rather than strings, so `size` arrives as a number and the routes do
    // not have to coerce it back.
    wrapNumbers: false,
  },
});
