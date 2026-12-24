import composio from '@composio/convex/convex.config';
import agent from '@convex-dev/agent/convex.config';
import { defineApp } from 'convex/server';

const app = defineApp();
app.use(agent);
app.use(composio);

export default app;
