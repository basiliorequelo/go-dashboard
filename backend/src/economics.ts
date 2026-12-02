/** GO Direction — rules for one completed order. Monetary amounts are EUR ex taxes as supplied. */
export type DeliveryType = "GO_RIDERS" | "STORE_RIDERS" | "PICKUP_IN_STORE";
export type IssueType = "GO" | "USER" | "STORE" | null;
export type OrderInput = {
  orderId: number;
  storeId: number;
  deliveryType: DeliveryType;
  subtotal: number;
  deliveryFee: number;
  commissionRate: number;
  issueType?: IssueType;
  relatedOrderId?: number | null;
  discountPaidByGO?: number;
  directDeliveryCost?: number;
  paymentMethod?: string;
};
export type Result = {
  orderId: number;
  storeId: number;
  deliveryType: DeliveryType;
  subtotal: number;
  commission: number;
  goDeliveryRevenue: number;
  storeDeliveryRevenue: number;
  commercialRevenueGO: number;
  estimatedContribution: number | null;
  cashCollectedByGO: null;
  paymentMethod: string | null;
};
function validMoney(value: number, label: string) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`Invalid ${label}`);
  return value;
}
function cents(v: number) {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}
export function calculateManagementCommission(
  subtotal: number,
  managedByGoFee: number,
  feeType: "PERCENT" | "FIXED",
) {
  const base = validMoney(subtotal, "subtotal");
  const fee = validMoney(managedByGoFee, "managedByGoFee");
  if (feeType !== "PERCENT" && feeType !== "FIXED")
    throw new Error("Invalid store fee type");
  return cents(feeType === "PERCENT" ? (base * fee) / 100 : fee);
}
export function calculateMatrixCommission(params: {
  subtotal: number;
  origin: "GO" | "STORE";
  deliveryType: DeliveryType;
  feeType: "PERCENT" | "FIXED";
  rates: {
    managedByGoFee: number;
    deliveryGoFee: number;
    deliveryStoreFee: number;
    pickupInStoreFee: number;
  };
}) {
  const selected =
    params.origin === "GO"
      ? params.deliveryType === "GO_RIDERS"
        ? params.rates.managedByGoFee
        : params.deliveryType === "STORE_RIDERS"
          ? params.rates.deliveryStoreFee
          : params.rates.pickupInStoreFee
      : params.deliveryType === "GO_RIDERS"
        ? params.rates.deliveryGoFee
        : 0;
  return calculateManagementCommission(
    params.subtotal,
    selected,
    params.feeType,
  );
}
/** Rates are supplied as fractions (e.g. 0.20). They must come from the applicable rate at order time. */
export function calculateOrder(o: OrderInput): Result {
  const subtotal = validMoney(o.subtotal, "subtotal");
  const fee = validMoney(o.deliveryFee, "deliveryFee");
  const rate = o.commissionRate;
  if (!Number.isFinite(rate) || rate < 0 || rate > 1)
    throw new Error("Invalid commission rate");
  if (
    !["GO_RIDERS", "STORE_RIDERS", "PICKUP_IN_STORE"].includes(o.deliveryType)
  )
    throw new Error("Invalid delivery type");
  if (
    o.issueType !== undefined &&
    ![null, "GO", "USER", "STORE"].includes(o.issueType)
  )
    throw new Error("Invalid issue type");
  const goDeliveryRevenue =
    o.deliveryType === "GO_RIDERS" && o.issueType !== "GO" ? fee : 0;
  const storeDeliveryRevenue = o.deliveryType === "STORE_RIDERS" ? fee : 0;
  const commission = cents(subtotal * rate);
  const commercialRevenueGO = cents(commission + goDeliveryRevenue);
  const discount = o.discountPaidByGO;
  const cost = o.directDeliveryCost;
  const estimatedContribution =
    discount === undefined || cost === undefined
      ? null
      : cents(
          commercialRevenueGO -
            validMoney(discount, "GO-funded discount") -
            validMoney(cost, "direct delivery cost"),
        );
  return {
    orderId: o.orderId,
    storeId: o.storeId,
    deliveryType: o.deliveryType,
    subtotal,
    commission,
    goDeliveryRevenue,
    storeDeliveryRevenue,
    commercialRevenueGO,
    estimatedContribution,
    cashCollectedByGO: null,
    paymentMethod: o.paymentMethod ?? null,
  };
}
