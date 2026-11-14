// tests/unit/get-by-id.test.js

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

describe('GET /v1/fragments/:id', () => {
  test('unauthenticated requests are denied', () =>
    request(app).get('/v1/fragments/some-id').expect(401));

  test('incorrect credentials are denied', () =>
    request(app)
      .get('/v1/fragments/some-id')
      .auth('invalid@email.com', 'incorrect_password')
      .expect(401));

  test('an unknown id gives a 404', async () => {
    const res = await request(app)
      .get('/v1/fragments/no-such-id')
      .auth(...user1);

    expect(res.statusCode).toBe(404);
    expect(res.body.status).toBe('error');
    expect(res.body.error.code).toBe(404);
  });

  test('an existing fragment is returned as its original data', async () => {
    const id = await createFragment(user1, 'This is a fragment');
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);

    expect(res.statusCode).toBe(200);
    expect(res.text).toBe('This is a fragment');
  });

  test('the response Content-Type matches the stored type', async () => {
    const id = await createFragment(user1, 'hello');
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);

    expect(res.headers['content-type']).toMatch(/^text\/plain/);
  });

  test('a stored charset is returned unchanged', async () => {
    const id = await createFragment(user1, 'hello', 'text/plain; charset=utf-8');
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);

    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
  });

  test('the response varies on Accept', async () => {
    // Nothing is converted yet, but the header is what lets a cache do the right thing
    // once Accept is honoured.
    const id = await createFragment(user1, 'hello');
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);

    expect(res.headers.vary).toBe('Accept');
  });

  test("another user's fragment gives a 404, not a 403", async () => {
    // A 403 would confirm the id exists. A 404 tells the caller nothing either way.
    const id = await createFragment(user1, 'private to user 1');
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user2);

    expect(res.statusCode).toBe(404);
  });
});
