import { expect, test } from 'bun:test';
import { capturedAnswerOf } from '../src/llm/wire-capture';
import { PLACEHOLDERS } from '../src/llm/normalize';

const frame = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });

test('a macOS /private prefix split from the root placeholder across two frames is dropped', () => {
  const answer = capturedAnswerOf('gemini-generate-content', [
    frame('Saved to /private'),
    frame(PLACEHOLDERS.variantRoot + '/work/report.md'),
  ]);

  expect(answer?.text).toBe('Saved to ' + PLACEHOLDERS.variantRoot + '/work/report.md');
});
