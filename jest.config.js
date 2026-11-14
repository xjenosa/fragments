// jest.config.js

// Get the full path to our env.jest file
const path = require('path');
const envFile = path.join(__dirname, 'env.jest');

// Read the environment variables we use for Jest from our env.jest file
require('dotenv').config({ path: envFile });

// Log a message to remind developers how to see more detail from log messages
console.log(
  `Using FRAGMENTS_LOG_LEVEL=${process.env.FRAGMENTS_LOG_LEVEL}. Use 'debug' in env.jest for more detail`
);

// Set our Jest options, see https://jestjs.io/docs/configuration
module.exports = {
  verbose: true,
  testTimeout: 5000,
  // Report on every source file, not only the ones a test happened to load. Without this,
  // a file with no tests at all is simply absent from the report rather than shown at 0%.
  // The two process entry points are excluded: they bind a port and install signal
  // handlers at require time, so loading them in a unit test starts a real server rather
  // than exercising a unit. Everything they wire together is covered on its own.
  collectCoverageFrom: ['src/**/*.js', '!src/index.js', '!src/server.js'],
  // Fail below these numbers, so coverage cannot quietly regress. Assignment 1 asks for
  // above 85%, and the suite currently sits near 100%.
  coverageThreshold: {
    global: {
      lines: 85,
      statements: 85,
      branches: 85,
    },
  },
};
