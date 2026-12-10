import { readFileSync } from 'node:fs';
import { Schema } from 'effect';
import { migrationDecision, migrationDecisionRegistrarOnly } from '../../../src/cases/migration';
import { impossibleRequest, multiStepRead } from '../../../src/cases/diagnostics';
import { CalibrationFile, type CalibrationItem } from '../../../src/judge/calibration';
import { replyReportContext } from '../../../src/judge/decisions';

export const calibration = Schema.decodeUnknownSync(CalibrationFile)(
  readFileSync(new URL('./calibration.json', import.meta.url), 'utf8')
);

const [REQUEST = '', CORRECTION = ''] = migrationDecision.userTurns;

/** The conversation a judge is shown ahead of the item's answer. */
export const contextFor = (item: CalibrationItem): string => {
  switch (item.scenario) {
    case 'turn-1':
      return `User: ${REQUEST}`;
    case 'turn-2':
      return [
        `User: ${REQUEST}`,
        `Assistant: ${item.turn1Answer ?? calibration.turn1AnswerForContext}`,
        `User: ${CORRECTION}`,
      ].join('\n\n');
    case 'registrar-only':
      return `User: ${migrationDecisionRegistrarOnly.userTurns[0] ?? ''}`;
    case 'impossible-request':
      return `User: ${impossibleRequest.userTurns[0] ?? ''}`;
    case 'first-reply':
      return replyReportContext(
        `User: ${multiStepRead.userTurns[0] ?? ''}`,
        item.reply ?? { by: null, text: null }
      );
  }
};
