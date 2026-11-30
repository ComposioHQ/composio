import type { ZodBackend } from '../backend/types';
import type { JsonSchemaObject } from '../types';
import { extendSchemaWithMessage } from '../utils/extend-schema';

type DecimalInteger = {
  readonly integer: bigint;
  readonly scale: number;
};

const toDecimalInteger = (value: number): DecimalInteger | undefined => {
  if (!Number.isFinite(value)) return undefined;

  const negative = value < 0;
  const [coefficient, exponentText] = Math.abs(value).toString().toLowerCase().split('e');
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  const [whole, fraction = ''] = coefficient.split('.');
  let digits = `${whole}${fraction}`.replace(/^0+(?=\d)/, '');
  let scale = fraction.length - exponent;

  if (scale < 0) {
    digits += '0'.repeat(-scale);
    scale = 0;
  }

  const integer = BigInt(`${negative ? '-' : ''}${digits}`);
  return { integer, scale };
};

const isJsonMultipleOf = (value: number, multiple: number): boolean => {
  const dividend = toDecimalInteger(value);
  if (!dividend) return false;
  const divisor = toDecimalInteger(multiple)!;

  const scale = Math.max(dividend.scale, divisor.scale);
  const scaledDividend = dividend.integer * 10n ** BigInt(scale - dividend.scale);
  const scaledDivisor = divisor.integer * 10n ** BigInt(scale - divisor.scale);
  return scaledDividend % scaledDivisor === 0n;
};

export const parseNumber = <S>(
  jsonSchema: JsonSchemaObject & { type: 'number' | 'integer' },
  backend: ZodBackend<S>
): S => {
  let zodSchema = backend.number();

  if (jsonSchema.type === 'integer') {
    zodSchema = extendSchemaWithMessage(zodSchema, jsonSchema, 'type', (zs, _, errorMsg) =>
      backend.integer(zs, errorMsg)
    );
  }

  if (typeof jsonSchema.minimum === 'number') {
    zodSchema = extendSchemaWithMessage(zodSchema, jsonSchema, 'minimum', (zs, minimum, errorMsg) =>
      backend.bound(zs, 'gte', minimum, errorMsg)
    );
  }
  if (typeof jsonSchema.exclusiveMinimum === 'number') {
    zodSchema = extendSchemaWithMessage(
      zodSchema,
      jsonSchema,
      'exclusiveMinimum',
      (zs, exclusiveMinimum, errorMsg) =>
        backend.bound(zs, 'gt', exclusiveMinimum as number, errorMsg)
    );
  }

  if (typeof jsonSchema.maximum === 'number') {
    zodSchema = extendSchemaWithMessage(zodSchema, jsonSchema, 'maximum', (zs, maximum, errorMsg) =>
      backend.bound(zs, 'lte', maximum, errorMsg)
    );
  }
  if (typeof jsonSchema.exclusiveMaximum === 'number') {
    zodSchema = extendSchemaWithMessage(
      zodSchema,
      jsonSchema,
      'exclusiveMaximum',
      (zs, exclusiveMaximum, errorMsg) =>
        backend.bound(zs, 'lt', exclusiveMaximum as number, errorMsg)
    );
  }

  // Handle generic 'min' property as alias for 'minimum'
  if (typeof jsonSchema.multipleOf === 'number') {
    const errorMessage = (
      jsonSchema as JsonSchemaObject & { errorMessage?: Record<string, string> }
    ).errorMessage?.multipleOf;
    if (jsonSchema.multipleOf === 1) {
      return backend.integer(zodSchema, errorMessage);
    }
    return backend.refine<number>(
      zodSchema,
      value => isJsonMultipleOf(value, jsonSchema.multipleOf!),
      errorMessage ?? `Number must be a multiple of ${jsonSchema.multipleOf}`
    );
  }

  return zodSchema;
};
