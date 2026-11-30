#!/usr/bin/env python3
"""List every Browser Use reference in a repository.

Standard library only. Scans code, config and docs (README, AGENTS.md, CLAUDE.md, .env.example)
by default. Usage:

    python3 scan_browser_use.py <repo>            # print a Markdown report
    python3 scan_browser_use.py <repo> --json     # print JSON
    python3 scan_browser_use.py <repo> --check    # exit 1 if anything is left
    python3 scan_browser_use.py <repo> --exclude "vendor/*" --check

Adapted from the scanner in Composio's migrate-browser-use-to-composio skill.
"""
from __future__ import annotations

import argparse
import fnmatch
import json
import os
import re
import sys

SKIP_DIRS = {".git", "node_modules", ".venv", "venv", "env", "dist", "build", "__pycache__",
             ".next", ".nuxt", "vendor", "target", ".tox", ".pytest_cache", ".mypy_cache"}
SUFFIXES = {".py", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".go", ".rb", ".java", ".kt",
            ".sh", ".bash", ".json", ".yaml", ".yml", ".toml", ".md", ".mdx", ".rst", ".txt",
            ".html", ".vue", ".svelte"}
NAMES = {".env.example", ".env.sample", "Dockerfile", "Procfile"}
MAX_BYTES = 1024 * 1024

# (style, what it usually is, pattern)
RULES = [
    ("composio", "Composio Browser Use tool", r"\bBROWSER_USE_[A-Z_]+\b"),
    ("composio", "Composio legacy browser tool", r"\bBROWSER_TOOL_[A-Z_]+\b"),
    ("composio", "Composio toolkit name", r"""["']browser_use["']|["']browser_tool["']"""),
    ("cloud", "Browser Use Cloud API", r"api\.browser-use\.com"),
    ("cloud", "Browser Use Cloud SDK", r"\bbrowser_use_sdk\b|browser-use-sdk|AsyncBrowserUse|\bBrowserUse\s*\("),
    ("cloud", "Browser Use API key", r"\bBROWSER_USE_API_KEY\b"),
    ("library", "open-source browser-use library", r"^\s*(from\s+browser_use\b|import\s+browser_use\b)"),
    ("library", "browser-use dependency", r"""(?<![\w@/.-])browser-use(?![\w/.-])"""),
    ("mcp", "Browser Use MCP / pi / n8n", r"browser-use\s+--cli-mcp|@browser_use/pi|n8n-nodes-browser-use"),
    ("cdp", "CDP screencast or input", r"Page\.startScreencast|Input\.dispatch(Mouse|Key)Event|/json/list"),
    ("cdp", "CDP connection", r"\bconnect_over_cdp\b|\bconnectOverCDP\b|\bcdp_?[uU]rl\b"),
    ("fields", "Browser Use run field", r"\blive_view_url\b|\bkeep_alive\b|\bmax_cost_usd\b"),
]
COMPILED = [(s, d, re.compile(p, re.M)) for s, d, p in RULES]
DOC_SUFFIXES = {".md", ".mdx", ".rst", ".txt", ".html"}
DOC_RULE = ("docs", "Browser Use named in docs or UI text", re.compile(r"\bBrowser[ -]Use\b"))


def wanted(path: str) -> bool:
    base = os.path.basename(path)
    return base in NAMES or os.path.splitext(base)[1].lower() in SUFFIXES or base.upper().startswith("README")


SELF_DIR = os.path.dirname(os.path.realpath(__file__))


def scan(repo: str, excludes: list[str]) -> list[dict]:
    found = []
    for root, dirs, files in os.walk(repo):
        # Skip dependency folders and any installed migrate-browser-use-* skill (including this one).
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS and d != ".browser-use-migration"
                   and not d.startswith("migrate-browser-use-to-")
                   and os.path.realpath(os.path.join(root, d)) != SELF_DIR]
        for name in files:
            full = os.path.join(root, name)
            rel = os.path.relpath(full, repo)
            if (not wanted(full) or name.startswith("browser-use-inventory")
                    or any(fnmatch.fnmatch(rel, g) for g in excludes)):
                continue
            try:
                if os.path.getsize(full) > MAX_BYTES:
                    continue
                with open(full, encoding="utf-8", errors="ignore") as fh:
                    lines = fh.read().splitlines()
            except OSError:
                continue
            for no, line in enumerate(lines, 1):
                rules = COMPILED + ([DOC_RULE] if os.path.splitext(name)[1].lower() in DOC_SUFFIXES else [])
                for style, desc, rx in rules:
                    if rx.search(line):
                        found.append({"file": rel, "line": no, "style": style, "what": desc,
                                      "text": line.strip()[:160]})
                        break
    return found


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("repo")
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--check", action="store_true", help="exit 1 if any reference is left")
    ap.add_argument("--exclude", action="append", default=[], metavar="GLOB")
    a = ap.parse_args()
    if not os.path.isdir(a.repo):
        print(f"error: {a.repo} is not a directory", file=sys.stderr)
        return 2
    found = scan(a.repo, a.exclude)
    if a.json:
        print(json.dumps({"count": len(found), "findings": found}, indent=2))
    else:
        print(f"# Browser Use references: {len(found)}\n")
        styles = sorted({f["style"] for f in found})
        print("Styles found: " + (", ".join(styles) or "none") + "\n")
        print("| File | Line | Style | What | Text |\n|---|---|---|---|---|")
        for f in found:
            text = f["text"].replace("|", "\\|")
            print(f"| {f['file']} | {f['line']} | {f['style']} | {f['what']} | `{text}` |")
    return 1 if (a.check and found) else 0


if __name__ == "__main__":
    sys.exit(main())
