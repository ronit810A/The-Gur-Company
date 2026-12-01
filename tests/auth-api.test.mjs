import assert from "node:assert/strict";
import test from "node:test";
import vercelApiHandler from "../api/index.js";
import { readAuthResponse } from "../src/Component/AuthPageData/authApi.js";
import { selectStorefrontProducts } from "../lib/product-store.mjs";

function invokeApiHandler(request) {
  return new Promise((resolve) => {
    const response = {
      headersSent: false,
      writeHead(statusCode, headers) {
        this.statusCode = statusCode;
        this.headers = headers;
        this.headersSent = true;
      },
      end(body) {
        this.body = body;
        resolve(this);
      },
    };

    vercelApiHandler(request, response);
  });
}

test("auth response parser accepts JSON and explains non-JSON Vercel responses", async () => {
  const result = await readAuthResponse(new Response(
    JSON.stringify({ authenticated: false }),
    { headers: { "Content-Type": "application/json" } }
  ));
  assert.equal(result.authenticated, false);

  await assert.rejects(
    readAuthResponse(new Response("<!doctype html>", { status: 404, headers: { "Content-Type": "text/html" } })),
    /latest Vercel deployment includes the API function/
  );
});

test("Vercel API entry point routes rewritten auth requests", async () => {
  const response = await invokeApiHandler({
    url: "/api/index?__api_path=auth/session",
    headers: { host: "example.com" },
    method: "GET",
  });

  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).authenticated, false);
});

test("Vercel API entry point serves the static catalogue without MongoDB", async () => {
  const response = await invokeApiHandler({
    url: "/api/index?__api_path=products",
    headers: { host: "example.com" },
    method: "GET",
  });

  assert.equal(response.statusCode, 200);
  const products = JSON.parse(response.body);
  assert.ok(Array.isArray(products));
  assert.ok(products.length > 0);
});

test("storefront falls back to active seed products when MongoDB has no active products", () => {
  const seedProducts = [{ id: "seed", status: "active" }];
  assert.deepEqual(
    selectStorefrontProducts([{ id: "draft", status: "draft" }], seedProducts),
    seedProducts
  );
  assert.deepEqual(
    selectStorefrontProducts([{ id: "live", status: "active" }], seedProducts),
    [{ id: "live", status: "active" }]
  );
});
