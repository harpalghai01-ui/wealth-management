import assert from "node:assert/strict";
import { test } from "node:test";
import { hashSecret, normalizeSecurityAnswer, verifySecret } from "./auth-crypto";

test("secret hashes use random salts and verify only the original secret", () => {
  const first = hashSecret("correct horse battery staple");
  const second = hashSecret("correct horse battery staple");
  assert.notEqual(first.salt, second.salt);
  assert.notEqual(first.hash, second.hash);
  assert.equal(verifySecret("correct horse battery staple", first.salt, first.hash), true);
  assert.equal(verifySecret("wrong password", first.salt, first.hash), false);
});

test("security answers normalize whitespace and case consistently", () => {
  assert.equal(normalizeSecurityAnswer("  Blue   Car "), normalizeSecurityAnswer("blue car"));
});
