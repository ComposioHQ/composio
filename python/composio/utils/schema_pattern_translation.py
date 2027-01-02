"""Translate ECMA-262 schema patterns to Rust regex and bounded Python re."""

from __future__ import annotations

import functools
import re
from dataclasses import dataclass, field

from pydantic_core import SchemaError, SchemaValidator

from composio.utils.schema_contract_constants import (
    LARGE_QUANTIFIER_SPAN,
    MAX_FALLBACK_CHOICES,
    MAX_FALLBACK_DEGREE,
    MAX_FALLBACK_REPEAT_COUNT,
)


class UnsupportedPattern(ValueError):
    """No portable spelling or matcher is available."""


class UnsupportedProperty(UnsupportedPattern):
    """The property has no allowed ECMA-262 spelling."""


def _aliases(entries: str) -> dict[str, str]:
    result = {}
    for pair in entries.split():
        alias, name = pair.split(":")
        result[alias] = result[name] = name
    return result


# Unicode PropertyValueAliases. Rust uses loose matching, but ECMA-262
# requires exact case, underscores and property names.
_CATEGORIES = _aliases("""
Cased_Letter:LC Close_Punctuation:Pe Combining_Mark:M Connector_Punctuation:Pc
Control:Cc Currency_Symbol:Sc Dash_Punctuation:Pd Decimal_Number:Nd Enclosing_Mark:Me
Final_Punctuation:Pf Format:Cf Initial_Punctuation:Pi Letter:L Letter_Number:Nl
Line_Separator:Zl Lowercase_Letter:Ll Mark:M Math_Symbol:Sm Modifier_Letter:Lm
Modifier_Symbol:Sk Nonspacing_Mark:Mn Number:N Open_Punctuation:Ps Other:C
Other_Letter:Lo Other_Number:No Other_Punctuation:Po Other_Symbol:So
Paragraph_Separator:Zp Private_Use:Co Punctuation:P Separator:Z Space_Separator:Zs
Spacing_Mark:Mc Surrogate:Cs Symbol:S Titlecase_Letter:Lt Unassigned:Cn
Uppercase_Letter:Lu cntrl:Cc digit:Nd punct:P
""")
_SCRIPTS = _aliases("""
Adlm:Adlam Aghb:Caucasian_Albanian Ahom:Ahom Arab:Arabic Armi:Imperial_Aramaic
Armn:Armenian Avst:Avestan Bali:Balinese Bamu:Bamum Bass:Bassa_Vah Batk:Batak
Beng:Bengali Bhks:Bhaiksuki Bopo:Bopomofo Brah:Brahmi Brai:Braille
Bugi:Buginese Buhd:Buhid Cakm:Chakma Cans:Canadian_Aboriginal Cari:Carian Cham:Cham
Cher:Cherokee Chrs:Chorasmian Copt:Coptic Cpmn:Cypro_Minoan Cprt:Cypriot Cyrl:Cyrillic
Deva:Devanagari Diak:Dives_Akuru Dogr:Dogra Dsrt:Deseret Dupl:Duployan
Egyp:Egyptian_Hieroglyphs Elba:Elbasan Elym:Elymaic Ethi:Ethiopic Gara:Garay
Geor:Georgian Glag:Glagolitic Gong:Gunjala_Gondi Gonm:Masaram_Gondi Goth:Gothic
Gran:Grantha Grek:Greek Gujr:Gujarati Gukh:Gurung_Khema Guru:Gurmukhi Hang:Hangul
Hani:Han Hano:Hanunoo Hatr:Hatran Hebr:Hebrew Hira:Hiragana Hluw:Anatolian_Hieroglyphs
Hmng:Pahawh_Hmong Hmnp:Nyiakeng_Puachue_Hmong Hung:Old_Hungarian Ital:Old_Italic
Java:Javanese Kali:Kayah_Li Kana:Katakana Kawi:Kawi Khar:Kharoshthi Khmr:Khmer
Khoj:Khojki Kits:Khitan_Small_Script Knda:Kannada Krai:Kirat_Rai Kthi:Kaithi
Lana:Tai_Tham Laoo:Lao Latn:Latin Lepc:Lepcha Limb:Limbu Lina:Linear_A Linb:Linear_B
Lisu:Lisu Lyci:Lycian Lydi:Lydian Mahj:Mahajani Maka:Makasar Mand:Mandaic
Mani:Manichaean Marc:Marchen Medf:Medefaidrin Mend:Mende_Kikakui Merc:Meroitic_Cursive
Mero:Meroitic_Hieroglyphs Mlym:Malayalam Modi:Modi Mong:Mongolian Mroo:Mro
Mtei:Meetei_Mayek Mult:Multani Mymr:Myanmar Nagm:Nag_Mundari Nand:Nandinagari
Narb:Old_North_Arabian Nbat:Nabataean Newa:Newa Nkoo:Nko Nshu:Nushu Ogam:Ogham
Olck:Ol_Chiki Onao:Ol_Onal Orkh:Old_Turkic Orya:Oriya Osge:Osage Osma:Osmanya
Ougr:Old_Uyghur Palm:Palmyrene Pauc:Pau_Cin_Hau Perm:Old_Permic Phag:Phags_Pa
Phli:Inscriptional_Pahlavi Phlp:Psalter_Pahlavi Phnx:Phoenician Plrd:Miao
Prti:Inscriptional_Parthian Qaac:Coptic Qaai:Inherited Rjng:Rejang Rohg:Hanifi_Rohingya
Runr:Runic Samr:Samaritan Sarb:Old_South_Arabian Saur:Saurashtra Sgnw:SignWriting
Shaw:Shavian Shrd:Sharada Sidd:Siddham Sind:Khudawadi Sinh:Sinhala
Sogd:Sogdian Sogo:Old_Sogdian Sora:Sora_Sompeng Soyo:Soyombo Sund:Sundanese Sunu:Sunuwar
Sylo:Syloti_Nagri Syrc:Syriac Tagb:Tagbanwa Takr:Takri Tale:Tai_Le Talu:New_Tai_Lue
Taml:Tamil Tang:Tangut Tavt:Tai_Viet Telu:Telugu Tfng:Tifinagh Tglg:Tagalog
Thaa:Thaana Thai:Thai Tibt:Tibetan Tirh:Tirhuta Tnsa:Tangsa Todr:Todhri
Toto:Toto Tutg:Tulu_Tigalari Ugar:Ugaritic Vaii:Vai Vith:Vithkuqi Wara:Warang_Citi
Wcho:Wancho Xpeo:Old_Persian Xsux:Cuneiform Yezi:Yezidi Yiii:Yi Zanb:Zanabazar_Square
Zinh:Inherited Zyyy:Common Zzzz:Unknown
""")
# The Unicode grammar folds the complement of a property under /iu.
# Rust complements the folded set. Restore the cross-property folds.
_CROSS_FOLDS = {
    "Lu": r"\p{Ll}\p{Lt}",
    "Ll": r"\p{Lu}\p{Lt}\p{Mn}",
    "Lt": r"\p{Lu}\p{Ll}",
    "L": r"\p{M}",
    "LC": r"\p{M}",
    "M": r"\p{L}",
    "Mn": r"\p{L}",
    "Common": r"\xB5",
    "Inherited": r"\u0345",
    "Greek": r"\u0345\xB5",
}

