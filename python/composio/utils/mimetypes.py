import typing as t
from pathlib import Path

from composio.utils._mime_tables import (
    DEFAULT_MIME_TYPE,
    EXTENSION_BY_MIME_TYPE,
    MIME_TYPE_BY_EXTENSION,
)

# Both tables live in test/fixtures/mime/contract.json, shared with the
# TypeScript SDK; _mime_tables.py is written from it.
_default = DEFAULT_MIME_TYPE
# Extension (lowercase, with leading dot) -> MIME type.
_types = {f".{extension}": mime for extension, mime in MIME_TYPE_BY_EXTENSION.items()}
# MIME type -> extension (no leading dot). Used when deriving filenames from
# content-type headers (e.g. for URLs without path segments).
_MIME_TO_EXT = EXTENSION_BY_MIME_TYPE


def guess(file: t.Union[str, Path]) -> str:
    return _types.get(Path(file).suffix.lower(), _default)


def get_extension_from_mime_type(mime_type: str) -> str:
    """Map MIME type to file extension (no leading dot).

    Used when deriving filenames from content-type headers
    (e.g. for URLs without path segments).
    """
    clean = mime_type.split(";")[0].lower().strip()
    if clean in _MIME_TO_EXT:
        return _MIME_TO_EXT[clean]
    parts = clean.split("/")
    if len(parts) == 2:
        subtype = parts[1].lower()
        if "+" in subtype:
            plus_parts = subtype.split("+")
            suffix = plus_parts[-1]
            known_prefixes = ("svg", "atom", "rss")
            if plus_parts[0] in known_prefixes:
                return plus_parts[0]
            structured_suffixes = ("json", "xml", "yaml", "zip", "gzip")
            if suffix in structured_suffixes:
                return suffix
            return suffix
        return subtype or "txt"
    return "bin"
