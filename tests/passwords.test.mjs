import assert from "node:assert/strict";
import test from "node:test";
import { hashPassword, verifyPassword } from "../lib/passwords.mjs";

test("passwords are salted and verify without storing the original password", async () => {
  const password = "correct horse battery staple";
  const firstHash = await hashPassword(password);
  const secondHash = await hashPassword(password);

  assert.notEqual(firstHash.salt, secondHash.salt);
  assert.notEqual(firstHash.hash, password);
  assert.notEqual(firstHash.hash, secondHash.hash);
  assert.equal(await verifyPassword(password, firstHash.salt, firstHash.hash), true);
  assert.equal(await verifyPassword("incorrect password", firstHash.salt, firstHash.hash), false);
  assert.equal(await verifyPassword(password, "invalid", firstHash.hash), false);
});
