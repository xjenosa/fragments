// src/model/data/index.js

// Pick the data strategy. Only the in-memory one exists today, and the AWS backed
// strategies land later in the course, so every caller goes through this module rather
// than reaching into a concrete backend.
module.exports = require('./memory');
