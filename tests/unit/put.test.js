// tests/unit/put.test.js

const request = require('supertest');
const sharp = require('sharp');

const app = require('../../src/app');
const { Fragment } = require('../../src/model/fragment');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];
const user2 = ['test-user2@fragments-testing.com', 'test-password2'];

// Create a fragment as the given user and hand back its metadata
const createFragment = async ([email, password], body, type = 'text/plain') => {
  const res = await request(app)
    .post('/v1/fragments')
    .auth(email, password)
    .set('Content-Type', type)
    .send(body);
  return res.body.fragment;
};

describe('PUT /v1/fragments/:id', () => {
  test('unauthenticated requests are denied', () =>
    request(app)
      .put('/v1/fragments/some-id')
      .set('Content-Type', 'text/plain')
      .send('data')
      .expect(401));

  test('incorrect credentials are denied', () =>
    request(app)
      .put('/v1/fragments/some-id')
      .auth('invalid@email.com', 'incorrect_password')
      .set('Content-Type', 'text/plain')
      .send('data')
      .expect(401));

  test('an unknown id gives a 404', async () => {
    const res = await request(app)
      .put('/v1/fragments/no-such-id')
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('data');

    expect(res.statusCode).toBe(404);
    expect(res.body.error.code).toBe(404);
  });

  test('replaces the data and returns the updated metadata', async () => {
    const { id } = await createFragment(user1, 'original');

    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('this is updated data');

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.fragment.id).toBe(id);
    // Recomputed from the new bytes, not carried over.
    expect(res.body.fragment.size).toBe(20);
  });

  test('the new data is what a GET returns', async () => {
    const { id } = await createFragment(user1, 'original');
    await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('replaced');

    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);
    expect(res.text).toBe('replaced');
  });

  test('replacing with a shorter value shrinks the recorded size', async () => {
    const { id } = await createFragment(user1, 'a much longer original value');
    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('short');

    expect(res.body.fragment.size).toBe(5);
  });

  test('created stays the same and updated moves forward', async () => {
    const before = await createFragment(user1, 'original');
    // The timestamp has millisecond resolution, so without a pause an update inside the
    // same millisecond would look unchanged and the assertion would be meaningless.
    await new Promise((resolve) => setTimeout(resolve, 5));

    const res = await request(app)
      .put(`/v1/fragments/${before.id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('updated');

    expect(res.body.fragment.created).toBe(before.created);
    expect(new Date(res.body.fragment.updated).getTime()).toBeGreaterThan(
      new Date(before.updated).getTime()
    );
  });

  test('the type cannot be changed', async () => {
    const { id } = await createFragment(user1, 'original', 'text/plain');

    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/markdown')
      .send('# heading');

    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe(400);
    expect(res.body.error.message).toContain('text/plain');
  });

  test('a rejected type change leaves the data untouched', async () => {
    const { id } = await createFragment(user1, 'original', 'text/plain');
    await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/markdown')
      .send('# heading');

    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);
    expect(res.text).toBe('original');
  });

  test('the same media type with a different charset is allowed', async () => {
    // The charset describes the bytes being sent, not what kind of thing the fragment is.
    const { id } = await createFragment(user1, 'original', 'text/plain');

    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain; charset=utf-8')
      .send('updated');

    expect(res.statusCode).toBe(200);
  });

  test('an unsupported content type gives a 415', async () => {
    const { id } = await createFragment(user1, 'original');

    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'application/octet-stream')
      .send('data');

    expect(res.statusCode).toBe(415);
    expect(res.body.error.code).toBe(415);
  });

  test('an image fragment can be replaced with new image data', async () => {
    const png = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 255, g: 0, b: 0 } },
    })
      .png()
      .toBuffer();
    const bigger = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 0, g: 0, b: 255 } },
    })
      .png()
      .toBuffer();

    const { id } = await createFragment(user1, png, 'image/png');
    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'image/png')
      .send(bigger);

    expect(res.statusCode).toBe(200);
    expect(res.body.fragment.size).toBe(bigger.length);
  });

  test('a storage failure gives a 500', async () => {
    const { id } = await createFragment(user1, 'original');
    const spy = jest
      .spyOn(Fragment.prototype, 'setData')
      .mockRejectedValueOnce(new Error('unable to upload fragment data'));

    const res = await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user1)
      .set('Content-Type', 'text/plain')
      .send('updated');

    expect(res.statusCode).toBe(500);
    expect(res.body.error.code).toBe(500);
    // The underlying storage error is not forwarded to the client.
    expect(res.body.error.message).not.toContain('upload');

    spy.mockRestore();
  });

  // A 404 rather than a 403, so the response cannot be used to confirm that an id exists.
  test('another user cannot update this fragment', async () => {
    const { id } = await createFragment(user1, 'original');

    await request(app)
      .put(`/v1/fragments/${id}`)
      .auth(...user2)
      .set('Content-Type', 'text/plain')
      .send('hijacked')
      .expect(404);

    // Still the original for its owner, so the refusal was real.
    const res = await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1);
    expect(res.text).toBe('original');
  });
});
