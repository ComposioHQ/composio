import { expect, test } from 'bun:test';
import { asyncPythonRequest } from '../../lib/api-python-modes';

test('generated async HTTP examples preserve payload bytes and request inputs', () => {
  const sync = `import requests

url = "https://backend.composio.dev/api/v3.1/tools/execute/GMAIL_SEND_EMAIL"
body = """line one
  line two"""
response = requests.request("POST", url, data = body, headers = {
  "x-api-key": "test-key"
})

print(response.text)`;
  const async = asyncPythonRequest(sync);
  const payload = sync.slice(sync.indexOf('body = '), sync.indexOf('response = '));
  expect(async).toContain(payload);
  expect(async).toContain('async with httpx.AsyncClient(timeout=None, follow_redirects=True) as client:');
  expect(async).toContain('response = await client.request("POST", url, content = body, headers = {');
  expect(async).toContain('"x-api-key": "test-key"');
  expect(async).toContain('asyncio.run(main())');
  expect(async).not.toContain('import requests');
});
