import assert from "node:assert/strict";
import test from "node:test";
import { dataQuality, quoteId, type SchemaMap } from "./schema.js";

test("solo permite identificadores SQL seguros", () => {
  assert.equal(quoteId("deliveryFee"), "`deliveryFee`");
  assert.throws(() => quoteId("id; DROP TABLE store"), /no válido/);
});

test("calidad no declara listo un esquema incompleto", () => {
  const schema: SchemaMap = {
    order: new Set(["id", "created"]),
    store: new Set(["id"]),
  };
  const result = dataQuality(schema);
  assert.equal(result.ready, false);
  assert.equal(result.checks.timezoneSource, true);
  assert.equal(result.checks.storeRate, false);
});
