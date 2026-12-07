import { cronJobs } from 'convex/server';
import { internal } from './_generated/api';

const crons = cronJobs();

crons.interval(
  'expire stale Composio connections',
  { minutes: 10 },
  internal.housekeeping.expireStaleConnections
);
crons.daily(
  'prune Composio trigger events',
  { hourUTC: 4, minuteUTC: 0 },
  internal.housekeeping.pruneTriggerEvents
);

export default crons;
