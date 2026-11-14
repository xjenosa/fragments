// src/routes/api/get.js

const { Fragment } = require('../../model/fragment');
const { createSuccessResponse, createErrorResponse } = require('../../response');
const logger = require('../../logger');

/**
 * Get a list of fragments for the current user
 */
module.exports = async (req, res) => {
  // `expand=1` is the only truthy form the spec defines, so anything else lists ids.
  const expand = req.query.expand === '1';

  try {
    const fragments = await Fragment.byUser(req.user, expand);
    res.status(200).json(createSuccessResponse({ fragments }));
  } catch (err) {
    logger.error({ err }, 'could not list fragments for user');
    res.status(500).json(createErrorResponse(500, 'unable to list fragments'));
  }
};
