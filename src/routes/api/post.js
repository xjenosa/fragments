// src/routes/api/post.js

const { Fragment } = require('../../model/fragment');
const { createSuccessResponse, createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Build the absolute URL for a newly created fragment. API_URL is set in deployed
 * environments, where the host the server sees is not always the host the client used.
 * Falling back to the request's own host keeps this working on localhost with no config.
 */
const fragmentUrl = (req, id) => {
  const base = process.env.API_URL || `http://${req.headers.host}`;
  return new URL(`/v1/fragments/${id}`, base).toString();
};

/**
 * Create a new fragment for the current user
 */
module.exports = async (req, res) => {
  // The raw body parser only produces a Buffer for types we said we support. Everything
  // else arrives as an empty object, which is how an unsupported Content-Type gets here.
  if (!Buffer.isBuffer(req.body)) {
    logger.warn({ type: req.get('Content-Type') }, 'unsupported Content-Type for new fragment');
    return res
      .status(415)
      .json(createErrorResponse(415, 'unsupported Content-Type for a fragment'));
  }

  try {
    const fragment = new Fragment({ ownerId: req.user, type: req.get('Content-Type') });
    await fragment.setData(req.body);

    logger.info({ id: fragment.id, size: fragment.size, type: fragment.type }, 'created fragment');

    res.setHeader('Location', fragmentUrl(req, fragment.id));
    res.status(201).json(createSuccessResponse({ fragment }));
  } catch (err) {
    logger.error({ err }, 'could not create fragment');
    res.status(500).json(createErrorResponse(500, 'unable to create fragment'));
  }
};
