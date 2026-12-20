import assert from "node:assert/strict";
import test from "node:test";
import { registerShelfTools } from "../dist/tools/shelves.js";

process.env.BOOKSTACK_BASE_URL = "https://wiki.example.test";
process.env.BOOKSTACK_TOKEN_ID = "test-id";
process.env.BOOKSTACK_TOKEN_SECRET = "test-secret";

let updateShelf;
registerShelfTools({
  registerTool(name, _spec, handler) {
    if (name === "bookstack_update_shelf") updateShelf = handler;
  },
});

const shelf = (ids) => ({
  id: 8,
  name: "Team",
  books: ids.map((id) => ({ id, name: "Book " + id })),
});

for (const [mode, ids, expected, added, removed] of [
  ["add", [2, 4, 4], [1, 2, 4], [4], []],
  ["remove", [1, 1, 9], [2], [], [1]],
  ["replace", [2, 4, 4], [2, 4], [4], [1]],
  ["replace", [], [], [], [1, 2]],
]) {
  test(`${mode} reports the actual difference for ids ${JSON.stringify(ids)}`, async (t) => {
    const calls = [];
    let sent;
    t.mock.method(globalThis, "fetch", async (url, opts) => {
      assert.equal(url.pathname, "/api/shelves/8");
      calls.push(opts.method);
      if (opts.method === "PUT") {
        sent = JSON.parse(opts.body).books;
        return Response.json({ id: 8, name: "Team" });
      }
      return Response.json(shelf(sent ?? [1, 2]));
    });
    const result = await updateShelf({ shelf_id: 8, books_mode: mode, book_ids: ids });
    assert.deepEqual(calls, ["GET", "PUT", "GET"]);
    assert.deepEqual(sent, expected);
    assert.deepEqual(result.structuredContent.previous_book_ids, [1, 2]);
    assert.deepEqual(result.structuredContent.added ?? [], added);
    assert.deepEqual(result.structuredContent.removed ?? [], removed);
  });
}

test("a missing membership list stops the update before any write", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (_url, opts) => {
    calls.push(opts.method);
    return Response.json({ id: 8, name: "Team" });
  });
  const result = await updateShelf({ shelf_id: 8, books_mode: "add", book_ids: [4] });
  assert.equal(result.isError, true);
  assert.deepEqual(calls, ["GET"]);
});
