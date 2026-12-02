import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateManagementCommission,
  calculateMatrixCommission,
  calculateOrder,
} from "./economics.js";
const base = {
  orderId: 1,
  storeId: 2,
  subtotal: 100,
  deliveryFee: 3,
  commissionRate: 0.18,
} as const;
test("GO_RIDERS reconoce comisión y envío", () => {
  const r = calculateOrder({ ...base, deliveryType: "GO_RIDERS" });
  assert.equal(r.commission, 18);
  assert.equal(r.goDeliveryRevenue, 3);
});
test("incidencia GO elimina el envío pero conserva la comisión elegible", () => {
  const r = calculateOrder({
    ...base,
    deliveryType: "GO_RIDERS",
    issueType: "GO",
  });
  assert.equal(r.commission, 18);
  assert.equal(r.goDeliveryRevenue, 0);
});
test("STORE_RIDERS atribuye el envío a la tienda", () => {
  const r = calculateOrder({ ...base, deliveryType: "STORE_RIDERS" });
  assert.equal(r.goDeliveryRevenue, 0);
  assert.equal(r.storeDeliveryRevenue, 3);
});
test("Dos Peces usa managedByGoFee del 19 % y no deliveryGoFee", () => {
  assert.equal(calculateManagementCommission(2584.3, 19, "PERCENT"), 491.02);
});
test("una tarifa fija como Telepizza cobra el mismo importe por pedido", () => {
  assert.equal(calculateManagementCommission(42.5, 5.6, "FIXED"), 5.6);
});
const alonsiRates = {
  managedByGoFee: 20.5,
  deliveryGoFee: 17,
  deliveryStoreFee: 11,
  pickupInStoreFee: 6,
};
test("Alonsi separa el origen GO de la modalidad de entrega", () => {
  assert.equal(
    calculateMatrixCommission({
      subtotal: 100,
      origin: "GO",
      deliveryType: "STORE_RIDERS",
      feeType: "PERCENT",
      rates: alonsiRates,
    }),
    11,
  );
  assert.equal(
    calculateMatrixCommission({
      subtotal: 100,
      origin: "GO",
      deliveryType: "PICKUP_IN_STORE",
      feeType: "PERCENT",
      rates: alonsiRates,
    }),
    6,
  );
});
test("pedido introducido por tienda solo cobra deliveryGoFee si reparte GO", () => {
  assert.equal(
    calculateMatrixCommission({
      subtotal: 100,
      origin: "STORE",
      deliveryType: "GO_RIDERS",
      feeType: "PERCENT",
      rates: alonsiRates,
    }),
    17,
  );
  assert.equal(
    calculateMatrixCommission({
      subtotal: 100,
      origin: "STORE",
      deliveryType: "STORE_RIDERS",
      feeType: "PERCENT",
      rates: alonsiRates,
    }),
    0,
  );
});
