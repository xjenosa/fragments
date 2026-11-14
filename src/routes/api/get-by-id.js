// src/routes/api/get-by-id.js

const { Fragment } = require('../../model/fragment');
const { convert } = require('../../convert');
const { createErrorResponse } = require('../../response');
const logger = require('../../logger');

// What to put in Content-Type for the representation we are about to send.
const contentTypeFor = (fragment, type) => {
  if (type === fragment.mimeType) {
    return fragment.type;
  }
  return type.startsWith('image/') ? type : `${type}; charset=utf-8`;
};

/**
 * Get an existing fragment's data for the current user, converted if the Accept header
 * asks for a type we can produce from it.
 */
module.exports = async (req, res) => {
  const { id } = req.params;

  let fragment;
  try {
    fragment = await Fragment.byId(req.user, id);
  } catch (err) {
    // byId() throws for a fragment that does not exist, and for one owned by someone
    // else, since the lookup is scoped to the caller. Both are a 404 to the client:
    // telling them the difference would leak which ids exist.
    logger.warn({ err, id }, 'no such fragment for this user');
    return res.status(404).json(createErrorResponse(404, 'fragment not found'));
  }

  // req.accepts() implements the q-value and specificity rules the spec describes, and
  // breaks ties in the order of the array it is given. formats puts the stored type
  // first, so a missing Accept header, `*/*`, or a tie all yield the original data rather
  // than a conversion.
  const type = req.accepts(fragment.formats);
  if (!type) {
    // 406 rather than 415. A 415 is about a request body we cannot accept; an Accept
    // header we cannot satisfy is a 406, and the spec calls this out explicitly.
    logger.warn(
      { id, accept: req.get('Accept'), formats: fragment.formats },
      'no acceptable representation for this fragment'
    );
    return res
      .status(406)
      .json(createErrorResponse(406, 'cannot represent this fragment in an acceptable type'));
  }

  try {
    const data = await fragment.getData();
    const body = await convert(data, fragment.mimeType, type);

    logger.debug({ id, from: fragment.mimeType, to: type }, 'returning fragment data');

    // The stored type is returned as stored, keeping any charset the client sent at
    // creation. A conversion is ours to describe: text gets a charset, an image does not,
    // because charset is meaningless on binary data and some clients treat it as a reason
    // to decode the body as text.
    res.setHeader('Content-Type', contentTypeFor(fragment, type));
    // The body depends on the request's Accept header, so caches must key on it too.
    res.setHeader('Vary', 'Accept');
    res.status(200).send(body);
  } catch (err) {
    logger.error({ err, id }, 'could not return fragment data');
    res.status(500).json(createErrorResponse(500, 'unable to return fragment'));
  }
};
