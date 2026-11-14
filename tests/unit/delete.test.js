// tests/unit/delete.test.js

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

describe('DELETE /v1/fragments/:id', () => {
  test('unauthenticated requests are denied', () =>
    request(app).delete('/v1/fragments/some-id').expect(401));

  test('incorrect credentials are denied', () =>
    request(app)
      .delete('/v1/fragments/some-id')
      .auth('invalid@email.com', 'incorrect_password')
      .expect(401));

  test('an unknown id gives a 404', async () => {
    const res = await request(app)
      .delete('/v1/fragments/no-such-id')
      .auth(...user1);
    expect(res.statusCode).toBe(404);
    expect(res.body.status).toBe('error');
    expect(res.body.error.code).toBe(404);
  });

  test('deleting gives a 204 with no body', async () => {
    const id = await createFragment(user1, 'delete me');
    const res = await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1);
    expect(res.statusCode).toBe(204);
    expect(res.text).toBe('');
  });

  test('a deleted fragment is gone from both data and metadata', async () => {
    const id = await createFragment(user1, 'delete me too');
    await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(204);

    await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(404);
    await request(app)
      .get(`/v1/fragments/${id}/metadata`)
      .auth(...user1)
      .expect(404);
  });

  test('a deleted fragment no longer appears in the list', async () => {
    const id = await createFragment(user1, 'delete me as well');
    await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(204);

    const res = await request(app)
      .get('/v1/fragments')
      .auth(...user1);
    expect(res.body.fragments).not.toContain(id);
  });

  test('deleting twice gives a 404 the second time', async () => {
    const id = await createFragment(user1, 'delete me once');
    await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(204);
    await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(404);
  });

  test('a storage failure gives a 500', async () => {
    const id = await createFragment(user1, 'delete will fail');
    const { Fragment } = require('../../src/model/fragment');
    const del = jest
      .spyOn(Fragment, 'delete')
      .mockRejectedValueOnce(new Error('unable to delete fragment data'));

    const res = await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user1);
    expect(res.statusCode).toBe(500);
    expect(res.body.error.code).toBe(500);
    // The underlying storage error is not forwarded to the client.
    expect(res.body.error.message).not.toContain('fragment data');

    del.mockRestore();
  });

  // A 404 rather than a 403, so the response cannot be used to confirm that an id exists.
  test('another user cannot delete this fragment', async () => {
    const id = await createFragment(user1, 'not yours to delete');
    await request(app)
      .delete(`/v1/fragments/${id}`)
      .auth(...user2)
      .expect(404);

    // Still there for its owner, so the refusal was real and not merely a wrong status.
    await request(app)
      .get(`/v1/fragments/${id}`)
      .auth(...user1)
      .expect(200);
  });
});
