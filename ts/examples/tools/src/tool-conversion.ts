import { Composio, jsonSchemaToZodSchema } from '@composio/core';
import { z } from 'zod/v4';

const composio = new Composio({
  apiKey: process.env.COMPOSIO_API_KEY,
});

const tool = await composio.tools.getRawComposioToolBySlug(
  'GOOGLESHEETS_SPREADSHEETS_VALUES_APPEND'
);
const inputParams = tool.inputParameters;
console.log(`---------- Original Input Parameters ----------`);
console.log(JSON.stringify(inputParams, null, 2));

const zodSchema = jsonSchemaToZodSchema(inputParams ?? {});
console.log(`---------- Zod Schema Parsed ----------`);
console.log(JSON.stringify(z.toJSONSchema(zodSchema, { target: 'draft-7', io: 'input' }), null, 2));
