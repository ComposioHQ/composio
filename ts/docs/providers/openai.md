# OpenAI Provider

The OpenAI Provider is the default provider for the Composio SDK. It transforms Composio tools into a format compatible with OpenAI's function calling capabilities.

## Overview

The OpenAI Provider allows you to:

1. Format Composio tools as OpenAI function tools
2. Handle tool calls from OpenAI chat completions
3. Handle tool calls from the OpenAI Responses API through `OpenAIResponsesProvider`

## Basic Usage

The OpenAI Provider is used by default when you initialize the Composio SDK:

```typescript
import { Composio } from '@composio/core';

// OpenAI Provider is used by default
const composio = new Composio({
  apiKey: 'your-composio-api-key',
});
```

You can also explicitly specify the OpenAI Provider:

```typescript
import { Composio } from '@composio/core';
import { OpenAIProvider } from '@composio/openai';

// Explicitly specify the OpenAI Provider
const composio = new Composio({
  apiKey: 'your-composio-api-key',
  provider: new OpenAIProvider(),
});
```

## Getting Tools for OpenAI

The OpenAI Provider transforms Composio tools into OpenAI function tools:

```typescript
import { Composio } from '@composio/core';
import OpenAI from 'openai';

const composio = new Composio({
  apiKey: 'your-composio-api-key',
});

const openai = new OpenAI({
  apiKey: 'your-openai-api-key',
});

// Get GitHub tools from Composio
const tools = await composio.tools.get('default', {
  toolkits: ['github'],
});

// The tools are already formatted for OpenAI
console.log(tools[0]); // { type: 'function', function: { name: 'GITHUB_GET_REPO', ... } }

// Use the tools with OpenAI
const completion = await openai.chat.completions.create({
  model: 'gpt-4',
  messages: [
    { role: 'system', content: 'You are a helpful assistant with GitHub tools.' },
    { role: 'user', content: 'Find information about the Composio SDK repository' },
  ],
  tools, // Pass the tools to OpenAI
});
```

## Handling Tool Calls from OpenAI Chat Completions

When OpenAI's model decides to call a tool, you can use the OpenAI Provider to handle it:

```typescript
import { Composio } from '@composio/core';
import { OpenAIProvider } from '@composio/openai';
import OpenAI from 'openai';

const composio = new Composio({
  apiKey: 'your-composio-api-key',
});

const openai = new OpenAI({
  apiKey: 'your-openai-api-key',
});

// Get the OpenAI Provider
const openaiProvider = composio.provider as OpenAIProvider;

// Get GitHub tools
const tools = await composio.tools.get('default', {
  toolkits: ['github'],
});

// Create a chat completion
const completion = await openai.chat.completions.create({
  model: 'gpt-4',
  messages: [
    { role: 'system', content: 'You are a helpful assistant with GitHub tools.' },
    { role: 'user', content: 'Find information about the Composio SDK repository' },
  ],
  tools,
});

// Check if there are tool calls
if (completion.choices[0].message.tool_calls) {
  // Handle the tool calls
  const toolOutputs = await openaiProvider.handleToolCalls(
    'default', // userId
    completion,
    { connectedAccountId: 'connected_account_123' } // Optional
  );

  // Continue the conversation with the tool outputs
  const followupCompletion = await openai.chat.completions.create({
    model: 'gpt-4',
    messages: [
      { role: 'system', content: 'You are a helpful assistant with GitHub tools.' },
      { role: 'user', content: 'Find information about the Composio SDK repository' },
      completion.choices[0].message,
      ...toolOutputs,
    ],
    tools,
  });

  console.log(followupCompletion.choices[0].message.content);
}
```

## Working with OpenAI Responses

Use `OpenAIResponsesProvider` for new agentic flows; it replaces the Assistants API, which OpenAI shut down on August 26, 2026. It formats Composio tools for the Responses API and returns `function_call_output` items that you can pass back with `previous_response_id`.

