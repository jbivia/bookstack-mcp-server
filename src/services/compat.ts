import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";

/** Only change the top-level dialect declaration of a tool schema on the wire. */
function clientSchema(schema: unknown): unknown {
  if (
    schema && typeof schema === "object" && "$schema" in schema &&
    schema.$schema === "http://json-schema.org/draft-07/schema#"
  ) {
    return { ...schema, $schema: "https://json-schema.org/draft/2020-12/schema" };
  }
  return schema;
}

export class BookStackStdioTransport extends StdioServerTransport {
  override send(message: JSONRPCMessage): Promise<void> {
    if (!("result" in message) || !Array.isArray(message.result.tools)) {
      return super.send(message);
    }

    // Leave the SDK's cached definitions and the wiki's own JSON untouched.
    const tools = message.result.tools.map((tool: unknown) => {
      if (!tool || typeof tool !== "object" || !("inputSchema" in tool)) return tool;
      return {
        ...tool,
        inputSchema: clientSchema(tool.inputSchema),
        ...("outputSchema" in tool ? { outputSchema: clientSchema(tool.outputSchema) } : {}),
      };
    });
    return super.send({ ...message, result: { ...message.result, tools } });
  }
}
