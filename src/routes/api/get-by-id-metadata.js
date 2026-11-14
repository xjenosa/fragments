// src/routes/api/get-by-id-metadata.js

const { Fragment } = require('../../model/fragment');
const { createSuccessResponse, createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Get an existing fragment's metadata for the current user
 */
module.exports = async (req, res) => {
  const { id } = req.params;

  try {
    const fragment = await Fragment.byId(req.user, id);

    logger.debug({ id, type: fragment.type, size: fragment.size }, 'returning fragment metadata');

    // The Fragment instance is the metadata. Its data lives separately and is only ever
    // reached through getData(), so there is nothing here to strip before responding.
    res.status(200).json(createSuccessResponse({ fragment }));
  } catch (err) {
    // The same 404 as GET /fragments/:id, for the same reason: byId() is scoped to the
    // caller, so "not yours" and "does not exist" are deliberately indistinguishable.
    logger.warn({ err, id }, 'no such fragment for this user');
    res.status(404).json(createErrorResponse(404, 'fragment not found'));
  }
};
