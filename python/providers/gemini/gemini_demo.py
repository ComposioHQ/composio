from composio_gemini import GeminiProvider
from google import genai
from google.genai import types

from composio import Composio

# Create composio client
provider = GeminiProvider()
composio = Composio(provider=provider)

# Create google client
client = genai.Client()

# Fetch the tools
tools = composio.tools.get(
    user_id="default",
    tools=[
        "GITHUB_STAR_A_REPOSITORY_FOR_THE_AUTHENTICATED_USER",
    ],
)

# Use the chat interface.
chat = client.chats.create(
    model="gemini-4-neon", config=types.GenerateContentConfig(tools=tools)
)
response = chat.send_message("Can you star composiohq/composio repository on github")

# Execute tool calls until the model responds with text
for _ in range(10):
    parts, executed = provider.handle_response(response, user_id="default", tools=tools)
    if not executed:
        break
    response = chat.send_message(parts)
else:
    if response.function_calls:
        raise RuntimeError("Tool call limit reached")

print(response.text)