_ANY = r"\x00-\U0010ffff"
_CLASSES = {
    "d": "0-9",
    "D": r"\x00-\x2f\x3a-\U0010ffff",
    "w": "A-Za-z0-9_",
    "W": r"\x00-\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\U0010ffff",
    "s": r"\t-\r\x20\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff",
    "S": (
        r"\x00-\x08\x0e-\x1f\x21-\x9f\xa1-\u167f\u1681-\u1fff"
        r"\u200b-\u2027\u202a-\u202e\u2030-\u205e\u2060-\u2fff"
        r"\u3001-\ufefe\uff00-\U0010ffff"
    ),
}
# The two non-ASCII characters that fold to ASCII word characters.
_FOLDED_NONWORD = (
    r"\x00-\x2f\x3a-\x40\x5b-\x5e\x60\x7b-\u017e\u0180-\u2129\u212b-\U0010ffff"
)
_FLAGS = re.compile(r"^\(\?(i|s|is|si)\)")
_PROPERTY = re.compile(r"\{(?:(gc|General_Category|sc|Script)=)?([A-Za-z_]+)\}")
_QUANTIFIER = re.compile(r"\{([0-9]+)(,([0-9]*))?\}")
_LITERAL = re.compile(r"[^\\.\[\]{}()^$*+?|]+")
_GROUP = re.compile(r"\((?:\?(?::|<?[=!]|<([^>]+)>))?")
_ESCAPE = re.compile(r"u\{([a-fA-F0-9]+)\}|u([a-fA-F0-9]{4})|x([a-fA-F0-9]{2})")
_LOW = re.compile(r"\\u([dD][c-fC-F][a-fA-F0-9]{2})")
_DIGITS = re.compile("[0-9]+")
_OCTAL = re.compile("[0-3][0-7]{0,2}|[4-7][0-7]?")
_CONTROLS = dict(zip("bfnrtv", "\b\f\n\r\t\v"))


