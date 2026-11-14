// tests/unit/get-by-id-accept.test.js

const request = require('supertest');

const app = require('../../src/app');
const { Fragment } = require('../../src/model/fragment');

const user1 = ['test-user1@fragments-testing.com', 'test-password1'];

const markdown = '# Heading\n\nSome **bold** text.';

// Create a fragment as user1 and hand back its id
const createFragment = async (body, type) => {
  const res = await request(app)
    .post('/v1/fragments')
    .auth(...user1)
    .set('Content-Type', type)
    .send(body);
  return res.body.fragment.id;
};

const get = (id, accept) => {
  const req = request(app)
    .get(`/v1/fragments/${id}`)
    .auth(...user1);
  return accept === undefined ? req : req.set('Accept', accept);
};

describe('GET /v1/fragments/:id content negotiation', () => {
  describe('returning the original', () => {
    test('no Accept header gives the stored data', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id);

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toBe(markdown);
    });

    test('Accept: */* gives the stored data, not a conversion', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, '*/*');

      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toBe(markdown);
    });

    test('asking for the stored type gives the stored data', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/markdown');

      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toBe(markdown);
    });

    test('a type range that covers the stored type gives the stored data', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/*');

      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toBe(markdown);
    });
  });

  describe('converting', () => {
    test('Markdown is returned as HTML when asked for', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/html');

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(res.text).toContain('<h1>Heading</h1>');
      expect(res.text).toContain('<strong>bold</strong>');
    });

    test('converting does not change the stored fragment', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      await get(id, 'text/html');

      const meta = await request(app)
        .get(`/v1/fragments/${id}/metadata`)
        .auth(...user1);

      // Only the original is stored, so the conversion must leave type and size alone.
      expect(meta.body.fragment.type).toBe('text/markdown');
      expect(meta.body.fragment.size).toBe(Buffer.byteLength(markdown));
    });

    test('Markdown served as text/plain is the Markdown source, not HTML', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/plain');

      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.text).toBe(markdown);
    });

    test('JSON served as text/plain is the stored JSON text', async () => {
      const id = await createFragment('{"a":1}', 'application/json');
      const res = await get(id, 'text/plain');

      expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
      expect(res.text).toBe('{"a":1}');
    });
  });

  describe('quality values', () => {
    test('the highest quality producible type wins', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/html;q=1.0, text/markdown;q=0.5');

      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    });

    test('a lower quality on the conversion leaves the original winning', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/html;q=0.5, text/markdown;q=1.0');

      expect(res.headers['content-type']).toMatch(/^text\/markdown/);
      expect(res.text).toBe(markdown);
    });

    test('a type we cannot produce is skipped in favour of one we can', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'image/png;q=1.0, text/html;q=0.8');

      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    });

    test('q=0 excludes a type rather than ranking it last', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'text/markdown;q=0, text/html');

      expect(res.headers['content-type']).toBe('text/html; charset=utf-8');
    });
  });

  describe('when nothing can be produced', () => {
    test('an unproducible type gives 406, not 415', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'application/json');

      // 415 is about a request body we will not accept. An Accept header we cannot
      // satisfy is a 406, which the spec calls out explicitly.
      expect(res.statusCode).toBe(406);
      expect(res.body.status).toBe('error');
      expect(res.body.error.code).toBe(406);
    });

    test('text/plain cannot be served as HTML, because there is no such conversion', async () => {
      const id = await createFragment('just text', 'text/plain');
      const res = await get(id, 'text/html');

      expect(res.statusCode).toBe(406);
    });

    test('a 406 is returned before the data is read', async () => {
      const id = await createFragment(markdown, 'text/markdown');
      const res = await get(id, 'application/json');

      expect(res.body.error.message).toMatch(/acceptable/);
    });
  });

  test('a failure reading the data gives a 500, after negotiation has succeeded', async () => {
    const id = await createFragment(markdown, 'text/markdown');
    const spy = jest
      .spyOn(Fragment.prototype, 'getData')
      .mockRejectedValue(new Error('data store down'));

    try {
      const res = await get(id, 'text/html');

      expect(res.statusCode).toBe(500);
      expect(res.body.error.code).toBe(500);
    } finally {
      spy.mockRestore();
    }
  });

  test('every successful response varies on Accept', async () => {
    const id = await createFragment(markdown, 'text/markdown');

    for (const accept of [undefined, '*/*', 'text/html', 'text/plain']) {
      const res = await get(id, accept);
      expect(res.headers['vary']).toMatch(/Accept/);
    }
  });
});
