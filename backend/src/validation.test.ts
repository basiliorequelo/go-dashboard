import assert from "node:assert/strict";
import test from "node:test";
import { cityId, dateRange, paging, RequestError } from "./validation.js";

test("acepta un intervalo ISO dentro del máximo", () => {
  assert.deepEqual(dateRange({ from: "2026-09-01", to: "2026-09-30" }, 93), {
    from: "2026-09-01",
    to: "2026-09-30",
    days: 29,
  });
});

test("rechaza intervalos invertidos o excesivos", () => {
  assert.throws(
    () => dateRange({ from: "2026-10-01", to: "2026-09-01" }, 93),
    RequestError,
  );
  assert.throws(
    () => dateRange({ from: "2026-01-01", to: "2026-12-31" }, 93),
    /máximo/,
  );
});

test("limita paginación y valida cityId", () => {
  assert.deepEqual(paging({ page: "2", pageSize: "25" }), {
    page: 2,
    pageSize: 25,
    offset: 25,
  });
  assert.equal(cityId({}), 1);
  assert.throws(() => paging({ pageSize: "201" }), RequestError);
  assert.throws(() => cityId({ cityId: "0" }), RequestError);
});
