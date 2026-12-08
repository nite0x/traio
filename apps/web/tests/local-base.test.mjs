import assert from "node:assert/strict";
import test from "node:test";
import { localBrowserApiBase } from "../src/api/local-base.ts";

test("local browser API uses the page host and preserves backend port and path", () => {
  assert.equal(localBrowserApiBase("http://127.0.0.1:38190", "localhost"), "http://localhost:38190");
  assert.equal(localBrowserApiBase("http://localhost:38190/api", "127.0.0.1"), "http://127.0.0.1:38190/api");
});

test("remote pages, remote APIs, and relative paths keep their configured address", () => {
  for (const [base, host] of [
    ["https://traio.example", "localhost"],
    ["http://127.0.0.1:38190", "traio.example"],
    ["/api", "localhost"],
  ]) assert.equal(localBrowserApiBase(base, host), base);
});
