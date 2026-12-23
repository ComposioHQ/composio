import * as z from 'zod/v4';

/** The model as the `ZodObject` a framework sees; fails the test for any other kind. */
export const objectModel = (model: unknown): z.ZodObject => {
  if (!(model instanceof z.ZodObject)) throw new TypeError('Expected a ZodObject.');

  return model;
};
