"""Deterministic format assertions shared by Python schema conversion paths."""

from __future__ import annotations

import ipaddress
import re
import typing as t

_DATE = re.compile(r"([0-9]{4})-([0-9]{2})-([0-9]{2})")
_TIME = re.compile(
    r"([0-9]{2}):([0-9]{2}):([0-9]{2})(?:\.[0-9]+)?"
    r"(?:([zZ])|([+-])([0-9]{2}):([0-9]{2}))"
)
_UUID = re.compile(r"[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}")
_BASE64 = re.compile(r"(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?")
_DURATION = re.compile(
    r"P(?:[0-9]+W|(?:(?:[0-9]+Y(?:[0-9]+M(?:[0-9]+D)?)?"
    r"|[0-9]+M(?:[0-9]+D)?|[0-9]+D)"
    r"(?:T(?:[0-9]+H(?:[0-9]+M(?:[0-9]+S)?)?|[0-9]+M(?:[0-9]+S)?|[0-9]+S))?"
    r"|T(?:[0-9]+H(?:[0-9]+M(?:[0-9]+S)?)?|[0-9]+M(?:[0-9]+S)?|[0-9]+S)))"
)
_EMAIL_ATOM = frozenset(
    "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.!#$%&'*+/=?^_`{|}~-"
)
# RFC 3986 unreserved and sub-delims, for use inside a character class.
_URI_CHARS = r"A-Za-z0-9._~!$&'()*+,;=\-"
_SEGMENTS = rf"(?:/(?:[{_URI_CHARS}:@]|%[0-9A-Fa-f]{{2}})*)*"
# RFC 3986 appendix A. Group 1 is a bracketed IPv6 host.
_URI = re.compile(
    r"[A-Za-z][A-Za-z0-9+.-]*:"
    rf"(?://(?:(?:[{_URI_CHARS}:]|%[0-9A-Fa-f]{{2}})*@)?"
    rf"(?:\[(?:([0-9A-Fa-f:.]+)|[vV][0-9A-Fa-f]+\.[{_URI_CHARS}:]+)\]"
    rf"|(?:[{_URI_CHARS}]|%[0-9A-Fa-f]{{2}})*)(?::[0-9]*)?{_SEGMENTS}"
    rf"|/?(?:(?:[{_URI_CHARS}:@]|%[0-9A-Fa-f]{{2}})+{_SEGMENTS})?)"
    rf"(?:\?(?:[{_URI_CHARS}:@/?]|%[0-9A-Fa-f]{{2}})*)?"
    rf"(?:\#(?:[{_URI_CHARS}:@/?]|%[0-9A-Fa-f]{{2}})*)?"
)
_HOST_LABEL = re.compile(r"[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?")


def _date(value: str) -> bool:
    match = _DATE.fullmatch(value)
    if match is None:
        return False
    year, month, day = map(int, match.groups())
    leap = year % 4 == 0 and (year % 100 != 0 or year % 400 == 0)
    days = (0, 31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31)
    return 1 <= month <= 12 and 1 <= day <= days[month]


def _time(value: str) -> bool:
    match = _TIME.fullmatch(value)
    if match is None:
        return False
    hour, minute, second = map(int, match.groups()[:3])
    offset_hour = int(match[6] or 0)
    offset_minute = int(match[7] or 0)
    if (
        hour > 23
        or minute > 59
        or second > 60
        or offset_hour > 23
        or offset_minute > 59
    ):
        return False
    if second < 60:
        return True
    direction = -1 if match[5] == "-" else 1
    utc_minute = (
        hour * 60 + minute - direction * (offset_hour * 60 + offset_minute)
    ) % 1440
    return utc_minute == 1439


def _date_time(value: str) -> bool:
    return (
        len(value) > 10
        and value[10] in "Tt"
        and _date(value[:10])
        and _time(value[11:])
    )


def _ip(value: str, version: t.Optional[int] = None) -> bool:
    if "%" in value:
        return False
    try:
        address = ipaddress.ip_address(value)
    except ValueError:
        return False
    return version is None or address.version == version


def _hostname(value: str) -> bool:
    return len(value) <= 253 and all(
        _HOST_LABEL.fullmatch(label) is not None for label in value.split(".")
    )


def _email(value: str) -> bool:
    name, separator, host = value.rpartition("@")
    if not separator or not name or len(name) > 64 or len(host) > 253:
        return False
    if name.startswith('"'):
        if not name.endswith('"') or len(name) < 2:
            return False
        escaped = False
        for char in name[1:-1]:
            if not 32 <= ord(char) <= 126 or (char == '"' and not escaped):
                return False
            if char == "\\" and not escaped:
                escaped = True
            else:
                escaped = False
        if escaped:
            return False
    elif (
        any(char not in _EMAIL_ATOM for char in name)
        or name.startswith(".")
        or name.endswith(".")
        or ".." in name
    ):
        return False
    if host.startswith("[") and host.endswith("]"):
        literal = host[1:-1]
        return (
            _ip(literal[5:], 6)
            if literal.lower().startswith("ipv6:")
            else _ip(literal, 4)
        )
    return _hostname(host)


def _uri(value: str) -> bool:
    match = _URI.fullmatch(value)
    return match is not None and (match[1] is None or _ip(match[1], 6))


_FORMATS: t.Dict[str, t.Callable[[str], bool]] = {
    "date": _date,
    "time": _time,
    "date-time": _date_time,
    "duration": lambda value: _DURATION.fullmatch(value) is not None,
    "email": _email,
    "hostname": lambda value: _hostname(value[:-1] if value.endswith(".") else value),
    "ip": _ip,
    "ipv4": lambda value: _ip(value, 4),
    "ipv6": lambda value: _ip(value, 6),
    "uri": _uri,
    "uuid": lambda value: _UUID.fullmatch(value) is not None,
}
ASSERTED_STRING_FORMATS = frozenset(_FORMATS)


def matches_json_schema_format(name: t.Any, value: t.Any) -> bool:
    """Unknown formats remain annotations; known formats apply only to strings."""
    if not isinstance(name, str) or not isinstance(value, str):
        return True
    predicate = _FORMATS.get(name)
    return predicate is None or predicate(value)


def matches_json_schema_encoding(name: t.Any, value: t.Any) -> bool:
    """Only base64 is asserted; other encodings and nonstrings remain unchanged."""
    return (
        not isinstance(name, str)
        or name.lower() != "base64"
        or not isinstance(value, str)
        or _BASE64.fullmatch(value) is not None
    )
