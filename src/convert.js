// src/convert.js

const markdownIt = require('markdown-it');
const yaml = require('js-yaml');
const { parse: parseCsv } = require('csv-parse/sync');
const sharp = require('sharp');

const md = markdownIt();

// The sharp method that produces each image type. Keyed on media type so the route never
// has to translate between the two vocabularies.
const imageFormats = {
  'image/png': (image) => image.png(),
  'image/jpeg': (image) => image.jpeg(),
  'image/webp': (image) => image.webp(),
  'image/avif': (image) => image.avif(),
  'image/gif': (image) => image.gif(),
};

const isImage = (type) => type in imageFormats;

/**
 * Convert a fragment's stored data to the requested media type.
 *
 * Only pairs listed in the model's conversion table ever reach here, because the route
 * picks the target from `fragment.formats`. An unlisted pair is therefore a programming
 * error, not a client error, and throws rather than answering with something wrong.
 *
 * Image conversions are asynchronous, so this returns a Promise in every case rather than
 * sometimes a Buffer and sometimes a Promise. A function whose return type depends on its
 * arguments is the kind of thing a caller eventually gets wrong.
 *
 * @param {Buffer} data the fragment's stored data
 * @param {string} from the fragment's stored media type, without parameters
 * @param {string} to the media type to produce, without parameters
 * @returns {Promise<Buffer>} the data in the requested type
 */
module.exports.convert = async (data, from, to) => {
  if (from === to) {
    return data;
  }

  // Re-encoding rather than relabelling. sharp decodes the input and writes the target
  // format, so the bytes genuinely change and the result is a real image of that type.
  if (isImage(from) && isImage(to)) {
    return imageFormats[to](sharp(data)).toBuffer();
  }

  if (from === 'text/markdown' && to === 'text/html') {
    return Buffer.from(md.render(data.toString('utf-8')), 'utf-8');
  }

  if (from === 'text/csv' && to === 'application/json') {
    // `columns: true` uses the first row as keys, so the result is an array of objects
    // rather than an array of arrays. Every value stays a string, because CSV carries no
    // type information and guessing which columns are numbers would be inventing data.
    const records = parseCsv(data.toString('utf-8'), { columns: true, skip_empty_lines: true });
    return Buffer.from(JSON.stringify(records), 'utf-8');
  }

  if (from === 'application/json' && to === 'application/yaml') {
    return Buffer.from(yaml.dump(JSON.parse(data.toString('utf-8'))), 'utf-8');
  }

  // Everything else in the table that gets this far is a text type being served as
  // text/plain. The stored bytes are already text, so this is a relabelling rather than a
  // transformation, and the data is returned untouched.
  if (to === 'text/plain') {
    return data;
  }

  throw new Error(`no conversion from ${from} to ${to}`);
};
