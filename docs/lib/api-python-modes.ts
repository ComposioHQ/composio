/** Keep Fumadocs' generated URL, body, headers, and cookies in both HTTP examples. */
export function asyncPythonRequest(sync: string): string {
  const start = sync.indexOf('response = requests.request(');
  const setup = sync.slice(0, start).replace('import requests', 'import asyncio\nimport httpx');
  const request = sync.slice(start).replace('requests.request(', 'await client.request(')
    // The upstream generator encodes non-multipart bodies as strings.
    .replace('data = body', sync.includes('body = """') ? 'content = body' : 'data = body');
  return `${setup.trimEnd()}

async def main():
    async with httpx.AsyncClient(timeout=None, follow_redirects=True) as client:
${request.split('\n').map(line => line ? `        ${line}` : '').join('\n')}

asyncio.run(main())`;
}
