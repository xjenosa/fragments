// src/model/data/index.js

const logger = require('../../logger');

// Pick the data strategy from the environment. AWS_REGION being set is the cue that the
// AWS backed services are available, which is true both on ECS and when running against
// the MiniStack and DynamoDB local containers. Without it, everything stays in memory.
//
// The warning matters because the in-memory strategy loses every fragment on restart, and
// a server that silently chose it when AWS was intended looks like data loss rather than
// like a missing variable.
const { AWS_REGION } = process.env;
if (!AWS_REGION) {
  logger.warn('No AWS_REGION environment variable set. Using MemoryDB vs. AWS storage');
}
module.exports = AWS_REGION ? require('./aws') : require('./memory');
