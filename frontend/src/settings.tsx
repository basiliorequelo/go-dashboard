import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { InfoTip } from "./info-tip";
import {
  DEFAULT_FIXED_EXPENSES,
  FIXED_EXPENSES_VALID_FROM,
  monthlyAmounts,
  prorateFixedExpenses,
  type FixedExpense,
  type VatMode,
} from "./fixed-expenses";
import {
  REAL_EXPENSE_MONTHS,
  REAL_EXPENSE_TOTAL,
  REAL_MONTHLY_AVERAGE,
  personnelMonthlyCost,
  prorateMonthlyTotal,
  type ExpenseMode,
} from "./expense-model";

const EUR = (value: number) =>
  new Intl.NumberFormat("es-ES", {
    style: "currency",
    currency: "EUR",
  }).format(value);

export function SettingsView({
  from,
  to,
  expenses,
  onChange,
  expenseMode,
  monthlyEstimate,
  onExpenseModeChange,
  onMonthlyEstimateChange,
}: {
  from: string;
  to: string;
  expenses: FixedExpense[];
  onChange: (expenses: FixedExpense[]) => void;
  expenseMode: ExpenseMode;
  monthlyEstimate: number;
  onExpenseModeChange: (mode: ExpenseMode) => void;
  onMonthlyEstimateChange: (amount: number) => void;
}) {
  const configuredProrated = prorateFixedExpenses(expenses, from, to);
  const personnelMonthly = personnelMonthlyCost(expenses);
  const estimateProrated = prorateMonthlyTotal(monthlyEstimate + personnelMonthly, from, to);
  const monthly = expenses
    .filter((expense) => expense.active)
    .reduce(
      (total, expense) => {
        const value = monthlyAmounts(expense);
        total.net += value.net;
        total.vat += value.vat;
        total.gross += value.gross;
        return total;
      },
      { net: 0, vat: 0, gross: 0 },
    );
  const prorated = expenseMode === "historical-average"
    ? estimateProrated
    : configuredProrated;
  const update = (id: string, values: Partial<FixedExpense>) =>
    onChange(
      expenses.map((expense) =>
        expense.id === id ? { ...expense, ...values } : expense,
      ),
    );
  const add = () =>
    onChange([
      ...expenses,
      {
        id: `custom-${Date.now()}`,
        name: "Nuevo gasto",
        category: "Personalizado",
        monthlyAmount: 0,
        vatMode: "NONE",
        vatRate: 21,
        active: true,
        custom: true,
        validFrom: FIXED_EXPENSES_VALID_FROM,
      },
    ]);

  return (
    <>
      <section className="panel expense-model-panel">
        <div className="panelhead">
          <div>
            <h2>Método para estimar gastos globales</h2>
            <span>Solo se aplica un método al margen; nunca se suman ambos.</span>
          </div>
          <span className="expense-source-badge">Referencia real · enero-septiembre 2026</span>
        </div>
        <div className="expense-mode-grid">
          <label className={expenseMode === "historical-average" ? "selected" : ""}>
            <input type="radio" name="expense-mode" checked={expenseMode === "historical-average"} onChange={() => onExpenseModeChange("historical-average")} />
            <span><b>Referencia real + personal</b><small>Gastos depurados del Excel más el personal fijo configurado.</small></span>
            <div className="money-input expense-total-input">
              <input type="number" min="0" step="0.01" value={monthlyEstimate} onChange={(event) => onMonthlyEstimateChange(Math.max(0, Number(event.target.value)))} aria-label="Total mensual estimado" />
              <span>€ gastos/mes</span>
            </div>
          </label>
          <label className={expenseMode === "configured-grid" ? "selected" : ""}>
            <input type="radio" name="expense-mode" checked={expenseMode === "configured-grid"} onChange={() => onExpenseModeChange("configured-grid")} />
            <span><b>Detalle configurable</b><small>Usa únicamente los conceptos activos de la tabla inferior.</small></span>
            <strong>{EUR(monthly.net)}/mes</strong>
          </label>
        </div>
        <div className="real-expense-reference">
          <div>
            <b>Base real utilizada</b>
            <span>Media de 9 meses completos: {EUR(REAL_MONTHLY_AVERAGE)}/mes</span>
            <span>Personal fijo configurado: {EUR(personnelMonthly)}/mes</span>
            <strong>Total general aplicado: {EUR(monthlyEstimate + personnelMonthly)}/mes</strong>
            <small>Octubre hasta el 27: {EUR(9282.99)} · acumulado enero-octubre: {EUR(REAL_EXPENSE_TOTAL)}</small>
          </div>
          <div className="real-expense-months">
            {REAL_EXPENSE_MONTHS.map((row) => <span key={row.month} className={row.complete ? "" : "partial"}>{row.month}<b>{EUR(row.amount)}</b></span>)}
          </div>
          <p>Excluye Skello, luz del local de Chico Vereda, bolsas amarillas en mayúsculas, GPS Movildata, motos/uniformidad y los dos viajes. Octubre no entra en la media porque es parcial.</p>
        </div>
      </section>

      <div className="notice">
        <InfoTip text="La fecha inicial está incluida y la final excluida. Cada día soporta 1/días reales de su mes del coste mensual. El coste neto se utilizará para rentabilidad; el IVA se conserva separado para no confundir gasto contable con desembolso." />
        <span>
          La tabla se guarda en el proyecto y se comparte entre navegadores.
          El método seleccionado se usa en el margen aproximado de Restaurantes
          y Flota, sin modificar MySQL.
        </span>
      </div>

      <section className="fixed-expense-kpis">
        <div className="kpi">
          <span>Gasto mensual aplicado</span>
          <strong>{EUR(expenseMode === "historical-average" ? monthlyEstimate + personnelMonthly : monthly.net)}</strong>
          <small>{expenseMode === "historical-average" ? "Referencia real + personal fijo" : "Detalle configurable"}</small>
        </div>
        <div className="kpi">
          <span>Días del período</span>
          <strong>{prorated.days}</strong>
          <small>{from} → {to} · fecha final excluida</small>
        </div>
        <div className="kpi">
          <span>Gasto imputable al período</span>
          <strong>{EUR(prorated.net)}</strong>
          <small>Prorrata por días reales de cada mes</small>
        </div>
        <div className="kpi">
          <span>{expenseMode === "historical-average" ? "Referencia real acumulada" : "Desembolso estimado con IVA"}</span>
          <strong>{EUR(expenseMode === "historical-average" ? REAL_EXPENSE_TOTAL : prorated.gross)}</strong>
          <small>{expenseMode === "historical-average" ? "Enero-octubre · octubre parcial" : `IVA del período: ${EUR(prorated.vat)}`}</small>
        </div>
      </section>

      <section className="panel tablepanel fixed-expense-panel">
        <div className="panelhead">
          <div>
            <h2>Gastos fijos mensuales</h2>
            <span>Importes editables · conceptos activos e inactivos</span>
          </div>
          <div className="fixed-expense-actions">
            <button className="btn" onClick={add}>
              <Plus size={15} /> Añadir concepto
            </button>
            <button
              className="btn"
              onClick={() => {
                if (confirm("¿Restaurar los conceptos predeterminados?"))
                  onChange(DEFAULT_FIXED_EXPENSES.map((item) => ({ ...item })));
              }}
            >
              <RotateCcw size={15} /> Restaurar
            </button>
          </div>
        </div>
        <div className="tablewrap">
          <table className="fixed-expense-table">
            <thead>
              <tr>
                <th>Activo</th>
                <th>Concepto</th>
                <th>Categoría</th>
                <th>Importe mensual</th>
                <th>Tratamiento IVA</th>
                <th>IVA %</th>
                <th>Desde</th>
                <th>Hasta</th>
                <th>Coste neto</th>
                <th>Desembolso</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {expenses.map((expense) => {
                const amounts = monthlyAmounts(expense);
                return (
                  <tr key={expense.id} className={expense.active ? "" : "inactive"}>
                    <td>
                      <input
                        type="checkbox"
                        checked={expense.active}
                        onChange={(event) => update(expense.id, { active: event.target.checked })}
                      />
                    </td>
                    <td>
                      <input
                        value={expense.name}
                        onChange={(event) => update(expense.id, { name: event.target.value })}
                        aria-label="Nombre del gasto"
                      />
                    </td>
                    <td>
                      <input
                        value={expense.category}
                        onChange={(event) => update(expense.id, { category: event.target.value })}
                        aria-label="Categoría del gasto"
                      />
                    </td>
                    <td>
                      <div className="money-input">
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={expense.monthlyAmount}
                          onChange={(event) => update(expense.id, { monthlyAmount: Math.max(0, Number(event.target.value)) })}
                          aria-label="Importe mensual"
                        />
                        <span>€</span>
                      </div>
                    </td>
                    <td>
                      <select
                        value={expense.vatMode}
                        onChange={(event) => update(expense.id, { vatMode: event.target.value as VatMode })}
                      >
                        <option value="NONE">Sin IVA / no deducible</option>
                        <option value="INCLUDED">IVA incluido</option>
                        <option value="EXCLUDED">IVA no incluido</option>
                      </select>
                    </td>
                    <td>
                      <input
                        className="vat-rate-input"
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        disabled={expense.vatMode === "NONE"}
                        value={expense.vatRate}
                        onChange={(event) => update(expense.id, { vatRate: Math.max(0, Number(event.target.value)) })}
                        aria-label="Porcentaje de IVA"
                      />
                    </td>
                    <td>
                      <input
                        className="expense-date-input"
                        type="date"
                        value={expense.validFrom ?? ""}
                        onChange={(event) => update(expense.id, { validFrom: event.target.value || undefined })}
                        aria-label="Fecha inicial de vigencia"
                      />
                    </td>
                    <td>
                      <input
                        className="expense-date-input"
                        type="date"
                        value={expense.validToExclusive ?? ""}
                        onChange={(event) => update(expense.id, { validToExclusive: event.target.value || undefined })}
                        aria-label="Fecha final de vigencia, excluida"
                      />
                    </td>
                    <td>{EUR(amounts.net)}</td>
                    <td>{EUR(amounts.gross)}</td>
                    <td>
                      <button
                        className="icon-button danger"
                        onClick={() => onChange(expenses.filter((item) => item.id !== expense.id))}
                        aria-label={`Eliminar ${expense.name}`}
                        title="Eliminar concepto"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
