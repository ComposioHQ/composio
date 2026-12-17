import { expect, test } from 'bun:test';
import { matchToolkitKeywords } from 'src/services/agent-hook-toolkit-cache';

test('matchToolkitKeywords returns every cached keyword the prompt names as a whole word', () => {
  expect(
    matchToolkitKeywords('Email the Gmail thread to #general on Slack', [
      'gmail',
      'mail',
      'notion',
      'slack',
    ])
  ).toEqual(['gmail', 'slack']);
});
