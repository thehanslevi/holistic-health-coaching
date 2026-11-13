// Native push helpers for the iPhone app. Run: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { apnsBody, apnsEndpoint, parseApnsEndpoint, signApnsJwt } from "./push.ts";

const TOKEN = "a".repeat(64);

test("an iPhone device row round-trips through its endpoint", () => {
  const e = apnsEndpoint("development", TOKEN.toUpperCase());
  assert.equal(e, `apns:development:${TOKEN}`);
  assert.deepEqual(parseApnsEndpoint(e), { env: "development", token: TOKEN });
  assert.equal(parseApnsEndpoint("https://web.push.apple.com/abc"), null); // web push stays web push
  assert.equal(parseApnsEndpoint("apns:staging:" + TOKEN), null);
});

test("the notification body carries title, body, sound and the link", () => {
  const b = JSON.parse(apnsBody({ title: "Volt · Fri morning", body: "Full Body B is up today.", url: "/", tag: "morning-brief" }));
  assert.equal(b.aps.alert.title, "Volt · Fri morning");
  assert.equal(b.aps.alert.body, "Full Body B is up today.");
  assert.equal(b.aps.sound, "default");
  assert.equal(b.url, "/");
});

test("the JWT is ES256 over header.claims and verifies with the key's public half", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  const jwt = signApnsJwt(pem, "KEY1234567", "MK967HUYK6", 1_800_000_000);
  const [h, c, sig] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url").toString()), { alg: "ES256", kid: "KEY1234567" });
  assert.deepEqual(JSON.parse(Buffer.from(c, "base64url").toString()), { iss: "MK967HUYK6", iat: 1_800_000_000 });
  const ok = createVerify("SHA256").update(`${h}.${c}`).verify({ key: publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
  assert.equal(ok, true);
  assert.equal(Buffer.from(sig, "base64url").length, 64); // raw r||s, as APNs requires
});
