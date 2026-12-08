import assert from "node:assert/strict";
import test from "node:test";
import { ibkrManagementURL } from "../src/data/ibkr-settings.ts";

test("IBKR management links normalize origins and existing management paths", () => {
  for (const value of ["https://manager.example.test", "https://manager.example.test/", "https://manager.example.test/manager", " https://manager.example.test/manager/ "]) {
    assert.equal(ibkrManagementURL(value), "https://manager.example.test/manager/");
  }
  assert.equal(ibkrManagementURL("http://localhost:8088"), "http://localhost:8088/manager/");
});

test("missing, SSO, credential-bearing and invalid URLs never become management links", () => {
  for (const value of [undefined, null, 42, "", "invalid", "javascript:alert(1)", "https://user:secret@manager.example.test", "https://gateway.example.test/sso/Login", "https://manager.example.test?token=secret", "https://manager.example.test/#secret"]) {
    assert.equal(ibkrManagementURL(value), null);
  }
});
