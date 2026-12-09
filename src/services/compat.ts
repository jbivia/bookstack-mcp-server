import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";

/** Clients using Ajv 2020-12 require that dialect on the tool schemas this server exposes. */
export class BookStackStdioTransport extends StdioServerTransport {
  override send(message: JSONRPCMessage): Promise<void> {
    if ("result" in message && Array.isArray(message.result.tools)) {
      for (const tool of message.result.tools) {
        for (const schema of [tool.inputSchema, tool.outputSchema]) {
          if (schema?.$schema === "http://json-schema.org/draft-07/schema#") {
            schema.$schema = "https://json-schema.org/draft/2020-12/schema";
          }
        }
      }
    }
    return super.send(message);
  }
}
