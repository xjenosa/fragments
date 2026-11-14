// tests/unit/convert.test.js

const { convert } = require('../../src/convert');

describe('convert()', () => {
  test('returns the data untouched when the types match', () => {
    const data = Buffer.from('# not rendered');
    expect(convert(data, 'text/markdown', 'text/markdown')).toBe(data);
  });

  test('renders Markdown to HTML', () => {
    const html = convert(Buffer.from('# Heading'), 'text/markdown', 'text/html').toString();
    expect(html).toContain('<h1>Heading</h1>');
  });

  test('renders Markdown emphasis and links', () => {
    const source = Buffer.from('Some **bold** text and a [link](https://example.com).');
    const html = convert(source, 'text/markdown', 'text/html').toString();
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('href="https://example.com"');
  });

  test('returns a Buffer, not a string', () => {
    expect(Buffer.isBuffer(convert(Buffer.from('# Heading'), 'text/markdown', 'text/html'))).toBe(
      true
    );
  });

  test('handles multi-byte characters without truncating them', () => {
    // A naive byte-length calculation on the way out would cut the last character in half.
    const html = convert(Buffer.from('# café ☕'), 'text/markdown', 'text/html').toString();
    expect(html).toContain('café ☕');
  });

  test('serving a text type as text/plain leaves the bytes alone', () => {
    const data = Buffer.from('# still markdown');
    // text/plain is a relabelling, so the caller gets the stored bytes rather than a
    // rendering. Returning the HTML here would be a silent conversion nobody asked for.
    expect(convert(data, 'text/markdown', 'text/plain')).toBe(data);
    expect(convert(data, 'text/html', 'text/plain')).toBe(data);
    expect(convert(data, 'application/json', 'text/plain')).toBe(data);
  });

  test('an unlisted conversion throws rather than answering', () => {
    // The route only ever asks for pairs from the model's table, so reaching this is a
    // bug in the table rather than a bad request, and it should be loud.
    expect(() => convert(Buffer.from('{}'), 'application/json', 'text/html')).toThrow(
      'no conversion from application/json to text/html'
    );
  });
});
