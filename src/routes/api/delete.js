// src/routes/api/delete.js

const { Fragment } = require('../../model/fragment');
const { createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Delete one of the current user's fragments
 */
module.exports = async (req, res) => {
  const { id } = req.params;

  try {
    // byId() first rather than deleting straight away. It is scoped to the caller, so this
    // is what makes deleting somebody else's fragment impossible rather than merely unlikely.
    await Fragment.byId(req.user, id);
  } catch (err) {
    // The same 404 as the GET routes, for the same reason: "not yours" and "does not exist"
    // are deliberately indistinguishable, so a 404 cannot be used to probe for ids.
    logger.warn({ err, id }, 'no such fragment for this user');
    return res.status(404).json(createErrorResponse(404, 'fragment not found'));
  }

  try {
    await Fragment.delete(req.user, id);
    logger.debug({ id }, 'deleted fragment');
    // 204 and no body, per section 4.8 of the spec. There is nothing left to describe,
    // and res.status(204).end() rather than .send() so express sends no Content-Length.
    res.status(204).end();
  } catch (err) {
    logger.error({ err, id }, 'unable to delete fragment');
    res.status(500).json(createErrorResponse(500, 'unable to delete fragment'));
  }
};
