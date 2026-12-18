import { expect, test } from 'bun:test';
import { formatCheck } from 'src/commands/doctor/doctor.format';

test('a check prints without the control characters a hostile file name carries', () => {
  expect(
    formatCheck({
      id: 'hooks.claude.binary',
      status: 'fail',
      detail: 'The hooks run /opt/\u001b[31mhidden\u001b[0m/composio\u0007.',
      fix: 'composio setup hooks\u009b2J',
    })
  ).toBe(
    'hooks.claude.binary  The hooks run /opt/[31mhidden[0m/composio.\nFix: composio setup hooks2J'
  );
});
