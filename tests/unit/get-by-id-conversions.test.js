// tests/unit/get-by-id-conversions.test.js
//
// The conversions added for Assignment 3, exercised through the API rather than through
// convert() directly. These assert the things only the route decides: the status, the
// Content-Type it labels the result with, and that converting never alters the stored
// fragment.

const request = require('supertest');
const sharp = require('sharp');
const yaml = require('js-yaml');

const app = require('../../src/app');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];

const createFragment = async (body, type) => {
  const res = await request(app)
    .post('/v1/fragments')
    .auth(...user1)
    .set('Content-Type', type)
    .send(body);
  expect(res.statusCode).toBe(201);
  return res.body.fragment;
};

const get = (id, accept) =>
  request(app)
    .get(`/v1/fragments/${id}`)
    .auth(...user1)
    .set('Accept', accept);

const makeImage = (format, size = 4) => {
  const image = sharp({
    create: { width: size, height: size, channels: 3, background: { r: 255, g: 0, b: 0 } },
  });
  return image[format]().toBuffer();
};

describe('CSV fragments', () => {
  const csv = 'name,size\nalpha,10\nbeta,20';

  test('can be served as JSON', async () => {
    const { id } = await createFragment(csv, 'text/csv');
    const res = await get(id, 'application/json');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(JSON.parse(res.text)).toEqual([
      { name: 'alpha', size: '10' },
      { name: 'beta', size: '20' },
    ]);
  });

  test('can be served as plain text, unchanged', async () => {
    const { id } = await createFragment(csv, 'text/csv');
    const res = await get(id, 'text/plain');

    expect(res.statusCode).toBe(200);
    expect(res.text).toBe(csv);
  });

  test('cannot be served as HTML', async () => {
    const { id } = await createFragment(csv, 'text/csv');
    expect((await get(id, 'text/html')).statusCode).toBe(406);
  });

  test('converting leaves the stored metadata alone', async () => {
    const before = await createFragment(csv, 'text/csv');
    await get(before.id, 'application/json');

    const res = await request(app)
      .get(`/v1/fragments/${before.id}/metadata`)
      .auth(...user1);
    expect(res.body.fragment.type).toBe('text/csv');
    expect(res.body.fragment.size).toBe(before.size);
    expect(res.body.fragment.updated).toBe(before.updated);
  });
});

describe('JSON fragments', () => {
  const json = '{"service":"fragments","count":3}';

  test('can be served as YAML', async () => {
    const { id } = await createFragment(json, 'application/json');
    const res = await get(id, 'application/yaml');

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/^application\/yaml/);
    expect(yaml.load(res.text)).toEqual({ service: 'fragments', count: 3 });
  });

  test('can be served as plain text, unchanged', async () => {
    const { id } = await createFragment(json, 'application/json');
    expect((await get(id, 'text/plain')).text).toBe(json);
  });

  test('cannot be served as CSV', async () => {
    const { id } = await createFragment(json, 'application/json');
    expect((await get(id, 'text/csv')).statusCode).toBe(406);
  });
});

describe('YAML fragments', () => {
  const source = 'service: fragments\ncount: 3\n';

  test('can be stored and read back', async () => {
    const { id, type } = await createFragment(source, 'application/yaml');
    expect(type).toBe('application/yaml');
    expect((await get(id, 'application/yaml')).text).toBe(source);
  });

  test('can be served as plain text', async () => {
    const { id } = await createFragment(source, 'application/yaml');
    expect((await get(id, 'text/plain')).text).toBe(source);
  });

  test('cannot be served as JSON', async () => {
    // The spec's table is one directional here: JSON converts to YAML, not the reverse.
    const { id } = await createFragment(source, 'application/yaml');
    expect((await get(id, 'application/json')).statusCode).toBe(406);
  });
});

describe('image fragments', () => {
  test('a PNG can be stored and read back byte for byte', async () => {
    const png = await makeImage('png');
    const { id, type, size } = await createFragment(png, 'image/png');

    expect(type).toBe('image/png');
    expect(size).toBe(png.length);

    const res = await get(id, 'image/png');
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(res.body, png)).toBe(0);
  });

  test.each([
    ['image/jpeg', 'jpeg'],
    ['image/webp', 'webp'],
    ['image/gif', 'gif'],
  ])('a PNG can be served as %s', async (accept, format) => {
    const { id } = await createFragment(await makeImage('png'), 'image/png');
    const res = await get(id, accept);

    expect(res.statusCode).toBe(200);
    // No charset on an image. Some clients treat one as a reason to decode the body as text.
    expect(res.headers['content-type']).toBe(accept);
    expect((await sharp(res.body).metadata()).format).toBe(format);
  });

  test('a JPEG can be served as PNG', async () => {
    const { id } = await createFragment(await makeImage('jpeg'), 'image/jpeg');
    const res = await get(id, 'image/png');

    expect(res.statusCode).toBe(200);
    expect((await sharp(res.body).metadata()).format).toBe('png');
  });

  test('an image cannot be served as text', async () => {
    const { id } = await createFragment(await makeImage('png'), 'image/png');
    expect((await get(id, 'text/plain')).statusCode).toBe(406);
  });

  test('converting leaves the stored image alone', async () => {
    const png = await makeImage('png');
    const before = await createFragment(png, 'image/png');
    await get(before.id, 'image/jpeg');

    const meta = await request(app)
      .get(`/v1/fragments/${before.id}/metadata`)
      .auth(...user1);
    expect(meta.body.fragment.type).toBe('image/png');
    expect(meta.body.fragment.size).toBe(png.length);

    const res = await get(before.id, 'image/png');
    expect(Buffer.compare(res.body, png)).toBe(0);
  });

  test('a wildcard Accept gets the stored format back', async () => {
    const png = await makeImage('png');
    const { id } = await createFragment(png, 'image/png');
    const res = await get(id, 'image/*');

    // The stored type is first in the format list, so a tie favours the original.
    expect(res.headers['content-type']).toBe('image/png');
    expect(Buffer.compare(res.body, png)).toBe(0);
  });

  test('data that is not a real image gives a 500 on conversion', async () => {
    // The POST only checks the declared Content-Type, so bytes that are not an image can
    // be stored. They are returned happily, and only fail when a conversion decodes them.
    const { id } = await createFragment(Buffer.from('not an image'), 'image/png');

    expect((await get(id, 'image/png')).statusCode).toBe(200);
    expect((await get(id, 'image/jpeg')).statusCode).toBe(500);
  });
});
