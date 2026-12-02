export type DeliveryType = 'GO_RIDERS' | 'STORE_RIDERS' | 'PICKUP_IN_STORE';
export type IssueType = 'NONE' | 'GO' | 'USER' | 'STORE';

export function orderEconomics(subtotal:number, ratePercent:number, deliveryFee:number, deliveryType:DeliveryType, issue:IssueType) {
  if ([subtotal, ratePercent, deliveryFee].some(value => !Number.isFinite(value) || value < 0)) throw new Error('Los importes deben ser números no negativos');
  const commission = Math.round(subtotal * ratePercent) / 100;
  const goDeliveryRevenue = deliveryType === 'GO_RIDERS' && issue !== 'GO' ? deliveryFee : 0;
  return {commission, goDeliveryRevenue, commercialRevenue: Math.round((commission + goDeliveryRevenue) * 100) / 100};
}

export function monday(date:string) {
  const value = new Date(`${date}T12:00:00`); const day = (value.getDay() + 6) % 7;
  value.setDate(value.getDate() - day); return value.toISOString().slice(0, 10);
}

/** Rango half-open [from, to), alineado con MySQL: lunes → lunes siguiente. */
export const isInRange = (date:string, from:string, to:string) => date >= from && date < to;
export const weekEnd = (week:string) => { const value = new Date(`${week}T12:00:00`); value.setDate(value.getDate() + 6); return value.toISOString().slice(0,10); };
export const weekInRange = (week:string, from:string, to:string) => isInRange(week, from, to) && isInRange(weekEnd(week), from, to);
export const amazonRevenue = (packages:number, rate=0.8) => Math.round(packages * rate * 100) / 100;
