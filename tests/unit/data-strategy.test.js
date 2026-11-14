// tests/unit/data-strategy.test.js

// src/model/data/index.js reads AWS_REGION once, at require time, so each case resets the
// module registry rather than trying to change the choice after the fact. That is also the
// real behaviour: a running server cannot switch backends.
describe('data strategy selection', () => {
  const realEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...realEnv };
  });

  afterAll(() => {
    process.env = realEnv;
  });

  test('uses the in-memory strategy when no AWS_REGION is set', () => {
    delete process.env.AWS_REGION;
    expect(require('../../src/model/data')).toBe(require('../../src/model/data/memory'));
  });

  test('warns when falling back to the in-memory strategy', () => {
    delete process.env.AWS_REGION;
    const logger = require('../../src/logger');
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    require('../../src/model/data');

    // Silent fallback would look like data loss rather than a missing variable, so the
    // warning is load-bearing and is asserted on.
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('No AWS_REGION'));
    warn.mockRestore();
  });

  test('uses the AWS strategy when AWS_REGION is set', () => {
    process.env.AWS_REGION = 'us-east-2';
    expect(require('../../src/model/data')).toBe(require('../../src/model/data/aws'));
  });

  test('does not warn when AWS_REGION is set', () => {
    process.env.AWS_REGION = 'us-east-2';
    const logger = require('../../src/logger');
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => {});

    require('../../src/model/data');

    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
