import { format } from '@cfworker/json-schema';
import { ASSERTED_FORMATS } from './contract-constants';

type StringFormat = (typeof ASSERTED_FORMATS)[number];

const original = { ...format };
const ipv4 = (value: string): boolean =>
  original.ipv4(value) && value.split('.').every(part => part.length === 1 || part[0] !== '0');
const ipv6 = (value: string): boolean =>
  original.ipv6(value) && (!value.includes('.') || ipv4(value.slice(value.lastIndexOf(':') + 1)));
const email = (value: string): boolean => {
  if (!original.email(value)) return false;

  const host = value.slice(value.lastIndexOf('@') + 1);

  if (!host.startsWith('[')) return true;

  const address = host.slice(1, -1);

  return /^ipv6:/i.test(address) ? ipv6(address.slice(5)) : ipv4(address);
};

export const jsonSchemaFormats: Readonly<Record<StringFormat, (value: string) => boolean>> = {
  email,
  hostname: value => original.hostname(value.endsWith('.') ? value.slice(0, -1) : value),
  ip: value => ipv4(value) || ipv6(value),
  ipv4,
  ipv6,
  uri: value => value.trim() === value && original.uri(value),
  uuid: original.uuid,
  'date-time': value => /^\d{4}-\d{2}-\d{2}[tT]/.test(value) && original['date-time'](value),
  time: original.time,
  date: original.date,
  duration: original.duration,
};

/** Installs deterministic assertions only for one synchronous interpreter call. */
export const withJsonSchemaFormats = <T>(run: () => T): T => {
  const saved = ASSERTED_FORMATS.map(name => [name, format[name]] as const);

  for (const name of ASSERTED_FORMATS) format[name] = jsonSchemaFormats[name];

  try {
    return run();
  } finally {
    for (const [name, assertion] of saved) {
      if (assertion === undefined) delete format[name];
      else format[name] = assertion;
    }
  }
};
