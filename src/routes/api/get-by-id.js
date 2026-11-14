// src/routes/api/get-by-id.js

const { Fragment } = require('../../model/fragment');
const { createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Get an existing fragment's data for the current user
 */
module.exports = async (req, res) => {
  const { id } = req.params;

  try {
    const fragment = await Fragment.byId(req.user, id);
    const data = await fragment.getData();

    logger.debug({ id, type: fragment.type, size: fragment.size }, 'returning fragment data');

    // Conversions are not implemented yet, so the fragment always comes back as stored.
    // The Vary header is still correct, because that will change once Accept is honoured.
    res.setHeader('Content-Type', fragment.type);
    res.setHeader('Vary', 'Accept');
    res.status(200).send(data);
  } catch (err) {
    // byId() throws for a fragment that does not exist, and for one owned by someone
    // else, since the lookup is scoped to the caller. Both are a 404 to the client:
    // telling them the difference would leak which ids exist.
    logger.warn({ err, id }, 'no such fragment for this user');
    res.status(404).json(createErrorResponse(404, 'fragment not found'));
  }
};
