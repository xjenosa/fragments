// tests/unit/logger.test.js

// pino is mocked so the tests can read the options logger.js builds without starting a
// real logger. At debug level the module asks for a pino-pretty transport, which pino
// would otherwise spawn in a worker thread that outlives the test run.
jest.mock('pino', () => jest.fn(() => ({ fake: 'logger' })));

// Load a fresh copy of the logger with the given level in the environment
const loadLogger = (level) => {
  jest.resetModules();

  if (level === undefined) {
    delete process.env.FRAGMENTS_LOG_LEVEL;
  } else {
    process.env.FRAGMENTS_LOG_LEVEL = level;
  }

  // Both requires have to come after the reset. resetModules() runs the mock factory
  // again, so a reference taken before it points at a different jest.fn than the one
  // src/logger.js is about to call.
  const pino = require('pino');
  require('../../src/logger');
  return pino.mock.calls[0][0];
};

describe('logger', () => {
  const originalLevel = process.env.FRAGMENTS_LOG_LEVEL;

  afterAll(() => {
    process.env.FRAGMENTS_LOG_LEVEL = originalLevel;
    jest.resetModules();
  });

  test('defaults to info when no level is configured', () => {
    expect(loadLogger(undefined).level).toBe('info');
  });

  test('uses the configured level', () => {
    expect(loadLogger('warn').level).toBe('warn');
  });

  test('does not pretty print above debug', () => {
    expect(loadLogger('info').transport).toBeUndefined();
  });

  test('pretty prints at debug level', () => {
    const options = loadLogger('debug');
    expect(options.level).toBe('debug');
    expect(options.transport).toEqual({
      target: 'pino-pretty',
      options: { colorize: true },
    });
  });
});
