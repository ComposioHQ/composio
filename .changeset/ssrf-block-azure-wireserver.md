---
'@composio/core': patch
'@composio/slim': patch
'@composio/python-sdk': patch
---

Block the Azure WireServer address `168.63.129.16` (including its IPv4-mapped IPv6 forms) in the SSRF guard used for file URL fetches.
