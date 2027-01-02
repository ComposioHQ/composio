import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ValidationError } from '../../src/errors/ValidationErrors';
import {
  ToolSchema,
  ToolExecuteParamsSchema,
  ToolExecuteResponseSchema,
} from '../../src/types/tool.types';
import {
  ToolRouterCreateSessionConfigSchema,
  ToolRouterUpdateSessionConfigSchema,
} from '../../src/types/toolRouter.types';
import { PatchConnectedAccountParamsSchema } from '../../src/types/connectedAccounts.types';
import { WebhookPayloadV1Schema } from '../../src/types/triggers.types';

describe('SDK validation', () => {
  it('keeps absent fields absent, including defaults inside partial objects', () => {
    expect(ToolSchema.parse({ slug: 'x', name: 'X' })).toStrictEqual({ slug: 'x', name: 'X' });
    expect(ToolRouterCreateSessionConfigSchema.parse({})).toStrictEqual({});
    const update = { sandbox: {} };

    expect(ToolRouterUpdateSessionConfigSchema.parse(update)).toStrictEqual(update);
  });

  it('keeps class fields in free-form tool and trigger data', () => {
    class Payload {
      message = 'hello';
    }
    const value = new Payload();
    const expected = { message: 'hello' };

    expect(ToolExecuteParamsSchema.shape.arguments.parse(value)).toStrictEqual(expected);
    expect(ToolExecuteResponseSchema.shape.data.parse(value)).toStrictEqual(expected);
    expect(WebhookPayloadV1Schema.shape.payload.parse(value)).toStrictEqual(expected);
  });

  it('exposes fields on refined objects and still checks the whole update', () => {
    expect(PatchConnectedAccountParamsSchema.shape.alias.parse('work')).toBe('work');
    expect(PatchConnectedAccountParamsSchema.safeParse({}).success).toBe(false);
  });

  it('preserves the message, cause and fixes for an invalid field', () => {
    const { error } = ToolSchema.safeParse({ slug: 42, name: 'X' });
    const validation = new ValidationError('Invalid tool', { cause: error });

    expect(error).toBeInstanceOf(z.ZodError);
    expect(validation.cause).toBe(error);
    expect(validation.code).toBe('TS-SDK::VALIDATION_ERROR');
    expect(validation.message).toBe(
      'Invalid tool: The slug should be a string, but you provided a number'
    );
    expect(validation.possibleFixes).toEqual([`[invalid_type] slug - ${error?.issues[0].message}`]);
  });
});
