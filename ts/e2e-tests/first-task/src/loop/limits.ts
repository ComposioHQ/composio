import { firstTaskConfig } from '../config';
import type { JourneyLimits } from '../core/agent-loop';

/** The loop's limits as `first-task.config.ts` budgets them. */
export const limitsFromConfig = (): JourneyLimits => ({
  maxModelCallsPerTurn: firstTaskConfig.budget.maxModelCallsPerTurn,
  cellWallTimeMs: firstTaskConfig.budget.cellWallTimeSeconds * 1000,
  maxCellCost: firstTaskConfig.budget.maxCellCost,
});
