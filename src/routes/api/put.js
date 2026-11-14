// src/routes/api/put.js

const contentType = require('content-type');

const { Fragment } = require('../../model/fragment');
const { createSuccessResponse, createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Replace the data of one of the current user's existing fragments.
 */
module.exports = async (req, res) => {
  const { id } = req.params;

  // The raw body parser only produces a Buffer for types the service supports, so an
  // unsupported Content-Type arrives here as an empty object rather than data.
  if (!Buffer.isBuffer(req.body)) {
    logger.warn({ id, type: req.get('Content-Type') }, 'unsupported content type on update');
    return res.status(415).json(createErrorResponse(415, 'unsupported content type'));
  }

  let fragment;
  try {
    fragment = await Fragment.byId(req.user, id);
  } catch (err) {
    // Scoped to the caller, so "not yours" and "does not exist" are the same answer.
    logger.warn({ err, id }, 'no such fragment for this user');
    return res.status(404).json(createErrorResponse(404, 'fragment not found'));
  }

  // A fragment's type cannot change after it is created, per section 4.6. Compared on the
  // media type alone, so re-sending the same type with a different charset is allowed:
  // the charset describes the bytes being sent, not what kind of thing the fragment is.
  const { type } = contentType.parse(req.get('Content-Type'));
  if (type !== fragment.mimeType) {
    logger.warn({ id, sent: type, stored: fragment.mimeType }, 'type mismatch on update');
    return res
      .status(400)
      .json(
        createErrorResponse(400, `fragment type is ${fragment.mimeType} and cannot be changed`)
      );
  }

  try {
    // setData() recomputes size and refreshes `updated` before writing, so the metadata
    // cannot drift out of step with the data it describes.
    await fragment.setData(req.body);

    logger.debug({ id, size: fragment.size }, 'updated fragment data');
    res.status(200).json(createSuccessResponse({ fragment }));
  } catch (err) {
    logger.error({ err, id }, 'unable to update fragment');
    res.status(500).json(createErrorResponse(500, 'unable to update fragment'));
  }
};
