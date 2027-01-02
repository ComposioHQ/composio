import { format } from '@cfworker/json-schema';
import { ASSERTED_FORMATS } from './contract-constants';

type StringFormat = (typeof ASSERTED_FORMATS)[number];

// The contract owns these assertions (section 6), and the Python SDK implements
// the same ones in `schema_formats.py`. None of them may delegate to the
// interpreter, whose own definitions change between releases.

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:[zZ]|([+-])(\d{2}):(\d{2}))$/;
const DURATION =
  /^P(?:\d+W|(?:\d+Y(?:\d+M(?:\d+D)?)?|\d+M(?:\d+D)?|\d+D)(?:T(?:\d+H(?:\d+M(?:\d+S)?)?|\d+M(?:\d+S)?|\d+S))?|T(?:\d+H(?:\d+M(?:\d+S)?)?|\d+M(?:\d+S)?|\d+S))$/;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?:\.(?!$)|$)){4}$/;
const IPV6_GROUP = /^[\da-f]{1,4}$/i;
const HOST_LABEL = /^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i;
const EMAIL_ATOMS = /^[\w.!#$%&'*+/=?^`{|}~-]+$/;
const QUOTED_LOCAL_PART = /^"(?:[ !#-[\]-~]|\\[ -~])*"$/;
// RFC 3986 appendix A. Group 1 is a bracketed IPv6 host.
const URI =
  /^[a-z][a-z\d+.-]*:(?:\/\/(?:(?:[\w.~!$&'()*+,;=:-]|%[\da-f]{2})*@)?(?:\[(?:([\da-f:.]+)|v[\da-f]+\.[\w.~!$&'()*+,;=:-]+)\]|(?:[\w.~!$&'()*+,;=-]|%[\da-f]{2})*)(?::\d*)?(?:\/(?:[\w.~!$&'()*+,;=:@-]|%[\da-f]{2})*)*|\/?(?:(?:[\w.~!$&'()*+,;=:@-]|%[\da-f]{2})+(?:\/(?:[\w.~!$&'()*+,;=:@-]|%[\da-f]{2})*)*)?)(?:\?(?:[\w.~!$&'()*+,;=:@/?-]|%[\da-f]{2})*)?(?:#(?:[\w.~!$&'()*+,;=:@/?-]|%[\da-f]{2})*)?$/i;

const isLeapYear = (year: number): boolean =>
  year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

const date = (value: string): boolean => {
  const parts = DATE.exec(value);

  if (!parts) return false;

  const [year, month, day] = parts.slice(1).map(Number);
  const days = month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0);

  return day >= 1 && day <= days;
};

const time = (value: string): boolean => {
  const parts = TIME.exec(value);

  if (!parts) return false;

  const [hour, minute, second] = parts.slice(1, 4).map(Number);
  const offsetHour = Number(parts[5] ?? 0);
  const offsetMinute = Number(parts[6] ?? 0);

  if (hour > 23 || minute > 59 || second > 60 || offsetHour > 23 || offsetMinute > 59) return false;

  if (second < 60) return true;

  // A leap second exists only at 23:59:60 UTC.
  const offset = (parts[4] === '-' ? -1 : 1) * (offsetHour * 60 + offsetMinute);

  return (hour * 60 + minute - offset + 1440) % 1440 === 1439;
};

const ipv4 = (value: string): boolean => IPV4.test(value);

const ipv6 = (value: string): boolean => {
  const tail = value.slice(value.lastIndexOf(':') + 1);

  if (tail.includes('.') && !ipv4(tail)) return false;

  // An IPv4 tail fills two groups.
  const spelled = tail.includes('.') ? `${value.slice(0, -tail.length)}0:0` : value;
  const halves = spelled.split('::');
  const groups = halves.flatMap(half => (half === '' ? [] : half.split(':')));

  return (
    halves.length <= 2 &&
    groups.every(group => IPV6_GROUP.test(group)) &&
    (halves.length === 2 ? groups.length <= 7 : groups.length === 8)
  );
};

const labels = (value: string): boolean =>
  value.length <= 253 && value.split('.').every(label => HOST_LABEL.test(label));

const email = (value: string): boolean => {
  const at = value.lastIndexOf('@');
  const name = value.slice(0, Math.max(at, 0));
  const host = value.slice(at + 1);

  if (name === '' || name.length > 64 || host.length > 253) return false;

  const validName = name.startsWith('"')
    ? QUOTED_LOCAL_PART.test(name)
    : EMAIL_ATOMS.test(name) && name.split('.').every(atom => atom !== '');

  if (!validName) return false;

  if (!host.startsWith('[') || !host.endsWith(']')) return labels(host);

  const address = host.slice(1, -1);

  return /^ipv6:/i.test(address) ? ipv6(address.slice(5)) : ipv4(address);
};

const uri = (value: string): boolean => {
  const match = URI.exec(value);

  return match !== null && (match[1] === undefined || ipv6(match[1]));
};

export const jsonSchemaFormats: Readonly<Record<StringFormat, (value: string) => boolean>> = {
  email,
  hostname: value => labels(value.endsWith('.') ? value.slice(0, -1) : value),
  ip: value => ipv4(value) || ipv6(value),
  ipv4,
  ipv6,
  uri,
  uuid: value => UUID.test(value),
  'date-time': value =>
    (value[10] === 'T' || value[10] === 't') && date(value.slice(0, 10)) && time(value.slice(11)),
  time,
  date,
  duration: value => DURATION.test(value),
};

/** Every format outside the contract's list is an annotation. */
export const isAssertedFormat = (name: unknown): boolean =>
  typeof name === 'string' && Object.hasOwn(jsonSchemaFormats, name);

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
