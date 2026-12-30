import composio from '@composio/convex/convex.config';
import { defineApp } from 'convex/server';

const app = defineApp();
app.use(composio);

export default app;
