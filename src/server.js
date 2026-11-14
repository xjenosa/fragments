// src/server.js

// We want to gracefully shutdown our server
const stoppable = require('stoppable');

// Get our logger instance
const logger = require('./logger');

// Get our express app instance
const app = require('./app');

// Get the desired port from the process' environment. Default to `8080`
const port = parseInt(process.env.PORT || '8080', 10);

// Start a server listening on this port
const server = stoppable(
  app.listen(port, () => {
    // Log a message that the server has started, and which port it's using.
    logger.info(`Server started on port ${port}`);
  })
);

// `stoppable` gives us server.stop(), which stops accepting new connections and waits
// for in-flight ones to finish. Nothing calls it unless we wire it to the signals that
// actually terminate the process, so without this the listener can outlive its parent.
['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, () => {
    logger.info({ signal }, 'shutting down');
    server.stop(() => process.exit(0));
  });
});

// Export our server instance so other parts of our code can access it if necessary.
module.exports = server;
