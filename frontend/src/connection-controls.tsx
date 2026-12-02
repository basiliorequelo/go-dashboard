export function ConnectionControls({
  live,
  setLive,
  loading,
  error,
}: {
  live: boolean;
  setLive: (value: boolean) => void;
  loading: boolean;
  error?: string;
}) {
  return (
    <div className="connection-controls">
      <label>
        Fuente{" "}
        <select
          value={live ? "live" : "demo"}
          onChange={(event) => setLive(event.target.value === "live")}
        >
          <option value="demo">Demo local</option>
          <option value="live">MySQL real</option>
        </select>
      </label>
      <span className={error ? "connection-error" : "connection-state"}>
        {error ??
          (loading ? "Consultando…" : live ? "Datos reales" : "Datos demo")}
      </span>
    </div>
  );
}
