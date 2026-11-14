// tests/unit/get-by-id-metadata.test.js

const request = require('supertest');

const app = require('../../src/app');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];
const user2 = ['test-user2@fragments-testing.com', 'test-password2'];

// Create a fragment as the given user and hand back its id
const createFragment = async ([email, password], body, type = 'text/plain') => {
  const res = await request(app)
    .post('/v1/fragments')
    .auth(email, password)
    .set('Content-Type', type)
    .send(body);
  return res.body.fragment.id;
};

describe('GET /v1/fragments/:id/metadata', () => {
  test('unauthenticated requests are denied', () =>
    request(app).get('/v1/fragments/some-id/metadata').expect(401));

  test('incorrect credentials are denied', () =>
    request(app)
      .get('/v1/fragments/some-id/metadata')
      .auth('invalid@email.com', 'incorrect_password')
      .expect(401));

  test('an unknown id gives a 404', async () => {
    const res = await request(app)
      .get('/v1/fragments/no-such-id/metadata')
      .auth(...user1);

    expect(res.statusCode).toBe(404);
    expect(res.body.status).toBe('error');
    expect(res.body.error.code).toBe(404);
  });

  test('an existing fragment returns its metadata', async () => {
    const id = await createFragment(user1, 'this is a fragment');

    const res = await request(app)
      .get(`/v1/fragments/${id}/metadata`)
      .auth(...user1);

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.fragment.id).toBe(id);
    expect(res.body.fragment.type).toBe('text/plain');
    expect(res.body.fragment.size).toBe(Buffer.byteLength('this is a fragment'));
    expect(res.body.fragment.created).toEqual(expect.any(String));
    expect(res.body.fragment.updated).toEqual(expect.any(String));
  });

  test('the response is metadata only, not the data itself', async () => {
    const id = await createFragment(user1, 'this is a fragment');

    const res = await request(app)
      .get(`/v1/fragments/${id}/metadata`)
      .auth(...user1);

    expect(res.type).toBe('application/json');
    // The whole point of this route is that it answers without touching the data, so the
    // body must not carry it under any key.
    expect(JSON.stringify(res.body)).not.toContain('this is a fragment');
  });

  test('the ownerId is the hashed email, not the email', async () => {
    const id = await createFragment(user1, 'this is a fragment');

    const res = await request(app)
      .get(`/v1/fragments/${id}/metadata`)
      .auth(...user1);

    expect(res.body.fragment.ownerId).not.toContain('@');
    expect(res.body.fragment.ownerId).toMatch(/^[0-9a-f]{64}$/);
  });

  test('another user cannot read this fragment metadata', async () => {
    const id = await createFragment(user1, 'this is a fragment');

    const res = await request(app)
      .get(`/v1/fragments/${id}/metadata`)
      .auth(...user2);

    expect(res.statusCode).toBe(404);
  });
});
