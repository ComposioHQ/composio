/**
 * Regression test: `LangchainProvider.wrapTool` must retain internal
 * `$ref`/`$defs` through native declaration conversion and validate the referenced input contract
 * before execution.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { Tool } from '@composio/core';
import { LangchainProvider } from '../src';
import { convertToOpenAITool } from '@langchain/core/utils/function_calling';

const refTool: Tool = {
  slug: 'TEST_REF_TOOL',
  name: 'Ref Tool',
  description: 'Tool whose schema carries internal $ref pointers',
  toolkit: { slug: 'reftoolkit', name: 'Ref Toolkit' },
  version: '20260828_00',
  availableVersions: ['20260828_00'],
  tags: [],
  inputParameters: {
    type: 'object',
    properties: {
      message: { $ref: '#/$defs/Message' },
    },
    required: ['message'],
    $defs: {
      Message: {
        type: 'object',
        properties: {
          subject: { type: 'string' },
          body: { type: 'string' },
        },
        required: ['subject', 'body'],
        additionalProperties: false,
      },
    },
  } as unknown as Tool['inputParameters'],
} as unknown as Tool;

// Same tool but with the $defs block deleted — GMAIL_FETCH_EMAILS style.
const danglingRefTool: Tool = {
  ...refTool,
  slug: 'TEST_DANGLING_REF_TOOL',
  inputParameters: {
    type: 'object',
    properties: {
      message: { $ref: '#/$defs/Message' },
    },
    required: ['message'],
  } as unknown as Tool['inputParameters'],
};

// A self-referential schema has no finite inlined form.
const recursiveRefTool: Tool = {
  ...refTool,
  slug: 'TEST_RECURSIVE_REF_TOOL',
  inputParameters: {
    type: 'object',
    properties: {
      node: { $ref: '#/$defs/Node' },
    },
    required: ['node'],
    $defs: {
      Node: {
        type: 'object',
        properties: {
          value: { type: 'string' },
          child: { $ref: '#/$defs/Node' },
        },
        required: ['value'],
      },
    },
  } as unknown as Tool['inputParameters'],
};

describe('LangchainProvider regression: $ref in JSON Schema', () => {
  let provider: LangchainProvider;
  let executeToolFn: (toolSlug: string, params: Record<string, unknown>) => Promise<unknown>;

  beforeEach(() => {
    provider = new LangchainProvider();
    executeToolFn = vi.fn().mockResolvedValue({ data: {}, error: null, successful: true });
  });

  it('retains the declaration and validates referenced arguments before execution', async () => {
    const wrapped = provider.wrapTool(refTool, executeToolFn);

    expect(convertToOpenAITool(wrapped).function.parameters).toMatchObject({
      properties: { message: { $ref: '#/$defs/Message' } },
    });
    await wrapped.invoke({ message: { subject: 's', body: 'b' } });
    expect(executeToolFn).toHaveBeenCalledTimes(1);
    await expect(wrapped.invoke({ message: 42 })).rejects.toThrow();
    expect(executeToolFn).toHaveBeenCalledTimes(1);
  });

  it('rejects an unresolved reference during construction', () => {
    expect(() => provider.wrapTool(danglingRefTool, executeToolFn)).toThrow(
      /unresolved.*reference/i
    );
  });

  it('does not throw on a self-referential $defs schema', () => {
    expect(() => provider.wrapTool(recursiveRefTool, executeToolFn)).not.toThrow();
  });
});
