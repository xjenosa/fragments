// src/model/fragment.js

// Use crypto.randomUUID() to create unique IDs, see:
// https://nodejs.org/api/crypto.html#cryptorandomuuidoptions
const { randomUUID } = require('crypto');
// Use https://www.npmjs.com/package/content-type to create/parse Content-Type headers
const contentType = require('content-type');

const logger = require('../logger');

// Functions for working with fragment metadata/data using our DB
const {
  readFragment,
  writeFragment,
  readFragmentData,
  writeFragmentData,
  listFragments,
  deleteFragment,
} = require('./data');

// What we can store, and what each stored type can be served as. This is section 4.5.2 of
// the spec, in full.
//
// The original type is first in every list, and that ordering is load-bearing: Express
// breaks content negotiation ties in the order of the array it is given, so a client that
// accepts several formats equally gets the stored bytes rather than a conversion. The
// spec's table lists the image types in a fixed order instead, but the set is the same and
// returning the original on a tie is the safer default, since it is the only
// representation that is certainly lossless.

// Every image type converts to every other, so the list is built rather than repeated.
const imageTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'];
const imageConversions = Object.fromEntries(
  imageTypes.map((type) => [type, [type, ...imageTypes.filter((other) => other !== type)]])
);

const conversions = {
  'text/plain': ['text/plain'],
  'text/markdown': ['text/markdown', 'text/html', 'text/plain'],
  'text/html': ['text/html', 'text/plain'],
  'text/csv': ['text/csv', 'text/plain', 'application/json'],
  'application/json': ['application/json', 'application/yaml', 'text/plain'],
  'application/yaml': ['application/yaml', 'text/plain'],
  ...imageConversions,
};

const validTypes = Object.keys(conversions);

class Fragment {
  constructor({ id, ownerId, created, updated, type, size = 0 }) {
    if (!ownerId) {
      throw new Error('ownerId is required');
    }
    if (!type) {
      throw new Error('type is required');
    }
    if (!Fragment.isSupportedType(type)) {
      throw new Error(`unsupported type: ${type}`);
    }
    if (typeof size !== 'number') {
      throw new Error('size must be a number');
    }
    if (size < 0) {
      throw new Error('size cannot be negative');
    }

    this.id = id || randomUUID();
    this.ownerId = ownerId;
    this.created = created || new Date().toISOString();
    this.updated = updated || new Date().toISOString();
    // The full Content-Type is kept, charset included, because a client that sent one
    // expects to get it back on the way out.
    this.type = type;
    this.size = size;
  }

  /**
   * Get all fragments (id or full) for the given user
   * @param {string} ownerId user's hashed email
   * @param {boolean} expand whether to expand ids to full fragments
   * @returns Promise<Array<Fragment>>
   */
  static async byUser(ownerId, expand = false) {
    const fragments = await listFragments(ownerId, expand);
    logger.debug({ ownerId, expand, count: fragments.length }, 'listed fragments for user');

    if (!expand) {
      return fragments;
    }

    // Every strategy returns plain objects here, whatever it stored, so they only have to
    // be rebuilt into instances or the caller loses every method on the class.
    return fragments.map((fragment) => new Fragment(fragment));
  }

  /**
   * Gets a fragment for the user by the given id.
   * @param {string} ownerId user's hashed email
   * @param {string} id fragment's id
   * @returns Promise<Fragment>
   */
  static async byId(ownerId, id) {
    const fragment = await readFragment(ownerId, id);
    if (!fragment) {
      logger.warn({ ownerId, id }, 'no such fragment for this user');
      throw new Error(`no fragment with id ${id} for this user`);
    }

    // The backend serializes to JSON, so what comes back is a plain object. Rebuild the
    // instance, or the caller loses every method on the class.
    return new Fragment(fragment);
  }

  /**
   * Delete the user's fragment data and metadata for the given id
   * @param {string} ownerId user's hashed email
   * @param {string} id fragment's id
   * @returns Promise<void>
   */
  static delete(ownerId, id) {
    logger.info({ ownerId, id }, 'deleting fragment');
    return deleteFragment(ownerId, id);
  }

  /**
   * Saves the current fragment (metadata) to the database
   * @returns Promise<void>
   */
  save() {
    this.updated = new Date().toISOString();
    logger.debug({ id: this.id, ownerId: this.ownerId }, 'saving fragment metadata');
    return writeFragment(this);
  }

  /**
   * Gets the fragment's data from the database
   * @returns Promise<Buffer>
   */
  getData() {
    return readFragmentData(this.ownerId, this.id);
  }

  /**
   * Set's the fragment's data in the database
   * @param {Buffer} data
   * @returns Promise<void>
   */
  async setData(data) {
    if (!Buffer.isBuffer(data)) {
      throw new Error('data must be a Buffer');
    }

    this.size = Buffer.byteLength(data);
    // save() refreshes `updated` and writes the metadata, which keeps size and timestamp in
    // step with the blob. Writing the data without this leaves the two records disagreeing.
    await this.save();

    logger.debug({ id: this.id, ownerId: this.ownerId, size: this.size }, 'writing fragment data');
    return writeFragmentData(this.ownerId, this.id, data);
  }

  /**
   * Returns the mime type (e.g., without encoding) for the fragment's type:
   * "text/html; charset=utf-8" -> "text/html"
   * @returns {string} fragment's mime type (without encoding)
   */
  get mimeType() {
    const { type } = contentType.parse(this.type);
    return type;
  }

  /**
   * Returns true if this fragment is a text/* mime type
   * @returns {boolean} true if fragment's type is text/*
   */
  get isText() {
    return this.mimeType.startsWith('text/');
  }

  /**
   * Returns the formats into which this fragment type can be converted
   * @returns {Array<string>} list of supported mime types
   */
  get formats() {
    // A copy, not the table's own array. Handing out the shared array lets any caller
    // reorder or truncate the conversion table for the whole process, and the ordering is
    // load-bearing for content negotiation.
    return [...conversions[this.mimeType]];
  }

  /**
   * Returns true if we know how to work with this content type
   * @param {string} value a Content-Type value (e.g., 'text/plain' or 'text/plain: charset=utf-8')
   * @returns {boolean} true if we support this Content-Type (i.e., type/subtype)
   */
  static isSupportedType(value) {
    try {
      const { type } = contentType.parse(value);
      return validTypes.includes(type);
    } catch {
      // contentType.parse() throws on anything malformed, which is itself an answer.
      return false;
    }
  }
}

module.exports.Fragment = Fragment;
