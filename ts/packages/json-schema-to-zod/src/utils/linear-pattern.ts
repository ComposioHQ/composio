import { RE2JS } from 're2js';
import { toUnicodePattern } from './unicode-pattern';
import {
  FALLBACK_MAX_INPUT_LENGTH,
  LARGE_QUANTIFIER_SPAN,
  MAX_FALLBACK_CHOICES,
  MAX_FALLBACK_DEGREE,
  MAX_FALLBACK_REPEAT_COUNT,
} from '../contract-constants';

/**
 * ECMAScript `\s`: the characters it matches, spelled for an RE2 class body.
 * RE2's own `\s` is ASCII-only, so both `\s` and `\S` are spelled out.
 */
const WHITESPACE =
  '\\t\\n\\x{B}\\f\\r\\x{20}\\x{A0}\\x{1680}\\x{2000}-\\x{200A}\\x{2028}\\x{2029}\\x{202F}\\x{205F}\\x{3000}\\x{FEFF}';
/** The complement of {@link WHITESPACE}, usable inside another class. */
const NON_WHITESPACE =
  '\\x{0}-\\x{8}\\x{E}-\\x{1F}\\x{21}-\\x{9F}\\x{A1}-\\x{167F}\\x{1681}-\\x{1FFF}\\x{200B}-\\x{2027}\\x{202A}-\\x{202E}\\x{2030}-\\x{205E}\\x{2060}-\\x{2FFF}\\x{3001}-\\x{FEFE}\\x{FF00}-\\x{10FFFF}';
const ANY_CHARACTER = '\\x{0}-\\x{10FFFF}';
/** ECMAScript `.` without the `s` flag excludes every line terminator, not just `\n`. */
const DOT = '[^\\n\\r\\x{2028}\\x{2029}]';
const SYNTAX_CHARACTERS = new Set('^$\\.*+?()[]{}|/-');
const CONTROL_ESCAPES = new Set('fnrtv');
const PASSTHROUGH_CLASS_ESCAPES = new Set('dDwW');

const codePoint = (code: number): string => `\\x{${code.toString(16).toUpperCase()}}`;

