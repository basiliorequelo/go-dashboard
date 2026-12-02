import { describe, expect, it } from "vitest";
import { NOVEMBER_STAFFING, NOVEMBER_STAFFING_SLOTS, novemberStaffingSvg, staffingShifts } from "./november-staffing";
describe("November staffing plan", () => {
  it("includes the complete week from November 2 to 8", () => { expect(NOVEMBER_STAFFING).toHaveLength(7); expect(NOVEMBER_STAFFING[0].day).toContain("festivo"); expect(NOVEMBER_STAFFING[6].day).toBe("Dom 8"); });
  it("uses half-hour ETA slots and never schedules before 13:00", () => { expect(NOVEMBER_STAFFING_SLOTS).toHaveLength(22); expect(NOVEMBER_STAFFING_SLOTS[0]).toBe("13:00–13:30"); expect(staffingShifts(NOVEMBER_STAFFING[0].riders).every(shift => shift.start >= "13:00")).toBe(true); });
  it("exports a self-contained ETA-based SVG with demand and cost", () => { const svg=novemberStaffingSvg(); expect(svg).toContain("<svg"); expect(svg).toContain("2–8 noviembre 2026"); expect(svg).toContain("pedidos por ETA"); expect(svg).toContain("coste estimado 11 €/h"); expect(svg).toContain("19 R"); });
});
