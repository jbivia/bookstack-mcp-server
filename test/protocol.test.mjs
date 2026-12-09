import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import test from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { BookStackStdioTransport } from "../dist/services/compat.js";
import { stripHtml } from "../dist/services/format.js";

test("the built stdio server advertises the expected schema dialect", async () => {
  const client = new Client({ name: "test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: ["dist/index.js"],
    env: { BOOKSTACK_BASE_URL: "https://wiki.example.test", BOOKSTACK_TOKEN_ID: "id", BOOKSTACK_TOKEN_SECRET: "secret" },
    stderr: "ignore",
  });
  try {
    await client.connect(transport);
    const { tools } = await client.listTools();
    assert.ok(tools.some((tool) => tool.name === "bookstack_save_note"));
    for (const { inputSchema, outputSchema } of tools) {
      assert.equal(inputSchema.$schema, "https://json-schema.org/draft/2020-12/schema");
      if (outputSchema) assert.equal(outputSchema.$schema, inputSchema.$schema);
    }
  } finally {
    await client.close();
  }
});

test("data returned by a tool keeps its original schema declaration", async () => {
  const output = new PassThrough();
  const transport = new BookStackStdioTransport(new PassThrough(), output);
  const data = { $schema: "http://json-schema.org/draft-07/schema#" };
  await transport.send({ jsonrpc: "2.0", id: 1, result: { structuredContent: data } });
  assert.deepEqual(JSON.parse(output.read().toString()).result.structuredContent, data);
});

test("search previews decode numeric entities and preserve unknown entities", () => {
  assert.equal(stripHtml("&#233; &#x1F600; &#99999999; &constructor;"), "é 😀 &#99999999; &constructor;");
});
