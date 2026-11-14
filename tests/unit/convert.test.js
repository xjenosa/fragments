// tests/unit/convert.test.js

const sharp = require('sharp');

const { convert } = require('../../src/convert');

// A 4x4 solid red image, built rather than committed as a fixture, so the tests do not
// depend on a binary file and the input format can be varied freely.
const makeImage = (format) => {
  const image = sharp({
    create: { width: 4, height: 4, channels: 3, background: { r: 255, g: 0, b: 0 } },
  });
  return image[format]().toBuffer();
};

describe('convert()', () => {
  test('returns the same buffer when nothing needs to change', async () => {
    const data = Buffer.from('# Heading');
    // The identical object, not a copy, so no work was done at all.
    expect(await convert(data, 'text/markdown', 'text/markdown')).toBe(data);
  });

  describe('Markdown to HTML', () => {
    test('renders Markdown as HTML', async () => {
      const html = (
        await convert(Buffer.from('# Heading'), 'text/markdown', 'text/html')
      ).toString();
      expect(html).toContain('<h1>Heading</h1>');
    });

    test('renders inline emphasis', async () => {
      const source = Buffer.from('This is **bold** and *italic*.');
      const html = (await convert(source, 'text/markdown', 'text/html')).toString();
      expect(html).toContain('<strong>bold</strong>');
      expect(html).toContain('<em>italic</em>');
    });

    test('returns a Buffer', async () => {
      expect(
        Buffer.isBuffer(await convert(Buffer.from('# Heading'), 'text/markdown', 'text/html'))
      ).toBe(true);
    });

    test('keeps non-ASCII characters intact', async () => {
      const html = (
        await convert(Buffer.from('# café ☕'), 'text/markdown', 'text/html')
      ).toString();
      expect(html).toContain('café ☕');
    });
  });

  describe('CSV to JSON', () => {
    test('uses the header row as keys', async () => {
      const csv = Buffer.from('name,size\nalpha,10\nbeta,20');
      const json = JSON.parse((await convert(csv, 'text/csv', 'application/json')).toString());
      expect(json).toEqual([
        { name: 'alpha', size: '10' },
        { name: 'beta', size: '20' },
      ]);
    });

    test('leaves values as strings', async () => {
      const csv = Buffer.from('n\n42');
      const json = JSON.parse((await convert(csv, 'text/csv', 'application/json')).toString());
      // CSV carries no type information, so guessing which columns are numbers would be
      // inventing data the client never sent.
      expect(json[0].n).toBe('42');
    });

    test('skips blank lines rather than producing empty records', async () => {
      const csv = Buffer.from('a,b\n1,2\n\n3,4\n');
      const json = JSON.parse((await convert(csv, 'text/csv', 'application/json')).toString());
      expect(json).toHaveLength(2);
    });

    test('a header row on its own gives an empty array', async () => {
      const csv = Buffer.from('a,b\n');
      const json = JSON.parse((await convert(csv, 'text/csv', 'application/json')).toString());
      expect(json).toEqual([]);
    });
  });

  describe('JSON to YAML', () => {
    test('converts an object', async () => {
      const json = Buffer.from('{"service":"fragments","lab":10}');
      const text = (await convert(json, 'application/json', 'application/yaml')).toString();
      expect(text).toContain('service: fragments');
      expect(text).toContain('lab: 10');
    });

    test('converts nested structures', async () => {
      const json = Buffer.from('{"outer":{"inner":[1,2]}}');
      const text = (await convert(json, 'application/json', 'application/yaml')).toString();
      expect(text).toContain('outer:');
      expect(text).toContain('inner:');
      expect(text).toContain('- 1');
    });

    test('converts a top level array', async () => {
      const json = Buffer.from('["a","b"]');
      const text = (await convert(json, 'application/json', 'application/yaml')).toString();
      expect(text.trim().split('\n')).toEqual(['- a', '- b']);
    });

    test('rejects invalid JSON rather than storing nonsense', async () => {
      await expect(
        convert(Buffer.from('not json'), 'application/json', 'application/yaml')
      ).rejects.toThrow();
    });
  });

  describe('images', () => {
    // Every pair in the table, so a format sharp cannot write shows up here rather than in
    // production. avif is slow to encode, which is why the timeout is raised.
    const types = ['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/gif'];
    const formatOf = {
      'image/png': 'png',
      'image/jpeg': 'jpeg',
      'image/webp': 'webp',
      'image/avif': 'avif',
      'image/gif': 'gif',
    };

    for (const from of types) {
      for (const to of types.filter((t) => t !== from)) {
        test(`${from} to ${to}`, async () => {
          const source = await makeImage(formatOf[from]);
          const converted = await convert(source, from, to);

          expect(Buffer.isBuffer(converted)).toBe(true);
          // sharp reading back its own output is the real check: the bytes are a valid
          // image of the requested format, not merely relabelled.
          const meta = await sharp(converted).metadata();
          // AVIF is a HEIF container, so that is what sharp reports when reading one back.
          expect(meta.format).toBe(to === 'image/avif' ? 'heif' : formatOf[to]);
          expect(meta.width).toBe(4);
          expect(meta.height).toBe(4);
        }, 30000);
      }
    }

    test('rejects data that is not an image', async () => {
      await expect(
        convert(Buffer.from('not an image'), 'image/png', 'image/jpeg')
      ).rejects.toThrow();
    });
  });

  describe('text types served as text/plain', () => {
    test('returns the stored bytes untouched', async () => {
      const data = Buffer.from('some data');
      // A relabelling rather than a transformation, so the same object comes back.
      expect(await convert(data, 'text/markdown', 'text/plain')).toBe(data);
      expect(await convert(data, 'text/html', 'text/plain')).toBe(data);
      expect(await convert(data, 'text/csv', 'text/plain')).toBe(data);
      expect(await convert(data, 'application/json', 'text/plain')).toBe(data);
      expect(await convert(data, 'application/yaml', 'text/plain')).toBe(data);
    });
  });

  test('an unlisted conversion throws rather than answering', async () => {
    // Unreachable through the routes, which only ask for types in the fragment's own
    // format list. Failing loudly here is what keeps that assumption honest.
    await expect(convert(Buffer.from('{}'), 'application/json', 'text/html')).rejects.toThrow(
      'no conversion from application/json to text/html'
    );
  });
});
