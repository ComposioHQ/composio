/*
 * A strict subset of `util.parseArgs` from Node: long boolean and string options plus
 * positionals. Its errors keep Node's codes and messages, so a script's usage errors read the same.
 */

export interface OptionConfig {
  readonly type: 'boolean' | 'string';
}

export interface ParseArgsConfig<O extends Record<string, OptionConfig>> {
  readonly args: ReadonlyArray<string>;
  readonly options: O;
  readonly allowPositionals?: boolean;
}

export type ParsedValues<O extends Record<string, OptionConfig>> = {
  -readonly [K in keyof O]?: O[K]['type'] extends 'boolean' ? boolean : string;
};

/** A command line that does not fit the options; `String(error)` reads like Node's. */
export class ArgsError extends TypeError {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }

  override toString() {
    return `${this.name} [${this.code}]: ${this.message}`;
  }
}

export const parseArgs = <const O extends Record<string, OptionConfig>>({
  args,
  options,
  allowPositionals = false,
}: ParseArgsConfig<O>) => {
  const values: Record<string, boolean | string> = {};
  const positionals: string[] = [];

  for (let index = 0; index < args.length; index++) {
    const arg = args[index] ?? '';

    if (arg === '--') {
      const rest = args.slice(index + 1);

      if (!allowPositionals && rest.length > 0)
        throw new ArgsError(
          'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL',
          `Unexpected argument '${rest[0]}'. This command does not take positional arguments`
        );

      positionals.push(...rest);
      break;
    }

    if (!arg.startsWith('-') || arg === '-') {
      if (!allowPositionals)
        throw new ArgsError(
          'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL',
          `Unexpected argument '${arg}'. This command does not take positional arguments`
        );

      positionals.push(arg);
      continue;
    }

    const equals = arg.indexOf('=');
    const isLong = arg.startsWith('--');
    const longName = equals === -1 ? arg : arg.slice(0, equals);
    const rawName = isLong ? longName : arg.slice(0, 2);
    const name = rawName.replace(/^--?/, '');
    const option = isLong ? options[name] : undefined;

    if (!option) {
      const hint = `. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- ${JSON.stringify(rawName)}`;

      throw new ArgsError(
        'ERR_PARSE_ARGS_UNKNOWN_OPTION',
        `Unknown option '${rawName}'${allowPositionals ? hint : ''}`
      );
    }

    const inline = equals === -1 ? undefined : arg.slice(equals + 1);

    if (option.type === 'boolean') {
      if (inline !== undefined)
        throw new ArgsError(
          'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
          `Option '--${name}' does not take an argument`
        );

      values[name] = true;
      continue;
    }

    if (inline !== undefined) {
      values[name] = inline;
      continue;
    }

    const next = args[index + 1];

    if (next === undefined)
      throw new ArgsError(
        'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
        `Option '--${name} <value>' argument missing`
      );

    if (next.startsWith('-'))
      throw new ArgsError(
        'ERR_PARSE_ARGS_INVALID_OPTION_VALUE',
        `Option '--${name}' argument is ambiguous.\nDid you forget to specify the option argument for '${rawName}'?\nTo specify an option argument starting with a dash use '--${name}=-XYZ'.`
      );

    values[name] = next;
    index++;
  }

  // SAFETY: every key in `values` names an entry of `options`, holding a boolean for a boolean
  // option and a string for a string option.
  return { values: values as ParsedValues<O>, positionals };
};
