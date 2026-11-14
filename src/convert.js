// src/convert.js

const markdownIt = require('markdown-it');

const md = markdownIt();

/**
 * Convert a fragment's stored data to the requested media type.
 *
 * Only pairs listed in the model's conversion table ever reach here, because the route
 * picks the target from `fragment.formats`. An unlisted pair is therefore a programming
 * error, not a client error, and throws rather than answering with something wrong.
 *
 * @param {Buffer} data the fragment's stored data
 * @param {string} from the fragment's stored media type, without parameters
 * @param {string} to the media type to produce, without parameters
 * @returns {Buffer} the data in the requested type
 */
module.exports.convert = (data, from, to) => {
  if (from === to) {
    return data;
  }

  if (from === 'text/markdown' && to === 'text/html') {
    return Buffer.from(md.render(data.toString('utf-8')), 'utf-8');
  }

  // Everything else in the table that gets this far is a text type being served as
  // text/plain. The stored bytes are already text, so this is a relabelling rather than a
  // transformation, and the data is returned untouched.
  if (to === 'text/plain') {
    return data;
  }

  throw new Error(`no conversion from ${from} to ${to}`);
};
