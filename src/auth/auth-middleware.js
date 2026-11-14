// src/auth/auth-middleware.js

const passport = require('passport');

const { createErrorResponse } = require('../response');
const hash = require('../hash');
const logger = require('../logger');

/**
 * @param {'bearer' | 'http'} strategyName - the passport strategy to use
 * @returns {Function} - the middleware function to use for authentication
 */
module.exports = (strategyName) => {
  return function (req, res, next) {
    /**
     * Define a custom callback to run after the user has been authenticated
     * where we can modify the way that errors are handled, and hash emails.
     * @param {Error} err - an error object
     * @param {string} email - an authenticated user's email address
     */
    function callback(err, email) {
      // Something failed, let the error handling middleware deal with it
      if (err) {
        logger.warn({ err }, 'error authenticating user');
        // The handler in app.js reads err.status and err.message, so it needs something
        // Error shaped. createErrorResponse() builds a response body, and its
        // `status: 'error'` string would land in res.status() and throw.
        return next(Object.assign(new Error('Unable to authenticate user'), { status: 500 }));
      }

      // Not authorized, return a 401
      if (!email) {
        return res.status(401).json(createErrorResponse(401, 'Unauthorized'));
      }

      // Authorized. Hash the user's email, attach to the request, and continue. Every
      // route below this sees only the hash, so the email never reaches the data model.
      req.user = hash(email);
      // Log the hash alone. Logging the email beside it would undo the hashing and pair
      // the two, which is exactly what the hash exists to prevent.
      logger.debug({ hash: req.user }, 'authenticated user');

      // Call the next function in the middleware chain (e.g. your route handler)
      next();
    }

    // Call the given passport strategy's authenticate() method, passing the
    // req, res, next objects. Invoke our custom callback when done.
    passport.authenticate(strategyName, { session: false }, callback)(req, res, next);
  };
};