def _literal(char: str) -> str:
    # Hex also protects literal class operators (&&, ~~ and nested sets).
    return rf"\U{ord(char):08x}"


@functools.lru_cache(maxsize=1)
def _scalar_blocks() -> list[str]:
    # Only needed by the bounded fallback. Keep blocks small so bisecting
    # mixed ranges never copies the entire Unicode alphabet.
    return [
        "".join(map(chr, range(start, start + 2048)))
        for start in range(0, 0x110000, 2048)
        if start != 0xD800
    ]


@functools.lru_cache(maxsize=128)
def _class_ranges(body: str, flags: str) -> str:
    """Materialize a Rust set for re, which lacks properties and folds
    dotted and dotless I into ASCII i. Only mixed blocks need subdivision.
    """
    inside = SchemaValidator({"type": "str", "pattern": f"{flags}[{body}]"})
    outside = SchemaValidator({"type": "str", "pattern": f"{flags}[^{body}]"})
    ranges: list[tuple[int, int]] = []

    def collect(block: str) -> None:
        if not inside.isinstance_python(block):
            return
        if outside.isinstance_python(block):
            mid = len(block) // 2
            collect(block[:mid])
            collect(block[mid:])
        else:
            start = ord(block[0])
            if ranges and ranges[-1][1] + 1 == start:
                start = ranges.pop()[0]
            ranges.append((start, ord(block[-1])))

    for block in _scalar_blocks():
        collect(block)
    return "".join(_literal(chr(lo)) + "-" + _literal(chr(hi)) for lo, hi in ranges)


@dataclass(frozen=True)
class ClassRun:
    atom: str
    minimum: int
    start: bool
    end: bool


@dataclass(frozen=True)
class Translation:
    source: str
    safe: bool
    minimum: int | None
    maximum: int | None
    run: ClassRun | None


@dataclass
class _Group:
    assertion: bool = False
    behind: bool = False
    branches: int = 1
    variable: bool = False
    repeat: int = 1
    names: set[str] = field(default_factory=set)
    previous_names: set[str] = field(default_factory=set)


