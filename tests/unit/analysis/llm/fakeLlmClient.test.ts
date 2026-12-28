import { AnalysisError } from '../../../../src/modules/analysis/analysis.types';
import { FakeLlmClient } from '../../../helpers/fakeLlmClient';

const request = { messages: [{ role: 'user' as const, content: 'hi' }], schema: {} };

describe('FakeLlmClient', () => {
  it('answers with an object as JSON text', async () => {
    const llm = FakeLlmClient.answering({ ok: true });
    await expect(llm.complete(request)).resolves.toBe('{"ok":true}');
  });

  it('answers with raw text as is, so tests can send broken JSON', async () => {
    const llm = new FakeLlmClient(['{"ok": tr']);
    await expect(llm.complete(request)).resolves.toBe('{"ok": tr');
  });

  it('fails with an AnalysisError of the given code', async () => {
    const llm = FakeLlmClient.failing('MODEL_UNAVAILABLE');
    await expect(llm.complete(request)).rejects.toMatchObject({
      name: 'AnalysisError',
      code: 'MODEL_UNAVAILABLE',
    });
  });

  it('plays its steps in order and repeats the last one', async () => {
    const llm = new FakeLlmClient([new AnalysisError('TIMEOUT', 'slow'), { ok: 1 }]);
    await expect(llm.complete(request)).rejects.toMatchObject({ code: 'TIMEOUT' });
    await expect(llm.complete(request)).resolves.toBe('{"ok":1}');
    await expect(llm.complete(request)).resolves.toBe('{"ok":1}');
  });

  it('records every request', async () => {
    const llm = FakeLlmClient.answering({});
    await llm.complete(request);
    await llm.complete(request);
    expect(llm.calls).toEqual([request, request]);
  });

  it('can wait before answering', async () => {
    jest.useFakeTimers();
    try {
      const llm = new FakeLlmClient([{ delayMs: 500, then: { ok: true } }]);
      let settled = false;
      const answer = llm.complete(request).then((v) => {
        settled = true;
        return v;
      });

      await jest.advanceTimersByTimeAsync(499);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await expect(answer).resolves.toBe('{"ok":true}');
    } finally {
      jest.useRealTimers();
    }
  });

  it('has a model name, like the real client', () => {
    expect(FakeLlmClient.answering({}).model).toBe('fake-model');
  });
});
