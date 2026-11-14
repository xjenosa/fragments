// tests/unit/post.test.js

const request = require('supertest');

const app = require('../../src/app');
const hash = require('../../src/hash');
const { Fragment } = require('../../src/model/fragment');

const user = 'test-user1@fragments-testing.com';
const password = 'test-password1';

describe('POST /v1/fragments', () => {
  test('unauthenticated requests are denied', () =>
    request(app).post('/v1/fragments').set('Content-Type', 'text/plain').send('hello').expect(401));

  test('incorrect credentials are denied', () =>
    request(app)
      .post('/v1/fragments')
      .auth('invalid@email.com', 'incorrect_password')
      .set('Content-Type', 'text/plain')
      .send('hello')
      .expect(401));

  test('authenticated users can create a plain text fragment', async () => {
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain')
      .send('This is a fragment');

    expect(res.statusCode).toBe(201);
    expect(res.body.status).toBe('ok');
  });

  test('the response includes the full fragment metadata', async () => {
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain')
      .send('This is a fragment');

    const { fragment } = res.body;
    expect(fragment.id).toMatch(
      /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/
    );
    expect(Date.parse(fragment.created)).not.toBeNaN();
    expect(Date.parse(fragment.updated)).not.toBeNaN();
    expect(fragment.type).toBe('text/plain');
    expect(fragment.size).toBe(18);
  });

  test('the fragment is owned by the hashed email, never the email itself', async () => {
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain')
      .send('hello');

    expect(res.body.fragment.ownerId).toBe(hash(user));
    expect(res.body.fragment.ownerId).not.toContain('@');
  });

  test('the charset is kept when one is sent', async () => {
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain; charset=utf-8')
      .send('hello');

    expect(res.statusCode).toBe(201);
    expect(res.body.fragment.type).toBe('text/plain; charset=utf-8');
  });

  test('size is the byte length, not the character length', async () => {
    // Three characters, but each is multi-byte in UTF-8.
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain; charset=utf-8')
      .send('héllo');

    expect(res.body.fragment.size).toBe(Buffer.byteLength('héllo'));
  });

  describe('Location header', () => {
    test('is a full URL to GET the new fragment', async () => {
      const res = await request(app)
        .post('/v1/fragments')
        .auth(user, password)
        .set('Content-Type', 'text/plain')
        .send('hello');

      const location = res.headers.location;
      expect(() => new URL(location)).not.toThrow();
      expect(new URL(location).pathname).toBe(`/v1/fragments/${res.body.fragment.id}`);
    });

    test('uses API_URL when it is set', async () => {
      const previous = process.env.API_URL;
      process.env.API_URL = 'http://ec2-1-2-3-4.us-east-2.compute.amazonaws.com:8080';

      try {
        const res = await request(app)
          .post('/v1/fragments')
          .auth(user, password)
          .set('Content-Type', 'text/plain')
          .send('hello');

        expect(res.headers.location).toBe(
          `http://ec2-1-2-3-4.us-east-2.compute.amazonaws.com:8080/v1/fragments/${res.body.fragment.id}`
        );
      } finally {
        // Restore, or every later test in this run inherits the deployed host.
        if (previous === undefined) {
          delete process.env.API_URL;
        } else {
          process.env.API_URL = previous;
        }
      }
    });

    test('falls back to the request host when API_URL is missing', async () => {
      const res = await request(app)
        .post('/v1/fragments')
        .auth(user, password)
        .set('Content-Type', 'text/plain')
        .send('hello');

      expect(new URL(res.headers.location).host).toBe(res.request.host);
    });
  });

  test('the Location header is exposed to cross-origin callers', async () => {
    // Without this, fragments-ui reads res.headers.get('Location') as null, because a
    // cross-origin response only exposes a fixed short list of headers to JavaScript.
    const res = await request(app)
      .post('/v1/fragments')
      .auth(user, password)
      .set('Content-Type', 'text/plain')
      .send('hello');

    expect(res.headers['access-control-expose-headers']).toContain('Location');
  });

  describe('unsupported types', () => {
    test('an unsupported Content-Type is rejected with 415', async () => {
      const res = await request(app)
        .post('/v1/fragments')
        .auth(user, password)
        .set('Content-Type', 'application/msword')
        .send('hello');

      expect(res.statusCode).toBe(415);
      expect(res.body.status).toBe('error');
      expect(res.body.error.code).toBe(415);
    });

    test('a missing Content-Type is rejected with 415, not a server error', async () => {
      const res = await request(app).post('/v1/fragments').auth(user, password).send();

      expect(res.statusCode).toBe(415);
    });

    test('a malformed Content-Type is rejected with 415', async () => {
      const res = await request(app)
        .post('/v1/fragments')
        .auth(user, password)
        .set('Content-Type', 'this is not a media type')
        .send('hello');

      expect(res.statusCode).toBe(415);
    });
  });

  test('a failure writing the fragment gives a 500', async () => {
    const spy = jest
      .spyOn(Fragment.prototype, 'setData')
      .mockRejectedValue(new Error('data store down'));

    try {
      const res = await request(app)
        .post('/v1/fragments')
        .auth(user, password)
        .set('Content-Type', 'text/plain')
        .send('hello');

      expect(res.statusCode).toBe(500);
      expect(res.body.error.code).toBe(500);
    } finally {
      spy.mockRestore();
    }
  });
});