// Unicode PropertyValueAliases. RE2 uses short category names and long script names.
const aliases = (entries: string) => {
  const result = new Map<string, string>();

  for (const pair of entries.trim().split(/\s+/)) {
    const [alias, name] = pair.split(':');

    result.set(alias, name);
  }

  return result;
};
const categories = aliases(`
Cased_Letter:LC Close_Punctuation:Pe Combining_Mark:M Connector_Punctuation:Pc Control:Cc
Currency_Symbol:Sc Dash_Punctuation:Pd Decimal_Number:Nd Enclosing_Mark:Me Final_Punctuation:Pf
Format:Cf Initial_Punctuation:Pi Letter:L Letter_Number:Nl Line_Separator:Zl Lowercase_Letter:Ll
Mark:M Math_Symbol:Sm Modifier_Letter:Lm Modifier_Symbol:Sk Nonspacing_Mark:Mn Number:N
Open_Punctuation:Ps Other:C Other_Letter:Lo Other_Number:No Other_Punctuation:Po Other_Symbol:So
Paragraph_Separator:Zp Private_Use:Co Punctuation:P Separator:Z Space_Separator:Zs
Spacing_Mark:Mc Surrogate:Cs Symbol:S Titlecase_Letter:Lt Unassigned:Cn Uppercase_Letter:Lu
cntrl:Cc digit:Nd punct:P
`);
const scripts = aliases(`
Adlm:Adlam Aghb:Caucasian_Albanian Arab:Arabic Armi:Imperial_Aramaic Armn:Armenian Avst:Avestan
Bali:Balinese Bamu:Bamum Bass:Bassa_Vah Batk:Batak Beng:Bengali Berf:Beria_Erfe Bhks:Bhaiksuki
Bopo:Bopomofo Brah:Brahmi Brai:Braille Bugi:Buginese Buhd:Buhid Cakm:Chakma
Cans:Canadian_Aboriginal Cari:Carian Cher:Cherokee Chrs:Chorasmian Copt:Coptic Cpmn:Cypro_Minoan
Cprt:Cypriot Cyrl:Cyrillic Deva:Devanagari Diak:Dives_Akuru Dogr:Dogra Dsrt:Deseret
Dupl:Duployan Egyp:Egyptian_Hieroglyphs Elba:Elbasan Elym:Elymaic Ethi:Ethiopic Gara:Garay
Geor:Georgian Glag:Glagolitic Gong:Gunjala_Gondi Gonm:Masaram_Gondi Goth:Gothic Gran:Grantha
Grek:Greek Gujr:Gujarati Gukh:Gurung_Khema Guru:Gurmukhi Hang:Hangul Hani:Han Hano:Hanunoo
Hatr:Hatran Hebr:Hebrew Hira:Hiragana Hluw:Anatolian_Hieroglyphs Hmng:Pahawh_Hmong
Hmnp:Nyiakeng_Puachue_Hmong Hung:Old_Hungarian Ital:Old_Italic Java:Javanese Kali:Kayah_Li
Kana:Katakana Khar:Kharoshthi Khmr:Khmer Khoj:Khojki Kits:Khitan_Small_Script Knda:Kannada
Krai:Kirat_Rai Kthi:Kaithi Lana:Tai_Tham Laoo:Lao Latn:Latin Lepc:Lepcha Limb:Limbu
Lina:Linear_A Linb:Linear_B Lyci:Lycian Lydi:Lydian Mahj:Mahajani Maka:Makasar Mand:Mandaic
Mani:Manichaean Marc:Marchen Medf:Medefaidrin Mend:Mende_Kikakui Merc:Meroitic_Cursive
Mero:Meroitic_Hieroglyphs Mlym:Malayalam Mong:Mongolian Mroo:Mro Mtei:Meetei_Mayek Mult:Multani
Mymr:Myanmar Nagm:Nag_Mundari Nand:Nandinagari Narb:Old_North_Arabian Nbat:Nabataean Nkoo:Nko
Nshu:Nushu Ogam:Ogham Olck:Ol_Chiki Onao:Ol_Onal Orkh:Old_Turkic Orya:Oriya Osge:Osage
Osma:Osmanya Ougr:Old_Uyghur Palm:Palmyrene Pauc:Pau_Cin_Hau Perm:Old_Permic Phag:Phags_Pa
Phli:Inscriptional_Pahlavi Phlp:Psalter_Pahlavi Phnx:Phoenician Plrd:Miao
Prti:Inscriptional_Parthian Qaac:Coptic Qaai:Inherited Rjng:Rejang Rohg:Hanifi_Rohingya
Runr:Runic Samr:Samaritan Sarb:Old_South_Arabian Saur:Saurashtra Sgnw:SignWriting Shaw:Shavian
Shrd:Sharada Sidd:Siddham Sidt:Sidetic Sind:Khudawadi Sinh:Sinhala Sogd:Sogdian Sogo:Old_Sogdian
Sora:Sora_Sompeng Soyo:Soyombo Sund:Sundanese Sunu:Sunuwar Sylo:Syloti_Nagri Syrc:Syriac
Tagb:Tagbanwa Takr:Takri Tale:Tai_Le Talu:New_Tai_Lue Taml:Tamil Tang:Tangut Tavt:Tai_Viet
Tayo:Tai_Yo Telu:Telugu Tfng:Tifinagh Tglg:Tagalog Thaa:Thaana Tibt:Tibetan Tirh:Tirhuta
Tnsa:Tangsa Todr:Todhri Tols:Tolong_Siki Tutg:Tulu_Tigalari Ugar:Ugaritic Vaii:Vai Vith:Vithkuqi
Wara:Warang_Citi Wcho:Wancho Xpeo:Old_Persian Xsux:Cuneiform Yezi:Yezidi Yiii:Yi
Zanb:Zanabazar_Square Zinh:Inherited Zyyy:Common Zzzz:Unknown
`);

// Only the cased categories, U+0345 and U+00B5 fold across these sets.
const crossPropertyFolds = new Map(
  Object.entries({
    Lu: '\\p{Ll}\\p{Lt}',
    Ll: '\\p{Lu}\\p{Lt}\\p{Mn}',
    Lt: '\\p{Lu}\\p{Ll}',
    L: '\\p{M}',
    LC: '\\p{M}',
    M: '\\p{L}',
    Mn: '\\p{L}',
    Common: '\\x{B5}',
    Inherited: '\\x{345}',
    Greek: '\\x{345}\\x{B5}',
  })
);

/** The Unicode grammar folds the complement of a property under /iu.
 * RE2 complements the folded set instead. Include the cross-property folds.
 */
