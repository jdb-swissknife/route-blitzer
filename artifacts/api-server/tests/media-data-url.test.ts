import assert from "node:assert/strict";
import { test } from "node:test";
import { decodeBase64Payload } from "../src/lib/media-payload";

test("decodes the complete audio/webm opus data URL payload", () => {
  const payload = Buffer.from("synthetic-webm-opus-fixture");
  const dataUrl = `data:audio/webm;codecs=opus;base64,${payload.toString("base64")}`;
  assert.deepEqual(decodeBase64Payload(dataUrl), payload);
});