import { useMemo, useRef, useState } from "react";
import { CheckCircle2, Trash2, Upload } from "lucide-react";
import {
  formatQuadrantWarning,
  removeQuadrant,
  saveQuadrant,
  shiftHours,
  type Activity,
  type Quadrant,
} from "./quadrants-api";
import { helpFor, InfoTip } from "./info-tip";

const number = (value: number) =>
  new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 }).format(value);

export function Quadrants({
  quadrants,
  loading,
  error,
  refresh,
  onAnalyze,
}: {
  quadrants: Quadrant[];
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  onAnalyze: (from: string, to: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<Quadrant>();
  const [fileError, setFileError] = useState("");
  const [saving, setSaving] = useState(false);
  const [warningsAccepted, setWarningsAccepted] = useState(false);
  const totals = useMemo(() => {
    if (!pending) return null;
    const hours: Record<Activity, number> = {
      FOOD: 0,
      AMAZON: 0,
      CALL_CENTER: 0,
    };
    pending.shifts?.forEach((shift) => {
      if (hours[shift.activity] !== undefined)
        hours[shift.activity] += shiftHours(shift);
    });
    if (pending.weeklyHoursEstimated && (pending.weeklyHours ?? 0) > 0) {
      hours.FOOD = pending.weeklyHours!;
    }
    return hours;
  }, [pending]);

  async function readFile(file?: File) {
    if (!file) return;
    try {
      const value = JSON.parse(await file.text()) as Quadrant;
      setPending(value);
      setFileError("");
      setWarningsAccepted(false);
    } catch {
      setPending(undefined);
      setFileError("El archivo no contiene un JSON válido.");
    }
  }

  async function confirm() {
    if (!pending) return;
    setSaving(true);
    try {
      await saveQuadrant(pending);
      setPending(undefined);
      if (input.current) input.current.value = "";
      await refresh();
    } catch (cause) {
      setFileError(
        cause instanceof Error ? cause.message : "No se pudo guardar",
      );
    } finally {
      setSaving(false);
    }
  }

  async function remove(quadrant: Quadrant) {
    if (
      !window.confirm(
        `¿Eliminar el cuadrante ${quadrant.year}-W${quadrant.week}?`,
      )
    )
      return;
    await removeQuadrant(quadrant.year, quadrant.week);
    await refresh();
  }

  return (
    <>
      <div className="notice quadrant-help">
        <Upload size={18} />
        <div>
          Convierte el PDF con la plantilla de ChatGPT y sube aquí el JSON. Los
          datos se guardan localmente en el backend, nunca en MySQL de
          producción.
        </div>
      </div>
      <section className="panel quadrant-import">
        <div className="explainable-heading">
          <h2>Importar cuadrante semanal</h2>
          <InfoTip text={helpFor("Importar cuadrante semanal")} />
        </div>
        <label className="file-drop">
          <Upload size={22} />
          <b>Seleccionar archivo JSON</b>
          <span>Formato AAAA-WNN.json · máximo 64 KB</span>
          <input
            ref={input}
            type="file"
            accept="application/json,.json"
            onChange={(event) => void readFile(event.target.files?.[0])}
          />
        </label>
        {fileError && <p className="form-error">{fileError}</p>}
        {pending && totals && (
          <div className="quadrant-preview">
            <div>
              <span>Semana</span>
              <b>
                {pending.year}-W{String(pending.week).padStart(2, "0")}
              </b>
            </div>
            <div>
              <span>Periodo</span>
              <b>
                {pending.weekStart} → {pending.weekEndExclusive}
              </b>
            </div>
            <div>
              <span>Comida</span>
              <b>{number(totals.FOOD)} h</b>
            </div>
            <div>
              <span>Amazon</span>
              <b>{number(totals.AMAZON)} h</b>
            </div>
            <div>
              <span>Call center</span>
              <b>{number(totals.CALL_CENTER)} h</b>
            </div>
            <div>
              <span>Turnos</span>
              <b>{pending.shifts?.length ?? 0}</b>
            </div>
          </div>
        )}
        {!!pending?.warnings?.length && (
          <div className="quadrant-warnings">
            <b>El archivo contiene avisos:</b>
            <ul>
              {pending.warnings.map((warning, index) => (
                <li key={index}>{formatQuadrantWarning(warning)}</li>
              ))}
            </ul>
            <label>
              <input
                type="checkbox"
                checked={warningsAccepted}
                onChange={(event) => setWarningsAccepted(event.target.checked)}
              />
              He revisado estos avisos
            </label>
          </div>
        )}
        {pending && (
          <button
            className="btn primary"
            disabled={
              saving || (!!pending.warnings?.length && !warningsAccepted)
            }
            onClick={() => void confirm()}
          >
            <CheckCircle2 size={16} />{" "}
            {saving ? "Validando…" : "Validar y guardar semana"}
          </button>
        )}
      </section>
      <section className="panel tablepanel quadrant-list">
        <div className="panelhead">
          <div>
            <div className="explainable-heading">
              <h2>Semanas guardadas</h2>
              <InfoTip text={helpFor("Semanas guardadas")} />
            </div>
            <span>{quadrants.length} cuadrantes disponibles</span>
          </div>
        </div>
        {loading ? (
          <p>Cargando cuadrantes…</p>
        ) : error ? (
          <p className="form-error">{error}</p>
        ) : quadrants.length === 0 ? (
          <p>No hay cuadrantes importados todavía.</p>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Semana</th>
                  <th>Periodo</th>
                  <th>Origen</th>
                  <th>Turnos</th>
                  <th>Avisos</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {quadrants.map((quadrant) => (
                  <tr key={`${quadrant.year}-${quadrant.week}`}>
                    <td>
                      <span className="shop">
                        {quadrant.year}-W
                        {String(quadrant.week).padStart(2, "0")}
                      </span>
                    </td>
                    <td>
                      {quadrant.weekStart} → {quadrant.weekEndExclusive}
                    </td>
                    <td>
                      {quadrant.weeklyHoursEstimated
                        ? "Estimada (mediana)"
                        : quadrant.source}
                    </td>
                    <td>
                      {quadrant.weeklyHoursEstimated
                        ? `${number(quadrant.weeklyHours ?? 0)} h est.`
                        : quadrant.shifts.length}
                    </td>
                    <td>
                      {quadrant.warnings.length ? (
                        <span className="warning">
                          {quadrant.warnings.length} pendientes
                        </span>
                      ) : (
                        <span className="check">Validado</span>
                      )}
                    </td>
                    <td className="quadrant-actions">
                      <button
                        className="btn"
                        onClick={() =>
                          onAnalyze(
                            quadrant.weekStart,
                            quadrant.weekEndExclusive,
                          )
                        }
                      >
                        Analizar semana
                      </button>
                      <button
                        className="icon-danger"
                        title="Eliminar cuadrante"
                        onClick={() => void remove(quadrant)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
