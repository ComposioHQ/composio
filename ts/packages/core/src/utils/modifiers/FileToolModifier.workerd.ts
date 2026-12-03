import { Tool, ToolExecuteParams, ToolExecuteResponse } from '../../types/tool.types';
import ComposioClient from '@composio/client';
import { transformProperties } from './FileToolModifier.utils.neutral';
import { jsonSchemaDraft } from '@composio/json-schema-to-zod/schema-policy';

const UNSUPPORTED_MESSAGE =
  'File upload/download modifiers are not available on edge runtimes yet. ' +
  'Please set `dangerouslyAllowAutoUploadDownloadFiles: false` (or unset it; it defaults to false) or run Composio in another JS runtime (Node.js / Bun).';

export class FileToolModifier {
  constructor(_client: ComposioClient) {}

  async modifyToolSchema(schema: Tool): Promise<Tool> {
    if (!schema.inputParameters?.properties) {
      return schema;
    }

    const properties = transformProperties(
      schema.inputParameters.properties,
      jsonSchemaDraft(schema.inputParameters)
    );

    return {
      ...schema,
      inputParameters: {
        ...schema.inputParameters,
        properties,
      },
    };
  }

  async fileUploadModifier(
    _tool: Tool,
    _options: {
      toolSlug: string;
      toolkitSlug?: string;
      params: ToolExecuteParams;
      signal?: AbortSignal;
    }
  ): Promise<ToolExecuteParams> {
    throw new Error(UNSUPPORTED_MESSAGE);
  }

  async fileDownloadModifier(
    _tool: Tool,
    _options: {
      toolSlug: string;
      toolkitSlug: string;
      result: ToolExecuteResponse;
      signal?: AbortSignal;
    }
  ): Promise<ToolExecuteResponse> {
    throw new Error(UNSUPPORTED_MESSAGE);
  }
}
