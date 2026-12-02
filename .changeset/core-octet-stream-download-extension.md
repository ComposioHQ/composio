---
'@composio/core': patch
'@composio/python-sdk': patch
---

Files the SDKs name from a MIME type now get the same extension in TypeScript and Python. A file served as `application/octet-stream` gets `.bin`, and a MIME type without a `/` (such as an empty string) also gets `.bin`.

- TypeScript: tool-output downloads and extensionless URL uploads use the exported `getExtensionFromMimeType`, the same map session file mounts use. They used to produce `.octet-stream` and `.txt` for those inputs.
- Python: an extensionless URL upload uses `get_extension_from_mime_type`, the same map session file mounts use. A generic binary type or a type missing from the table used to leave the generated name without an extension; it now gets `.bin` or the MIME subtype, as in TypeScript.
- Both: the subtype fallback keeps a subtype only when it looks like an extension: up to 16 lowercase letters, digits, or hyphens, starting with a letter or digit. Anything else, such as `application/vnd.custom` or a subtype with spaces or backslashes from an untrusted `Content-Type` header, gives `.bin`.
