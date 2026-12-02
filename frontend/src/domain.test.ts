import {describe, expect, it} from 'vitest';
import {amazonRevenue, isInRange, orderEconomics, weekInRange} from './domain';

describe('reglas económicas', () => {
  it('calcula comisión sobre subtotal y reconoce envío solo para GO_RIDERS', () => {
    expect(orderEconomics(100, 18, 3, 'GO_RIDERS', 'NONE')).toEqual({commission:18, goDeliveryRevenue:3, commercialRevenue:21});
    expect(orderEconomics(100, 18, 3, 'STORE_RIDERS', 'NONE').goDeliveryRevenue).toBe(0);
  });
  it('una incidencia GO elimina el ingreso de envío, pero no inventa un ajuste de comisión', () => {
    expect(orderEconomics(40, 20, 2.5, 'GO_RIDERS', 'GO')).toEqual({commission:8, goDeliveryRevenue:0, commercialRevenue:8});
  });
  it('calcula Amazon sin IVA y exige semanas completas', () => {
    expect(amazonRevenue(45)).toBe(36);
    expect(weekInRange('2026-03-02','2026-03-01','2026-03-07')).toBe(false);
  });
  it('usa rango lunes→lunes con fecha final excluida', () => {
    expect(isInRange('2026-11-09', '2026-11-09', '2026-11-16')).toBe(true);
    expect(isInRange('2026-11-15', '2026-11-09', '2026-11-16')).toBe(true);
    expect(isInRange('2026-11-16', '2026-11-09', '2026-11-16')).toBe(false);
    expect(weekInRange('2026-11-09', '2026-11-09', '2026-11-16')).toBe(true);
  });
});
