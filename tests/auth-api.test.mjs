import assert from "node:assert/strict";
import test from "node:test";
import { readAuthResponse } from "../src/Component/AuthPageData/authApi.js";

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
