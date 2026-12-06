import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogHandler } from "../supabase/functions/readtrace-books/catalog-handler.mjs";

function handler() {
  const noNetwork = () => assert.fail("CORS validation must not contact a provider");
  return createCatalogHandler({
    url: "https://example.supabase.co", serviceKey: "offline", clientKey: "public",
    parseXml: noNetwork, fetcher: noNetwork, rpc: noNetwork,
  });
}

test("the renamed Pages origin can preflight catalog requests", async () => {
  const origin = "https://sapiense2026.github.io";
  const response = await handler()(new Request("https://example.com/books", {
    method: "OPTIONS", headers: { Origin: origin },
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
});

test("an unrelated Pages origin is rejected without contacting a provider", async () => {
  const response = await handler()(new Request("https://example.com/books", {
    method: "OPTIONS", headers: { Origin: "https://unrelated-site.github.io" },
  }));
  assert.equal(response.status, 403);
});
