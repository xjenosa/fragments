// tests/unit/app.test.js

const request = require('supertest');
const passport = require('passport');

const app = require('../../src/app');

const user = ['test-user1@fragments-testing.com', 'test-password1'];

describe('404 handler', () => {
  test('requests for unknown routes return HTTP 404', async () => {
    const res = await request(app).get('/this-route-does-not-exist');
    expect(res.statusCode).toBe(404);
  });

  test('404 responses use the error response format', async () => {
    const res = await request(app).get('/this-route-does-not-exist');
    expect(res.body).toEqual({
      status: 'error',
      error: {
        code: 404,
        message: 'not found',
      },
    });
  });
});

describe('error handling middleware', () => {
  test('a failure inside the auth strategy becomes a 500', async () => {
    // Nothing in normal operation makes passport call back with an error, so the only way
    // to reach this path is to make it happen.
    const spy = jest
      .spyOn(passport, 'authenticate')
      .mockImplementation((name, options, callback) => (req, res, next) => {
        void next;
        callback(new Error('the strategy exploded'));
      });

    try {
      const res = await request(app)
        .get('/v1/fragments')
        .auth(...user);

      expect(res.statusCode).toBe(500);
      expect(res.body).toEqual({
        status: 'error',
        error: { code: 500, message: 'Unable to authenticate user' },
      });
    } finally {
      spy.mockRestore();
    }
  });

  test('a body over the size limit is rejected with the error it carries', async () => {
    // express.raw() rejects this before the route runs and hands the error straight to
    // the error handler, which should use the status on the error rather than a blanket 500.
    const tooBig = Buffer.alloc(6 * 1024 * 1024, 'a');

    const res = await request(app)
      .post('/v1/fragments')
      .auth(...user)
      .set('Content-Type', 'text/plain')
      .send(tooBig);

    expect(res.statusCode).toBe(413);
    expect(res.body.status).toBe('error');
  });
});
