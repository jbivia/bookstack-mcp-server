import assert from "node:assert/strict";
import test from "node:test";

import { apiRequest, apiRequestText, loadConfig } from "../dist/services/client.js";
import { registerNoteTools } from "../dist/tools/notes.js";

process.env.BOOKSTACK_BASE_URL = "https://wiki.example.test/sub/api/";
process.env.BOOKSTACK_TOKEN_ID = "test-id";
process.env.BOOKSTACK_TOKEN_SECRET = "test-secret";

let saveNote;
registerNoteTools({ registerTool(_name, _spec, handler) { saveNote = handler; } });
const note = { book: "Team", title: "Agenda", markdown: "Meeting notes", create_missing: false };
const listing = (data) => Response.json({ data, total: data.length });

test("validates the wiki URL without echoing credentials", () => {
  const valid = process.env.BOOKSTACK_BASE_URL;
  process.env.BOOKSTACK_BASE_URL = "https://user:private-value@wiki.example.test/";
  try {
    assert.throws(loadConfig, (error) =>
      error.message.includes("without credentials") && !error.message.includes("private-value"));
    for (const suffix of ["?", "#", "?key=private-value", "#private-value"]) {
      process.env.BOOKSTACK_BASE_URL = valid + suffix;
      assert.throws(loadConfig, /without credentials/);
    }
  } finally {
    process.env.BOOKSTACK_BASE_URL = valid;
  }
  assert.equal(loadConfig().apiUrl, "https://wiki.example.test/sub/api");
});

test("rejects redirects before sending a write to another URL", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (_url, init) => {
    assert.equal(init.redirect, "manual");
    return Response.redirect("https://example.test/moved", 307);
  });
  await assert.rejects(apiRequest("/pages", { method: "POST", body: { name: "Agenda" } }), /redirected/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("reads only the requested prefix of a UTF-8 markdown export", async (t) => {
  let canceled = false;
  const bytes = new TextEncoder().encode("éclair");
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, 1));
      controller.enqueue(bytes.slice(1));
    },
    cancel() { canceled = true; },
  });
  t.mock.method(globalThis, "fetch", async () => new Response(stream));
  assert.equal(await apiRequestText("/books/1/export/markdown", 3), "écl");
  assert.equal(canceled, true);
});

test("stops an ambiguous destination before creating or appending", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async (url, opts) => {
    assert.equal(opts.method, "GET");
    assert.equal(url.searchParams.get("filter[name]"), "Team");
    return listing([{ id: 1, name: "Team" }, { id: 2, name: "team" }]);
  });
  const result = await saveNote(note);
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /Multiple books/);
  assert.equal(fetch.mock.callCount(), 1);
});

test("a book-root note skips same-title pages inside chapters", async (t) => {
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    requests.push([opts.method, url.pathname]);
    if (url.pathname.endsWith("/books")) return listing([{ id: 4, name: "Team", slug: "team" }]);
    if (opts.method === "GET") return listing([{ id: 1, name: "Agenda", book_id: 4, chapter_id: 12 }]);
    const data = JSON.parse(opts.body);
    assert.deepEqual(data, { name: "Agenda", book_id: 4, markdown: "Meeting notes" });
    return Response.json({ id: 2, name: data.name, book_id: 4, slug: "agenda" });
  });
  const result = await saveNote(note);
  assert.equal(result.structuredContent.action, "created_page");
  assert.equal(result.structuredContent.url, "https://wiki.example.test/sub/books/team/page/agenda");
  assert.deepEqual(requests, [["GET", "/sub/api/books"], ["GET", "/sub/api/pages"], ["POST", "/sub/api/pages"]]);
});


test("refuses a matching chapter in a different book", async (t) => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls.push([opts.method, url.pathname]);
    if (url.pathname.endsWith("/books")) return listing([{ id: 4, name: "Team" }]);
    return listing([{ id: 8, name: "Notes", book_id: 7 }]);
  });
  const result = await saveNote({ ...note, chapter: "Notes" });
  assert.equal(result.isError, true);
  assert.match(result.content[0].text, /No chapter/);
  assert.deepEqual(calls, [["GET", "/sub/api/books"], ["GET", "/sub/api/chapters"]]);
});

test("keeps raw network diagnostics out of tool errors", async (t) => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("test-secret"); });
  await assert.rejects(apiRequest("/books"), (error) =>
    error.message.includes("wiki.example.test") && !error.message.includes("test-secret"));
});