class _Translator:
    def __init__(self, pattern: str, fallback: bool) -> None:
        flags = _FLAGS.match(pattern)
        self.flags = flags[1] if flags else ""
        self.pattern = pattern[len(flags[0]) :] if flags else pattern
        self.fallback = fallback
        self.i = 0
        self.stack = [_Group()]
        self.has_names = False
        self.captures = 0
        self.reference: int | None = None
        self.named_reference = False
        self.large = self.inside = self.max_inside = 0
        self.in_assertion = False
        self.choices = 1
        self.safe = True

    def property(self, kind: str) -> str:
        match = _PROPERTY.match(self.pattern, self.i)
        if not match:
            raise UnsupportedProperty
        self.i = match.end()
        script = match[1] in ("sc", "Script")
        name = (_SCRIPTS if script else _CATEGORIES).get(match[2])
        if not name:
            raise UnsupportedProperty
        if name == "Cs":
            # Rust strings contain Unicode scalars only.
            return _ANY if kind == "P" else ""
        if name == "Unknown":
            body = r"\p{Cn}\p{Co}"
        else:
            body = "\\p{" + ("sc=" if script else "gc=") + name + "}"
        if kind == "P":
            body = f"[{_ANY}--[{body}]]"
            if "i" in self.flags:
                body += _CROSS_FOLDS.get(name, "")
        return body

    def escape(self, in_class: bool) -> tuple[str, bool]:
        """Return the spelling and whether this is a set, never a range endpoint."""
        s = self.pattern
        if self.i == len(s):
            raise UnsupportedPattern
        c = s[self.i]
        self.i += 1
        if c in "pP":
            return self.property(c), True
        if c in _CLASSES:
            if c == "W" and "i" in self.flags:
                return _FOLDED_NONWORD, True
            return _CLASSES[c], True
        if c in "bB" and not in_class:
            if self.fallback:
                # Before 3.14 Python's \B misses the empty string.
                return (r"(?a:\b)" if c == "b" else r"(?a:(?:\B|\A\Z))"), False
            return f"(?-u:\\{c})", False
        if c == "c":
            letter = s[self.i : self.i + 1]
            if letter.isascii() and (
                letter.isalpha() or (in_class and (letter.isdigit() or letter == "_"))
            ):
                self.i += 1
                return _literal(chr(ord(letter) % 32)), False
            self.i -= 1
            return _literal("\\"), False
        if c in "xu" and (point := _ESCAPE.match(s, self.i - 1)):
            code = int(point[1] or point[2] or point[3], 16)
            if code <= 0x10FFFF:
                self.i = point.end()
                if (
                    point[2]
                    and 0xD800 <= code <= 0xDBFF
                    and (low := _LOW.match(s, self.i))
                ):
                    self.i = low.end()
                    code = 0x10000 + ((code - 0xD800) << 10) + int(low[1], 16) - 0xDC00
                return _literal(chr(code)), False
        if "0" <= c <= "9":
            if c != "0" and not in_class:
                # A decimal escape is a backreference if any capture (including
                # a forward declaration) has that number.
                digits = _DIGITS.match(s, self.i - 1)
                assert digits
                self.reference = min(self.reference or int(digits[0]), int(digits[0]))
            if octal := _OCTAL.match(s, self.i - 1):
                self.i = octal.end()
                return _literal(chr(int(octal[0], 8))), False
        if c == "k" and not in_class:
            self.named_reference = True
        return _literal(_CONTROLS.get(c, c)), False

    def bracket(self, body: str, negated: bool = False) -> str:
        if (
            self.fallback
            and body
            and ("i" in self.flags or "\\p" in body or "[" in body)
        ):
            body = _class_ranges(body, "(?i)" if "i" in self.flags else "")
        if not body:
            body = _ANY
            negated = not negated
        result = "[" + ("^" if negated else "") + body + "]"
        return f"(?-i:{result})" if self.fallback and "i" in self.flags else result

    def fold_literal(self, c: str) -> str:
        if not self.fallback:
            return _literal(c)
        # Python IGNORECASE also equates U+0130 and U+0131 with ASCII i.
        if c in "iI":
            return "(?-i:[iI])"
        if c in "İı":
            return f"(?-i:{c})"
        return _literal(c)

    def character_class(self) -> str:
        s = self.pattern
        negated = s.startswith("^", self.i)
        self.i += int(negated)
        body = []
        previous_set = False
        while self.i < len(s):
            c = s[self.i]
            self.i += 1
            if c == "]":
                return self.bracket("".join(body), negated)
            if c == "\\":
                text, previous_set = self.escape(True)
            else:
                # Annex B treats a dash next to a class escape as a literal.
                next_set = (
                    s.startswith("\\", self.i)
                    and s[self.i + 1 : self.i + 2] in "dDwWsSpP"
                )
                text = (
                    "-"
                    if c == "-" and body and not (previous_set or next_set)
                    else _literal(c)
                )
                previous_set = False
            if text == "-" and body and body[-1] == "-":
                # A second dash is a range endpoint, never set subtraction.
                text = _literal("-")
            body.append(text)
        raise UnsupportedPattern

    @staticmethod
    def name_escape(match: re.Match[str]) -> str:
        value = int(match[1] or match[2], 16)
        if value > 0x10FFFF:
            raise UnsupportedPattern
        return chr(value)

    def open(self) -> str:
        group = _GROUP.match(self.pattern, self.i - 1)
        assert group
        self.i = group.end()
        if self.pattern.startswith("?", self.i):
            raise UnsupportedPattern
        prefix = group[0]
        if name := group[1]:
            name = re.sub(
                r"\\u(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]{4}))",
                self.name_escape,
                name,
            )
            if not name.replace("$", "_").isidentifier() or any(
                name in scope.names for scope in self.stack
            ):
                raise UnsupportedPattern
            self.has_names = True
            self.stack[-1].names.add(name)
            prefix = "("
        if prefix == "(":
            self.captures += 1
        assertion = prefix not in ("(", "(?:")
        if assertion:
            self.safe &= not self.in_assertion
            self.in_assertion = True
            self.inside = 0
        self.stack.append(_Group(assertion, prefix.startswith("(?<")))
        return prefix

    def quantify(self, minimum: int, maximum: int | None, child: _Group | None) -> None:
        # RE2 bounds the product of nested counted repetitions at 1000.
        repeat = (maximum if maximum is not None else minimum) * (
            child.repeat if child else 1
        )
        if repeat > 1000 or (maximum is not None and maximum < minimum):
            raise UnsupportedPattern
        group = self.stack[-1]
        group.repeat = max(group.repeat, repeat)
        group.variable = True
        if child and child.variable:
            self.safe = False
        if max(minimum, maximum or 0) > MAX_FALLBACK_REPEAT_COUNT:
            self.safe = False
        if maximum is None or maximum - minimum > LARGE_QUANTIFIER_SPAN:
            if self.in_assertion:
                self.inside += 1
                self.max_inside = max(self.max_inside, self.inside)
            else:
                self.large += 1
        else:
            self.choices *= maximum - minimum + 1

    def translate(self) -> Translation:
        s = self.pattern
        out = []
        minimum = maximum = run = None
        flags = "(?i)" if "i" in self.flags else ""
        is_set = False
        atom = False
        child = None
        while self.i < len(s):
            c = s[self.i]
            self.i += 1
            count = _QUANTIFIER.match(s, self.i - 1) if c == "{" else None
            if count or c in "*+?":
                if not atom:
                    raise UnsupportedPattern
                if count:
                    low = int(count[1])
                    high = low if not count[2] else int(count[3]) if count[3] else None
                    self.i = count.end()
                    c = count[0]
                else:
                    low, high = int(c == "+"), 1 if c == "?" else None
                self.quantify(low, high, child)
                if s.startswith("?", self.i):
                    c += "?"
                    self.i += 1
                # Repeating a Unicode class can exhaust Rust's compiled size
                # budget. With anchors and literal affixes, the string length
                # determines its repetition count exactly.
                if count and not self.fallback and is_set:
                    prefix = "".join(out[:-1])
                    suffix = s[self.i :]
                    if (
                        prefix.startswith("^")
                        and suffix.endswith("$")
                        and not re.search(
                            r"[\\.\[\]{}()^$*+?|]", prefix[1:] + suffix[:-1]
                        )
                    ):
                        fixed = len(prefix) + len(suffix) - 2
                        minimum = low + fixed
                        maximum = high + fixed if high is not None else None
                        c = "*"
                    elif prefix in ("", "^") and suffix in ("", "$"):
                        # A partial match of this single atom needs only
                        # the minimum run, even for an open upper bound.
                        run = ClassRun(
                            flags + out[-1], low, prefix == "^", suffix == "$"
                        )
                        c = "{" + str(low) + "}"
                atom = False
                out.append(c)
                continue
            child = None
            atom = True
            is_set = c in "[."
            if c == "\\":
                atom = s[self.i : self.i + 1] not in ("b", "B")
                c, is_set = self.escape(False)
                if is_set:
                    c = self.bracket(c)
                elif "i" in self.flags and c.startswith("\\U"):
                    c = self.fold_literal(chr(int(c[2:], 16)))
            elif c == "[":
                c = self.character_class()
            elif c == ".":
                c = self.bracket(_ANY) if "s" in self.flags else r"[^\n\r\u2028\u2029]"
            elif c in "{}]":
                c = _literal(c)
            elif c == "(":
                c = self.open()
                atom = False
            elif c == ")":
                if len(self.stack) == 1:
                    raise UnsupportedPattern
                child = self.stack.pop()
                self.choices *= child.branches
                parent = self.stack[-1]
                parent.names.update(child.names, child.previous_names)
                parent.variable |= child.variable
                parent.repeat = max(parent.repeat, child.repeat)
                if child.assertion:
                    self.in_assertion = False
                    atom = not child.behind
            elif c == "|":
                # Duplicate group names are legal in disjoint alternatives.
                scope = self.stack[-1]
                scope.previous_names.update(scope.names)
                scope.names.clear()
                scope.branches += 1
                scope.variable = True
                atom = False
            elif c in "^$":
                atom = False
                if c == "$" and self.fallback:
                    c = r"\Z"
            else:
                literal = _LITERAL.match(s, self.i - 1)
                assert literal
                c = literal[0]
                if "i" in self.flags and (self.fallback or not c.isascii()):
                    c = "".join(map(self.fold_literal, c))
                self.i = literal.end()
            out.append(c)
        if (
            len(self.stack) != 1
            or (self.reference and self.reference <= self.captures)
            or (self.named_reference and self.has_names)
        ):
            raise UnsupportedPattern
        branches = self.stack[0].branches
        degree = (
            self.large + self.max_inside + int(not s.startswith("^") or branches > 1)
        )
        self.safe &= (
            degree <= MAX_FALLBACK_DEGREE
            and self.choices * branches <= MAX_FALLBACK_CHOICES
        )
        return Translation(flags + "".join(out), self.safe, minimum, maximum, run)


@functools.lru_cache(maxsize=1024)
def translate(pattern: str, *, fallback: bool = False) -> Translation:
    translator = _Translator(pattern, fallback)
    try:
        return translator.translate()
    except SchemaError as exc:
        raise UnsupportedPattern from exc
