// tests/unit/app.test.js

const request = require('supertest');

const app = require('../../src/app');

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
