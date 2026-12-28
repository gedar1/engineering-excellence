import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

describe('configuration', () => {
  it('uses safe defaults', () => {
    expect(loadConfig({})).toEqual({
      databasePath: 'data/questions.sqlite',
      host: '0.0.0.0',
      port: 3000,
    });
  });

  it('loads supported values', () => {
    expect(
      loadConfig({
        DATABASE_PATH: 'data/test.sqlite',
        HOST: '127.0.0.1',
        PORT: '8080',
      }),
    ).toEqual({
      databasePath: 'data/test.sqlite',
      host: '127.0.0.1',
      port: 8080,
    });
  });

  it('loads the explicit Gemini provider without reading secrets for fake', () => {
    expect(
      loadConfig({
        MODEL_PROVIDER: 'gemini',
        GEMINI_MODEL: 'gemini-test',
      }),
    ).toEqual({
      databasePath: 'data/questions.sqlite',
      host: '0.0.0.0',
      port: 3000,
      modelProvider: 'gemini',
      geminiModel: 'gemini-test',
    });
    expect(
      loadConfig({ GEMINI_MODEL: 'ignored', MODEL_PROVIDER: 'fake' }),
    ).toEqual({
      databasePath: 'data/questions.sqlite',
      host: '0.0.0.0',
      port: 3000,
      modelProvider: 'fake',
    });
  });

  it.each([
    ['DATABASE_PATH', { DATABASE_PATH: '  ' }],
    ['HOST', { HOST: '' }],
    ['PORT', { PORT: 'not-a-port' }],
    ['PORT', { PORT: '0' }],
    ['PORT', { PORT: '65536' }],
  ])('rejects invalid %s without including its value', (name, environment) => {
    const invalidValue = Object.values(environment)[0] ?? '';
    let message = '';
    try {
      loadConfig(environment);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toBe(`Invalid configuration: ${name}`);
    if (invalidValue !== '') {
      expect(message).not.toContain(invalidValue);
    }
  });
});
