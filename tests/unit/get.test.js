// tests/unit/get.test.js

const request = require('supertest');

const app = require('../../src/app');
const { Fragment } = require('../../src/model/fragment');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];
const user2 = ['test-user2@fragments-testing.com', 'test-password2'];

const createFragment = async ([email, password], body) => {
  const res = await request(app)
    .post('/v1/fragments')
    .auth(email, password)
    .set('Content-Type', 'text/plain')
    .send(body);
  return res.body.fragment.id;
};

describe('GET /v1/fragments', () => {
  // If the request is missing the Authorization header, it should be forbidden
  test('unauthenticated requests are denied', () => request(app).get('/v1/fragments').expect(401));

  // If the wrong username/password pair are used (no such user), it should be forbidden
  test('incorrect credentials are denied', () =>
    request(app).get('/v1/fragments').auth('invalid@email.com', 'incorrect_password').expect(401));

  // Using a valid username/password pair should give a success result with a .fragments array
  test('authenticated users get a fragments array', async () => {
    const res = await request(app)
      .get('/v1/fragments')
      .auth(...user1);
    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(Array.isArray(res.body.fragments)).toBe(true);
  });

  test('a created fragment appears in the list by id', async () => {
    const id = await createFragment(user1, 'hello');
    const res = await request(app)
      .get('/v1/fragments')
      .auth(...user1);

    expect(res.body.fragments).toContain(id);
  });

  test('the list holds ids only, not full metadata', async () => {
    await createFragment(user1, 'hello');
    const res = await request(app)
      .get('/v1/fragments')
      .auth(...user1);

    res.body.fragments.forEach((fragment) => expect(typeof fragment).toBe('string'));
  });

  test('expand=1 returns full fragment metadata', async () => {
    const id = await createFragment(user1, 'hello');
    const res = await request(app)
      .get('/v1/fragments?expand=1')
      .auth(...user1);

    const fragment = res.body.fragments.find((candidate) => candidate.id === id);
    expect(fragment).toMatchObject({ id, type: 'text/plain', size: 5 });
    expect(Date.parse(fragment.created)).not.toBeNaN();
  });

  test("a user never sees another user's fragments", async () => {
    const id = await createFragment(user1, 'private to user 1');
    const res = await request(app)
      .get('/v1/fragments')
      .auth(...user2);

    expect(res.body.fragments).not.toContain(id);
  });

  test('a data store failure gives a 500', async () => {
    const spy = jest.spyOn(Fragment, 'byUser').mockRejectedValue(new Error('data store down'));

    try {
      const res = await request(app)
        .get('/v1/fragments')
        .auth(...user1);
      expect(res.statusCode).toBe(500);
      expect(res.body.error.code).toBe(500);
    } finally {
      spy.mockRestore();
    }
  });
});
