// src/routes/api/index.js

/**
 * The main entry-point for the v1 version of the fragments API.
 */
const express = require('express');

const { Fragment } = require('../../model/fragment');

// Create a router on which to mount our API endpoints
const router = express.Router();

// Support sending various Content-Types on the body up to 5M in size. When the type is one
// we support, `req.body` is a Buffer. When it is not, express leaves `req.body` as an empty
// object, and the route uses Buffer.isBuffer() to tell the two apart and answer 415.
const rawBody = () =>
  express.raw({
    inflate: true,
    limit: '5mb',
    // isSupportedType() answers false for a missing or malformed header rather than
    // throwing, so a request with no Content-Type reaches the route as a 415, not a 500.
    type: (req) => Fragment.isSupportedType(req.get('Content-Type') || ''),
  });

router.get('/fragments', require('./get'));
router.get('/fragments/:id', require('./get-by-id'));
router.get('/fragments/:id/metadata', require('./get-by-id-metadata'));
router.post('/fragments', rawBody(), require('./post'));
router.put('/fragments/:id', rawBody(), require('./put'));
router.delete('/fragments/:id', require('./delete'));

module.exports = router;
