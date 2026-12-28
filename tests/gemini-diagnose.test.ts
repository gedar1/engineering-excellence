import { describe, expect, it } from 'vitest';
import { diagnoseGemini } from '../src/diagnostics/gemini-diagnose.js';

describe('Gemini diagnostic configuration', () => {
  it('reports a missing key without creating a client or making a request', async () => {
    const result = await diagnoseGemini({ GEMINI_MODEL: '' });

    expect(result).toEqual({
      result: 'error',
      model: 'gemini-2.5-flash',
      name: 'MissingApiKey',
      status: null,
    });
  });
});