```typescript
import { Composio } from '@composio/core';
import { OpenAIResponsesProvider } from '@composio/openai';
import OpenAI from 'openai';

const composio = new Composio({
  apiKey: 'your-composio-api-key',
  provider: new OpenAIResponsesProvider(),
});

const openai = new OpenAI({
  apiKey: 'your-openai-api-key',
});

// Create a session for your user
const session = await composio.create('default');
const tools = await session.tools();

let response = await openai.responses.create({
  model: 'gpt-6.2-sol',
  tools,
  input: 'Find information about the Composio SDK repository',
});

while (response.output.some(item => item.type === 'function_call')) {
  const toolOutputs = await composio.provider.handleResponse(session, response);
  response = await openai.responses.create({
    model: 'gpt-6.2-sol',
    tools,
    previous_response_id: response.id,
    input: toolOutputs,
  });
}

console.log(response.output_text);
```

## Modifiers with OpenAI Provider

You can use modifiers with the OpenAI Provider to transform tools and tool execution:

```typescript
import { Composio } from '@composio/core';
import { OpenAIProvider } from '@composio/openai';

const composio = new Composio({
  apiKey: 'your-composio-api-key',
});

// Get GitHub tools with modifiers
const tools = await composio.tools.get(
  'default',
  {
    toolkits: ['github'],
  },
  {
    // Modify tool schema
    modifySchema: (toolSlug, toolkitSlug, tool) => {
      // Make tool descriptions more concise for OpenAI
      if (tool.description && tool.description.length > 100) {
        tool.description = tool.description.substring(0, 100) + '...';
      }
      return tool;
    },

    // Modify parameters before execution
    beforeExecute: ({ toolSlug, toolkitSlug, params }) => {
      console.log(`Executing ${toolSlug} tool`);
      return params;
    },

    // Transform results after execution
    afterExecute: ({ toolSlug, toolkitSlug, result }) => {
      // Format the result data for better presentation
      if (result.successful && toolSlug === 'GITHUB_GET_REPO') {
        result.data = {
          name: result.data.name,
          description: result.data.description,
          stars: result.data.stargazers_count,
          forks: result.data.forks_count,
          url: result.data.html_url,
        };
      }
      return result;
    },
  }
);
```

## Type Definitions

The OpenAI Provider exports these types:

```typescript
// OpenAI tool type (matches OpenAI's API)
type OpenAiTool = OpenAI.ChatCompletionTool;

// Collection of OpenAI tools
type OpenAiToolCollection = Array<OpenAiTool>;

// The provider class
class OpenAIProvider extends BaseNonAgenticProvider<OpenAiToolCollection, OpenAiTool> {
  readonly name = 'openai';

  wrapTool(tool: Tool): OpenAiTool;
  wrapTools(tools: Tool[]): OpenAiToolCollection;

  executeToolCall(
    userId: string,
    tool: OpenAI.ChatCompletionMessageToolCall,
    options?: ExecuteToolFnOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<string>;

  handleToolCalls(
    userId: string,
    chatCompletion: OpenAI.ChatCompletion,
    options?: ExecuteToolFnOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.ChatCompletionToolMessageParam[]>;
}

// The tool type for the Responses API
// (the Responses provider's OpenAiTool is OpenAI.Responses.FunctionTool)
type ResponsesTool = OpenAI.Responses.FunctionTool;

// The provider class for the Responses API
// (OpenAIResponsesProvider re-exports from '@composio/openai')
class OpenAIResponsesProvider extends BaseNonAgenticProvider<
  ResponsesTool[],
  ResponsesTool
> {
  readonly name = 'openai';

  wrapTool(tool: Tool): ResponsesTool;
  wrapTools(tools: Tool[]): ResponsesTool[];

  executeToolCall(
    userId: string,
    tool: OpenAI.Responses.ResponseFunctionToolCall,
    options?: ExecuteToolFnOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<string>;

  handleToolCalls(
    userId: string,
    toolCalls: OpenAI.Responses.ResponseOutputItem[],
    options?: ExecuteToolFnOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;

  handleResponse(
    userId: string,
    response: OpenAI.Responses.Response,
    options?: ExecuteToolFnOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;
}
```

Like the chat completions provider, the Responses provider also accepts a
`ToolCallSession` as the execution target, and it can wrap MCP servers for the
Responses API via `wrapMcpServerResponse`. See
`ts/packages/providers/openai/src/OpenAIResponsesProvider.ts` for the full
surface.
