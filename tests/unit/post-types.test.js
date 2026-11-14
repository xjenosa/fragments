// tests/unit/post-types.test.js

const request = require('supertest');

const app = require('../../src/app');
const { Fragment } = require('../../src/model/fragment');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];

const post = (body, type) =>
  request(app)
    .post('/v1/fragments')
    .auth(...user1)
    .set('Content-Type', type)
    .send(body);

describe('POST /v1/fragments supported types', () => {
  test.each([
    ['text/plain', 'hello'],
    ['text/markdown', '# hello'],
    ['text/html', '<p>hello</p>'],
    ['text/csv', 'a,b\n1,2'],
    ['application/json', '{"a":1}'],
  ])('%s is accepted', async (type, body) => {
    const res = await post(body, type);

    expect(res.statusCode).toBe(201);
    expect(res.body.fragment.type).toBe(type);
    expect(res.body.fragment.size).toBe(Buffer.byteLength(body));
  });

  test('a charset is kept on types other than text/plain', async () => {
    const res = await post('# hello', 'text/markdown; charset=utf-8');

    expect(res.statusCode).toBe(201);
    expect(res.body.fragment.type).toBe('text/markdown; charset=utf-8');
  });

  test.each([
    ['image/png'],
    ['application/yaml'],
    ['application/octet-stream'],
    ['text/plain-ish'],
  ])('%s is still rejected with 415', async (type) => {
    const res = await post('whatever', type);

    expect(res.statusCode).toBe(415);
    expect(res.body.error.code).toBe(415);
  });
});

describe('Fragment.isSupportedType()', () => {
  test.each(['text/plain', 'text/markdown', 'text/html', 'text/csv', 'application/json'])(
    '%s is supported',
    (type) => {
      expect(Fragment.isSupportedType(type)).toBe(true);
    }
  );

  test('a charset does not change the answer', () => {
    expect(Fragment.isSupportedType('text/markdown; charset=utf-8')).toBe(true);
  });

  test.each(['image/png', 'application/yaml', '', 'nonsense'])('%s is not supported', (type) => {
    expect(Fragment.isSupportedType(type)).toBe(false);
  });
});

describe('Fragment formats', () => {
  const formatsFor = (type) => new Fragment({ ownerId: 'owner', type, size: 0 }).formats;

  test('text/plain can only be served as itself', () => {
    expect(formatsFor('text/plain')).toEqual(['text/plain']);
  });

  test('text/markdown can be served as HTML and plain text', () => {
    expect(formatsFor('text/markdown')).toEqual(['text/markdown', 'text/html', 'text/plain']);
  });

  test('the stored type is always first, so ties favour the original', () => {
    for (const type of [
      'text/plain',
      'text/markdown',
      'text/html',
      'text/csv',
      'application/json',
    ]) {
      expect(formatsFor(type)[0]).toBe(type);
    }
  });

  test('a charset on the stored type does not change the formats', () => {
    expect(formatsFor('text/markdown; charset=utf-8')).toEqual([
      'text/markdown',
      'text/html',
      'text/plain',
    ]);
  });
});
