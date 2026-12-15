"""Offline checks of the published Python example. Run with Python 3.12+."""
import __future__
import ast
import contextlib
import io
import re
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

page = (Path(__file__).parents[2] / "content/examples/mailtrap-email-qa.mdx").read_text()
source = re.search(r'<Tab value="Sync">\n```python title="email_qa.py"\n([\s\S]*?)\n```', page)[1]
tree = ast.parse(source)
# Retain the real functions and stdlib imports, replacing only external SDKs.
tree.body = [node for node in tree.body if not isinstance(node, (ast.ImportFrom, ast.If))
             and not (isinstance(node, ast.Import) and node.names[0].name == "mailtrap")]
scope = {"BaseModel": SimpleNamespace, "function_tool": lambda f: f, "load_dotenv": lambda: None}
exec(compile(tree, "email_qa.py", "exec", flags=__future__.annotations.compiler_flag), scope)
names = scope["CHECK_NAMES"]


def verdict(checks=None, passed=True):
    return SimpleNamespace(passed=passed, summary="mock verdict", checks=[
        SimpleNamespace(name=name, passed=ok, detail="")
        for name, ok in (checks if checks is not None else [(name, True) for name in names])
    ])


for value, expected in [
    (verdict(), True), (verdict([]), False),
    (verdict([(name, True) for name in names[1:]]), False),
    (verdict([(name, True) for name in [*names[1:], names[1]]]), False),
    (verdict([(name, name != "CTA text") for name in names]), False),
    (verdict(passed=False), False),
]:
    assert scope["verdict_passed"](value) == expected
    assert scope["format_report"](value, "qa@example.com").startswith("PASS" if expected else "FAIL")

requests = []


def request(url, method):
    requests.append((url, method))
    if url.endswith("/redirect"):
        return 302, "https://127.0.0.1/"
    if url.endswith("/loop"):
        return 302, url
    if url.endswith("/fallback") and method == "HEAD":
        return 405, None
    return (404 if url.endswith("/missing") else 200), None


# Stub the transport, retaining URL validation and redirect traversal.
scope["_request"] = request
for url in ["http://docs.composio.dev/", "https://127.0.0.1/", "https://docs.composio.dev.evil.test/",
            "https://docs.composio.dev:8443/", "not a URL"]:
    assert scope["_link_status"](url) == "host not allowed"
assert requests == []
for path, status in [("ok", 200), ("redirect", "host not allowed"), ("loop", 0), ("fallback", 200), ("missing", 404)]:
    assert scope["_link_status"]("https://docs.composio.dev/" + path) == status
assert all(url.startswith("https://docs.composio.dev/") for url, _ in requests)
assert sum(url.endswith("/loop") for url, _ in requests) == 6
request_count = len(requests)
try:
    scope["check_links"](["https://docs.composio.dev/ok"] * 51)
except ValueError as error:
    assert "at most 50" in str(error)
else:
    raise AssertionError("Oversized URL batches must be rejected")
assert len(requests) == request_count

events = []
report = {}
current = verdict()
failure = None


def post(slug, arguments):
    assert slug == "SLACK_SEND_MESSAGE"
    events.append("report")
    report.update(arguments)
    return SimpleNamespace(result_type="failed" if failure == "slack" else "completed", error=None)


def create(**config):
    assert config["session_preset"] == "direct-tools"
    assert config["connected_accounts"] == {"mailtrap": "ca_mailtrap"}
    assert config["tools"] == {"mailtrap": {"enable": ["MAILTRAP_LIST_MESSAGES", "MAILTRAP_GET_MESSAGE_HTML"]},
                               "slack": {"enable": ["SLACK_SEND_MESSAGE"]}}
    return SimpleNamespace(tools=lambda: [SimpleNamespace(name=name) for name in
                           ["MAILTRAP_LIST_MESSAGES", "MAILTRAP_GET_MESSAGE_HTML", "SLACK_SEND_MESSAGE"]],
                           execute=post, delete=lambda: events.append("delete"))


def run(agent, prompt, **kwargs):
    events.append("agent")
    assert [t.name for t in agent.tools[:-1]] == ["MAILTRAP_LIST_MESSAGES", "MAILTRAP_GET_MESSAGE_HTML"]
    assert agent.tools[-1] == scope["check_links"]
    if failure == "agent":
        raise RuntimeError("Agent failed")
    return SimpleNamespace(final_output_as=lambda *args, **kwargs: current)


def send(mail):
    events.append("send")
    assert mail.to[0].email.startswith("qa+")
    assert ("Click here" in mail.html) == broken
    if failure == "send":
        raise RuntimeError("Send failed")


scope.update(Composio=lambda **kwargs: SimpleNamespace(
    connected_accounts=SimpleNamespace(list=lambda **kwargs: SimpleNamespace(items=[SimpleNamespace(id="ca_mailtrap")])), create=create),
    OpenAIAgentsProvider=lambda: None, SESSION_PRESET_DIRECT_TOOLS="direct-tools", Agent=SimpleNamespace,
    Runner=SimpleNamespace(run_sync=run), mt=SimpleNamespace(
        MailtrapClient=lambda **kwargs: SimpleNamespace(send=send), Mail=SimpleNamespace, Address=SimpleNamespace))

with patch.dict("os.environ", {"MAILTRAP_API_TOKEN": "mock", "MAILTRAP_INBOX_ID": "123",
                             "MAILTRAP_ACCOUNT_ID": "456", "SLACK_CHANNEL": "C_EMAIL_QA"}), patch("time.sleep"):
    for broken, failure in [(False, None), (True, None), (False, "send"), (False, "agent"), (False, "slack")]:
        events.clear()
        report.clear()
        current = verdict([(name, name != "CTA text" or not broken) for name in names])
        with patch("sys.argv", ["email_qa.py", "--broken"] if broken else ["email_qa.py"]), contextlib.redirect_stdout(io.StringIO()):
            try:
                code = scope["main"]()
                assert failure is None
                assert code == int(broken)
                assert report["markdown_text"].startswith("FAIL" if broken else "PASS")
                assert events == ["send", "agent", "report", "delete"]
            except RuntimeError:
                assert failure is not None
                if failure != "send":
                    assert events[-1] == "delete"

    broken, failure = False, None
    current = verdict()
    current.summary = "summary\nforged line\x1b[2K"
    current.checks[0].name = "Subject\rhidden"
    current.checks[0].detail = "detail\x9b2K\u2028extra line"
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        assert scope["main"]() == 1
    logged = output.getvalue()
    assert "summary\\nforged line" in logged
    assert not any(ord(char) < 32 and char != "\n" or 127 <= ord(char) <= 159 or char in "\u2028\u2029" for char in logged)

print("Python Mailtrap example: verdict gates, allowed hosts, redirects, pass/broken runs, error cleanup OK (offline)")