const propertyEscape = (
  pattern: string,
  index: number,
  inClass: boolean,
  ignoreCase: boolean
): [string, number] => {
  const end = pattern.indexOf('}', index);
  const property = pattern.slice(index + 3, end);
  const value = property.slice(property.lastIndexOf('=') + 1);
  const script = property.startsWith('sc=') || property.startsWith('Script=');
  const name = (script ? scripts : categories).get(value) ?? value;
  const kind = pattern[index + 1];

  let body = '\\' + kind + '{' + name + '}';

  if (ignoreCase && kind === 'P') {
    body += crossPropertyFolds.get(name) ?? '';
  }

  return [inClass ? body : '[' + body + ']', end + 1];
};

/**
 * Reads one escape at `pattern[index] === '\\'` that is valid in both a class
 * and the top level, returning its RE2 spelling and the index after it.
 */
const readEscape = (
  pattern: string,
  index: number,
  inClass: boolean,
  ignoreCase: boolean
): [string, number] | undefined => {
  const escaped = pattern[index + 1];

  if (escaped === 'p' || escaped === 'P')
    return propertyEscape(pattern, index, inClass, ignoreCase);

  if (PASSTHROUGH_CLASS_ESCAPES.has(escaped) || CONTROL_ESCAPES.has(escaped)) {
    return [`\\${escaped}`, index + 2];
  }

  if (escaped === 's') {
    return [inClass ? WHITESPACE : `[${WHITESPACE}]`, index + 2];
  }

  if (escaped === 'S') {
    return [inClass ? NON_WHITESPACE : `[^${WHITESPACE}]`, index + 2];
  }

  if (escaped === 'b' || escaped === 'B') {
    // Inside a class `\b` is a backspace; `\B` is not allowed there.
    return [inClass ? codePoint(8) : `\\${escaped}`, index + 2];
  }

  if (escaped === '0') {
    return [codePoint(0), index + 2];
  }

  if (escaped === 'c') {
    return [codePoint(pattern.charCodeAt(index + 2) % 32), index + 3];
  }

  if (escaped === 'x') {
    return [codePoint(parseInt(pattern.slice(index + 2, index + 4), 16)), index + 4];
  }

  if (escaped === 'u') {
    if (pattern[index + 2] === '{') {
      const end = pattern.indexOf('}', index + 3);

      return [codePoint(parseInt(pattern.slice(index + 3, end), 16)), end + 1];
    }

    const unit = parseInt(pattern.slice(index + 2, index + 6), 16);
    const low = /^\\u([Dd][C-Fc-f][0-9A-Fa-f]{2})/.exec(pattern.slice(index + 6));

    if (unit >= 0xd800 && unit <= 0xdbff && low) {
      // The Unicode grammar reads an escaped surrogate pair as one code point.
      const combined = (unit - 0xd800) * 0x400 + (parseInt(low[1], 16) - 0xdc00) + 0x10000;

      return [codePoint(combined), index + 12];
    }

    return [codePoint(unit), index + 6];
  }

  if (SYNTAX_CHARACTERS.has(escaped)) {
    return [`\\${escaped}`, index + 2];
  }

  // Backreferences have no linear-time implementation.
  return undefined;
};

/** Translates a class starting at `pattern[index] === '['`. */
const readClass = (
  pattern: string,
  index: number,
  ignoreCase: boolean
): [string, number] | undefined => {
  let cursor = index + 1;
  const negated = pattern[cursor] === '^';

  if (negated) {
    cursor++;
  }

  if (pattern[cursor] === ']') {
    // `[]` matches nothing and `[^]` matches everything; RE2 reads a leading
    // `]` as a literal instead.
    return [negated ? `[${ANY_CHARACTER}]` : `[^${ANY_CHARACTER}]`, cursor + 1];
  }

  let body = '';

  while (pattern[cursor] !== ']') {
    const char = pattern[cursor];

    if (char === '\\') {
      const escape = readEscape(pattern, cursor, true, ignoreCase);

      if (!escape) return undefined;

      const [spelled, next] = escape;

      body += spelled;
      cursor = next;
    } else {
      // `[` and `^` are literals here but could start a POSIX class or a
      // negation in RE2.
      body += char === '[' || char === '^' ? `\\${char}` : char;
      cursor += char.length;
    }
  }

  return [`[${negated ? '^' : ''}${body}]`, cursor + 1];
};

const LEADING_FLAG_GROUP = /^\(\?(i|s|is|si)\)/;

