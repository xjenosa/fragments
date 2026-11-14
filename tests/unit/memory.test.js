// tests/unit/memory.test.js

const {
  listFragments,
  writeFragment,
  readFragment,
  writeFragmentData,
  readFragmentData,
  deleteFragment,
} = require('../../src/model/data/memory');

// The module holds its two MemoryDB instances at module scope, so every test in this file
// shares one database. Each test therefore uses its own ownerId rather than resetting state.
describe('memory', () => {
  describe('writeFragment() and readFragment()', () => {
    test('writeFragment() resolves to undefined', async () => {
      const fragment = { ownerId: 'a1', id: '1', type: 'text/plain', size: 0 };
      expect(await writeFragment(fragment)).toBe(undefined);
    });

    test('readFragment() returns what writeFragment() stored', async () => {
      const fragment = { ownerId: 'a2', id: '1', type: 'text/plain', size: 0 };
      await writeFragment(fragment);
      expect(await readFragment('a2', '1')).toEqual(fragment);
    });

    test('readFragment() returns a plain object, not the instance that was written', async () => {
      // The backend serializes to JSON on the way in, the same way a real database would,
      // so what comes back has lost its prototype. Callers have to rebuild the instance.
      class Thing {
        constructor() {
          this.ownerId = 'a3';
          this.id = '1';
        }
      }
      const thing = new Thing();
      await writeFragment(thing);

      const result = await readFragment('a3', '1');
      expect(result).toEqual({ ownerId: 'a3', id: '1' });
      expect(result instanceof Thing).toBe(false);
    });

    test('readFragment() returns undefined for an unknown id', async () => {
      expect(await readFragment('a4', 'nope')).toBe(undefined);
    });

    test('readFragment() returns undefined for an unknown owner', async () => {
      await writeFragment({ ownerId: 'a5', id: '1' });
      expect(await readFragment('someone-else', '1')).toBe(undefined);
    });

    test('writeFragment() expects string keys', () => {
      expect(() => writeFragment({ ownerId: 1, id: 1 })).toThrow();
    });

    test('readFragment() expects string keys', () => {
      // readFragment() is the one `async` function of the four, so the key check reaches the
      // caller as a rejected promise rather than a synchronous throw.
      expect(readFragment()).rejects.toThrow();
    });
  });

  describe('writeFragmentData() and readFragmentData()', () => {
    test('writeFragmentData() resolves to undefined', async () => {
      expect(await writeFragmentData('b1', '1', Buffer.from('hello'))).toBe(undefined);
    });

    test('readFragmentData() returns the Buffer that was written', async () => {
      const data = Buffer.from('hello');
      await writeFragmentData('b2', '1', data);
      expect(await readFragmentData('b2', '1')).toEqual(data);
    });

    test('readFragmentData() returns the buffer unserialized', async () => {
      // Unlike metadata, the data blob is stored as-is, so a Buffer stays a Buffer.
      const data = Buffer.from([0, 1, 2, 255]);
      await writeFragmentData('b3', '1', data);
      const result = await readFragmentData('b3', '1');
      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result).toEqual(data);
    });

    test('readFragmentData() returns undefined for an unknown id', async () => {
      expect(await readFragmentData('b4', 'nope')).toBe(undefined);
    });

    test('writeFragmentData() overwrites an existing value', async () => {
      await writeFragmentData('b5', '1', Buffer.from('first'));
      await writeFragmentData('b5', '1', Buffer.from('second'));
      expect(await readFragmentData('b5', '1')).toEqual(Buffer.from('second'));
    });

    test('writeFragmentData() expects string keys', () => {
      expect(() => writeFragmentData(1, 1, Buffer.from('hello'))).toThrow();
    });

    test('readFragmentData() expects string keys', () => {
      expect(() => readFragmentData()).toThrow();
    });
  });

  describe('listFragments()', () => {
    test('returns an empty array for an owner with no fragments', async () => {
      expect(await listFragments('c1')).toEqual([]);
    });

    test('returns only ids by default', async () => {
      await writeFragment({ ownerId: 'c2', id: '1', type: 'text/plain', size: 0 });
      await writeFragment({ ownerId: 'c2', id: '2', type: 'text/plain', size: 0 });
      expect(await listFragments('c2')).toEqual(['1', '2']);
    });

    test('returns full fragment objects when expanded', async () => {
      const fragment = { ownerId: 'c3', id: '1', type: 'text/plain', size: 0 };
      await writeFragment(fragment);
      // Objects rather than the JSON this strategy stores, so that every strategy answers
      // with the same shape.
      expect(await listFragments('c3', true)).toEqual([fragment]);
    });

    test('does not return another owner fragments', async () => {
      await writeFragment({ ownerId: 'c4', id: '1' });
      await writeFragment({ ownerId: 'c5', id: '2' });
      expect(await listFragments('c4')).toEqual(['1']);
    });
  });

  describe('deleteFragment()', () => {
    test('removes both the metadata and the data', async () => {
      await writeFragment({ ownerId: 'd1', id: '1', type: 'text/plain', size: 1 });
      await writeFragmentData('d1', '1', Buffer.from('a'));

      await deleteFragment('d1', '1');

      expect(await readFragment('d1', '1')).toBe(undefined);
      expect(await readFragmentData('d1', '1')).toBe(undefined);
    });

    test('rejects when the fragment does not exist', () => {
      expect(deleteFragment('d2', 'nope')).rejects.toThrow();
    });
  });
});