/**
 * Splits the one leading flag group contract v1 allows (`(?i)`, `(?s)`,
 * `(?is)` or `(?si)`) off a pattern, as native `RegExp` flags for the rest.
 * Any other inline flag syntax stays in `body`, where `RegExp` rejects it.
 */
export const splitFlagGroup = (pattern: string): { flags: string; body: string } => {
  const group = LEADING_FLAG_GROUP.exec(pattern);

  return group
    ? { flags: group[1], body: pattern.slice(group[0].length) }
    : { flags: '', body: pattern };
};

/**
 * Translates a pattern written in the ECMAScript Unicode (`u` flag) grammar
 * into RE2 syntax with the same meaning. The input must already compile with
 * the `u` flag. Returns `undefined` for constructs that need a backtracking
 * engine (lookaround, backreferences) or that RE2 spells differently. With
 * `dotAll`, `.` is left for RE2's `DOTALL` flag to widen.
 */
export const unicodePatternToRe2 = (
  pattern: string,
  dotAll = false,
  ignoreCase = false
): string | undefined => {
  if (!/\\|\[|\.|\(\?(?!:)/.test(pattern)) return pattern;

  let result = '';
  let index = 0;

  while (index < pattern.length) {
    const char = pattern[index];

    if (char === '\\') {
      const escape = readEscape(pattern, index, false, ignoreCase);

      if (!escape) return undefined;

      const [spelled, next] = escape;

      result += spelled;
      index = next;
    } else if (char === '[') {
      const characterClass = readClass(pattern, index, ignoreCase);

      if (!characterClass) return undefined;

      const [spelled, next] = characterClass;

      result += spelled;
      index = next;
    } else if (char === '.') {
      result += dotAll ? '.' : DOT;
      index++;
    } else if (char === '(' && pattern[index + 1] === '?') {
      if (pattern[index + 2] === ':') {
        result += '(?:';
        index += 3;
      } else if (pattern[index + 2] === '<' && !'=!'.includes(pattern[index + 3])) {
        // A named group keeps its number; the name is irrelevant to matching.
        result += '(';
        index = pattern.indexOf('>', index) + 1;
      } else {
        return undefined;
      }
    } else {
      result += char;
      index++;
    }
  }

  return result;
};

/**
 * Compiles a Unicode-grammar pattern for RE2JS, whose matching time is linear
 * in the input for every pattern. `flags` holds native `i` and `s` flags.
 * Returns `undefined` when RE2 cannot express the pattern.
 */
export const compileLinearPattern = (unicodePattern: string, flags = ''): RE2JS | undefined => {
  const dotAll = flags.includes('s');
  const re2 = unicodePatternToRe2(unicodePattern, dotAll, flags.includes('i'));

  if (re2 === undefined) {
    return undefined;
  }

  try {
    return RE2JS.compile(
      re2,
      (flags.includes('i') ? RE2JS.CASE_INSENSITIVE : 0) | (dotAll ? RE2JS.DOTALL : 0)
    );
  } catch {
    return undefined;
  }
};

/** A quantifier whose range (maximum minus minimum) exceeds this counts as unbounded. */
const LARGE_QUANTIFIER_RANGE = LARGE_QUANTIFIER_SPAN;
/** Bound on the product of the ranges of all small variable quantifiers. */
const MAX_SMALL_QUANTIFIER_PRODUCT = MAX_FALLBACK_CHOICES;
/** Bound on the polynomial degree of the backtracking search in the input length. */
const MAX_BACKTRACKING_DEGREE = MAX_FALLBACK_DEGREE;
const BRACE_QUANTIFIER = /^\{(\d+)(,(\d*))?\}/;

type Group = {
  lookaround: boolean;
  quantified: boolean;
  alternation: boolean;
  branches: number;
  behind: boolean;
  width: number;
  previousWidth?: number;
};

/**
 * Whether a pattern that RE2 cannot run (it needs lookaround or a
 * backreference) is still safe for the native backtracking engine on short
 * input. Deliberately conservative, since only such patterns reach it:
 *
 * - no backreferences;
 * - no quantified group that contains a quantifier or an alternation, the
 *   shapes behind exponential backtracking (`(a+)+`, `(a|a)*`);
 * - no lookaround nested in another lookaround;
 * - explicit repetition bounds are capped, including fixed assertions;
 * - the search is at most quadratic: one degree for an unanchored start, plus
 *   the number of unbounded quantifiers at the top level, plus the largest
 *   number inside a single lookaround (lookarounds are atomic, so they add
 *   rather than multiply);
 * - small variable quantifiers (`?`, `{1,3}`) and alternations multiply the
 *   work by a bounded constant (`(?:a|aa)(?:a|aa)...b` is exponential without
 *   any quantifier).
 * A leading anchor removes search work only without a top-level alternative.
 *
 * Callers still bound the input length, which keeps the quadratic case cheap.
 */
export const isSafeForBacktracking = (pattern: string): boolean => {
  const hasNamedGroup = /\(\?<(?![=!])/.test(pattern);

  const newGroup = (lookaround: boolean): Group => ({
    lookaround,
    quantified: false,
    alternation: false,
    branches: 1,
    behind: false,
    width: 0,
  });

  const stack: Group[] = [newGroup(false)];

  let topLevelLarge = 0;
  let lookaroundLarge = 0;
  let maxLookaroundLarge = 0;
  let smallProduct = 1;
  let lastAtomGroup: Group | undefined;
  let index = 0;

  const insideLookaround = () => stack.some(group => group.lookaround);

  const multiply = (factor: number): boolean => {
    smallProduct *= factor;
    return smallProduct <= MAX_SMALL_QUANTIFIER_PRODUCT;
  };

  for (
    let point = pattern.codePointAt(index);
    point !== undefined;
    point = pattern.codePointAt(index)
  ) {
    const char = pattern[index];
    const current = stack[stack.length - 1];

    let quantifierLength = 0;
    let range = 0;
    let minimum = 0;

    if (char === '*' || char === '+') {
      quantifierLength = 1;
      range = Infinity;
    } else if (char === '?') {
      quantifierLength = 1;
      range = 1;
    } else if (char === '{') {
      const brace = BRACE_QUANTIFIER.exec(pattern.slice(index));

      if (brace) {
        quantifierLength = brace[0].length;
        minimum = Number(brace[1]);
        const maximum = brace[2] === undefined ? minimum : Number(brace[3]);

        if (
          minimum > MAX_FALLBACK_REPEAT_COUNT ||
          (brace[3] !== '' && maximum > MAX_FALLBACK_REPEAT_COUNT)
        ) {
          return false;
        }

        if (brace[2] !== undefined) {
          range = brace[3] === '' ? Infinity : Number(brace[3]) - Number(brace[1]);
        }
      }
    }

    if (quantifierLength > 0) {
      if (lastAtomGroup && (lastAtomGroup.quantified || lastAtomGroup.alternation)) {
        return false;
      }

      if (range > LARGE_QUANTIFIER_RANGE) {
        if (insideLookaround()) {
          maxLookaroundLarge = Math.max(maxLookaroundLarge, ++lookaroundLarge);
        } else {
          topLevelLarge++;
        }
      } else if (range > 0 && !multiply(range + 1)) {
        return false;
      }

      // Python re requires a fixed-width lookbehind. Track widths in
      // Unicode code points, including groups and equal-width alternatives.
      current.width += range ? NaN : (minimum - 1) * (lastAtomGroup?.width ?? 1);
      current.quantified = true;
      index += quantifierLength;

      if (pattern[index] === '?') {
        index++;
      }

      lastAtomGroup = undefined;
      continue;
    }

    lastAtomGroup = undefined;

    if (char === '\\') {
      const escaped = pattern[index + 1];

      if (/^[1-9]$/.test(escaped) || (escaped === 'k' && hasNamedGroup)) {
        return false;
      }

      if (escaped !== 'b' && escaped !== 'B') current.width++;

      const longEscape =
        /^\\(?:[upP]\{[^}]+\}|u[Dd][89AaBb][\dA-Fa-f]{2}\\u[Dd][C-Fc-f][\dA-Fa-f]{2}|u.{4}|x..|c.)/s.exec(
          pattern.slice(index)
        );

      index += longEscape?.[0].length ?? 2;
    } else if (char === '[') {
      current.width++;
      index++;

      while (index < pattern.length && pattern[index] !== ']') {
        index += pattern[index] === '\\' ? 2 : 1;
      }

      index++;
    } else if (char === '(') {
      const lookaround =
        pattern[index + 1] === '?' &&
        ('=!'.includes(pattern[index + 2]) ||
          (pattern[index + 2] === '<' && '=!'.includes(pattern[index + 3])));

      if (lookaround) {
        if (insideLookaround()) {
          return false;
        }

        lookaroundLarge = 0;
      }

      const group = newGroup(lookaround);

      group.behind = lookaround && pattern[index + 2] === '<';
      stack.push(group);
      index++;

      if (pattern[index] === '?') {
        // Skip the group prefix so its `?` is not read as a quantifier.
        if (pattern[index + 1] !== '<') index += 2;
        else if (group.behind) index += 3;
        else index = pattern.indexOf('>', index) + 1;
      }
    } else if (char === ')') {
      const closed = current;

      stack.pop();

      if (!multiply(closed.branches)) {
        return false;
      }

      if (closed.previousWidth !== undefined && closed.width !== closed.previousWidth)
        closed.width = NaN;

      if (closed.behind && Number.isNaN(closed.width)) return false;

      const parent = stack[stack.length - 1];

      if (!closed.lookaround) parent.width += closed.width;

      parent.quantified ||= closed.quantified;
      parent.alternation ||= closed.alternation;
      lastAtomGroup = closed;
      index++;
    } else {
      if (char === '|') {
        current.alternation = true;
        current.branches++;
        current.previousWidth =
          (current.previousWidth ?? current.width) === current.width ? current.width : NaN;
        current.width = 0;
      } else if (char !== '^' && char !== '$') {
        current.width++;
      }

      index += point > 0xffff ? 2 : 1;
    }
  }

  if (!multiply(stack[0].branches)) {
    return false;
  }

  const unanchored = pattern.startsWith('^') && stack[0].branches === 1 ? 0 : 1;

  return unanchored + topLevelLarge + maxLookaroundLarge <= MAX_BACKTRACKING_DEGREE;
};

/**
 * Longest input the backtracking fallback runs on. Longer input is treated as
 * rejected. The schema must declare this limit before using a fallback.
 */
export const MAX_BACKTRACKING_INPUT_LENGTH = FALLBACK_MAX_INPUT_LENGTH;

/**
 * How a schema pattern is evaluated:
 *
 * - `linear`: RE2JS runs it, in time linear in the input.
 * - `backtracking`: the pattern needs lookaround, but passes
 *   {@link isSafeForBacktracking}; the native engine runs it on input up to
 *   {@link MAX_BACKTRACKING_INPUT_LENGTH} characters.
 */
export type PatternMatcher =
  | {
      readonly kind: 'linear';
      readonly regex: RE2JS;
      readonly unicode: string;
      readonly foldBoundaries: boolean;
    }
  | { readonly kind: 'backtracking'; readonly regex: RegExp };

/** Cache the translation and compiled program independently of the caller's
 * path, keyword and maxLength. Each caller still checks its own budget.
 */
const matchers = new Map<string, PatternMatcher>();

export const createPatternMatcher = (pattern: string): PatternMatcher | undefined => {
  const cached = matchers.get(pattern);

  if (cached) return cached;

  const { flags, body } = splitFlagGroup(pattern);
  const unicode = toUnicodePattern(body);

  if (unicode === undefined) return undefined;

  const linear = compileLinearPattern(unicode, flags);

  let matcher: PatternMatcher;

  if (linear) {
    matcher = {
      kind: 'linear',
      regex: linear,
      unicode,
      foldBoundaries: flags.includes('i') && /\\[bB]/.test(unicode),
    };
  } else {
    if (!isSafeForBacktracking(unicode)) return undefined;

    matcher = { kind: 'backtracking', regex: new RegExp(unicode, flags + 'u') };
  }

  if (matchers.size >= 256) {
    for (const oldest of matchers.keys()) {
      matchers.delete(oldest);
      break;
    }
  }

  matchers.set(pattern, matcher);
  return matcher;
};

// RE2's boundary assertion always sees ASCII. These are the only non-ASCII
// code points whose simple fold is an ASCII word character.
export const boundaryInput = (input: string) => input.replace(/K/g, 'k').replace(/ſ/g, 's');

/** Whether `input` satisfies the pattern behind `matcher`. */
export const patternMatches = (matcher: PatternMatcher, input: string): boolean => {
  switch (matcher.kind) {
    case 'linear':
      return matcher.regex.test(matcher.foldBoundaries ? boundaryInput(input) : input);
    case 'backtracking':
      let length = 0;

      for (const _character of input) {
        if (++length > MAX_BACKTRACKING_INPUT_LENGTH) return false;
      }

      matcher.regex.lastIndex = 0;
      return matcher.regex.test(input);
  }
};
