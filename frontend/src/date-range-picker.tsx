import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, X } from "lucide-react";
import { DayPicker, type DateRange } from "react-day-picker";
import {
  addDays,
  differenceInCalendarDays,
  format,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
  subWeeks,
} from "date-fns";
import { es } from "date-fns/locale";
import "react-day-picker/style.css";
import "./date-range-picker.css";

const MAX_DAYS = 93;

const parseIso = (value: string) => {
  const [year, month, day] = value.split("-").map(Number);
  return startOfDay(new Date(year, month - 1, day, 12));
};
const iso = (value: Date) => format(value, "yyyy-MM-dd");

/** API: [from, toExclusive). UI: rango inclusivo [from, toInclusive]. */
const toInclusive = (toExclusive: string) => addDays(parseIso(toExclusive), -1);
const toExclusiveDate = (inclusiveTo: Date) => addDays(startOfDay(inclusiveTo), 1);

type PresetId =
  | "today"
  | "yesterday"
  | "last7"
  | "last14"
  | "last28"
  | "last30"
  | "thisWeek"
  | "lastWeek"
  | "thisMonth"
  | "lastMonth"
  | "custom";

type Preset = {
  id: PresetId;
  label: string;
  range: () => { from: Date; to: Date };
};

function buildPresets(today: Date): Preset[] {
  const monday = startOfWeek(today, { weekStartsOn: 1 });
  return [
    {
      id: "today",
      label: "Hoy",
      range: () => ({ from: today, to: today }),
    },
    {
      id: "yesterday",
      label: "Ayer",
      range: () => {
        const day = subDays(today, 1);
        return { from: day, to: day };
      },
    },
    {
      id: "last7",
      label: "Últimos 7 días",
      range: () => ({ from: subDays(today, 6), to: today }),
    },
    {
      id: "last14",
      label: "Últimos 14 días",
      range: () => ({ from: subDays(today, 13), to: today }),
    },
    {
      id: "last28",
      label: "Últimos 28 días",
      range: () => ({ from: subDays(today, 27), to: today }),
    },
    {
      id: "last30",
      label: "Últimos 30 días",
      range: () => ({ from: subDays(today, 29), to: today }),
    },
    {
      id: "thisWeek",
      label: "Esta semana",
      range: () => ({ from: monday, to: today }),
    },
    {
      id: "lastWeek",
      label: "Semana anterior",
      range: () => {
        const start = subWeeks(monday, 1);
        return { from: start, to: addDays(start, 6) };
      },
    },
    {
      id: "thisMonth",
      label: "Este mes",
      range: () => ({ from: startOfMonth(today), to: today }),
    },
    {
      id: "lastMonth",
      label: "Mes anterior",
      range: () => {
        const start = startOfMonth(subMonths(today, 1));
        return { from: start, to: addDays(startOfMonth(today), -1) };
      },
    },
  ];
}

function matchPreset(
  presets: Preset[],
  from?: Date,
  to?: Date,
): PresetId {
  if (!from || !to) return "custom";
  for (const preset of presets) {
    const range = preset.range();
    if (isSameDay(range.from, from) && isSameDay(range.to, to)) return preset.id;
  }
  return "custom";
}

function rangeError(from?: Date, to?: Date) {
  if (!from || !to) return "Elige fecha de inicio y fin";
  if (to < from) return "La fecha fin no puede ser anterior al inicio";
  const days = differenceInCalendarDays(to, from) + 1;
  if (days > MAX_DAYS) return `Máximo ${MAX_DAYS} días (ahora ${days})`;
  return "";
}

export function DateRangePicker({
  from,
  to,
  onApply,
  label = "Período",
}: {
  from: string;
  to: string;
  onApply: (from: string, to: string) => void;
  label?: string;
}) {
  const today = useMemo(() => startOfDay(new Date()), []);
  const presets = useMemo(() => buildPresets(today), [today]);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>(() => ({
    from: parseIso(from),
    to: toInclusive(to),
  }));
  const [fromText, setFromText] = useState(from);
  const [toText, setToText] = useState(iso(toInclusive(to)));
  const [month, setMonth] = useState(() => startOfMonth(parseIso(from)));
  const [pickerKey, setPickerKey] = useState(0);
  const [activePreset, setActivePreset] = useState<PresetId>("custom");
  const root = useRef<HTMLDivElement>(null);
  const labelId = useId();

  const syncDraft = (nextFrom: Date, nextTo: Date, presetId?: PresetId) => {
    const fromDate = startOfDay(nextFrom);
    const toDate = startOfDay(nextTo);
    setDraft({ from: fromDate, to: toDate });
    setFromText(iso(fromDate));
    setToText(iso(toDate));
    setMonth(startOfMonth(fromDate));
    setActivePreset(presetId ?? matchPreset(presets, fromDate, toDate));
  };

  useEffect(() => {
    if (open) return;
    const inclusiveTo = toInclusive(to);
    setDraft({ from: parseIso(from), to: inclusiveTo });
    setFromText(from);
    setToText(iso(inclusiveTo));
    setMonth(startOfMonth(parseIso(from)));
    setActivePreset(matchPreset(presets, parseIso(from), inclusiveTo));
  }, [from, to, open, presets]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const show = () => {
    const nextFrom = parseIso(from);
    const nextTo = toInclusive(to);
    syncDraft(nextFrom, nextTo);
    setPickerKey((value) => value + 1);
    setOpen(true);
  };

  const applyPreset = (preset: Preset) => {
    const range = preset.range();
    syncDraft(range.from, range.to, preset.id);
    setPickerKey((value) => value + 1);
  };

  const applyTypedDate = (field: "from" | "to", value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    const parsed = parseIso(value);
    if (Number.isNaN(parsed.getTime())) return;
    if (field === "from") {
      const nextTo = draft.to && draft.to >= parsed ? draft.to : parsed;
      syncDraft(parsed, nextTo, "custom");
    } else {
      const nextFrom = draft.from && draft.from <= parsed ? draft.from : parsed;
      syncDraft(nextFrom, parsed, "custom");
    }
  };

  const error = rangeError(draft.from, draft.to);
  const valid = !error;
  const dayCount =
    draft.from && draft.to
      ? differenceInCalendarDays(draft.to, draft.from) + 1
      : 0;

  const triggerToInclusive = toInclusive(to);

  return (
    <div className="date-range" ref={root}>
      <button
        className="date-trigger"
        type="button"
        onClick={() => (open ? setOpen(false) : show())}
        aria-expanded={open}
        aria-labelledby={labelId}
      >
        <CalendarDays size={17} />
        <span>
          <small id={labelId}>{label}</small>
          {format(parseIso(from), "d MMM yyyy", { locale: es })} —{" "}
          {format(triggerToInclusive, "d MMM yyyy", { locale: es })}
        </span>
        <ChevronDown size={15} />
      </button>
      {open && (
        <div className="date-popover" role="dialog" aria-label="Selector de período">
          <div className="date-popover-head">
            <div>
              <b>Período</b>
              <span>Elige un preset o un rango personalizado en el calendario</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Cerrar"
            >
              <X size={17} />
            </button>
          </div>

          <div className="date-popover-body">
            <aside className="date-preset-list">
              {presets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={activePreset === preset.id ? "active" : undefined}
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                className={activePreset === "custom" ? "active" : undefined}
                onClick={() => setActivePreset("custom")}
              >
                Personalizado
              </button>
            </aside>

            <div className="date-calendar-pane">
              <div className="date-inputs">
                <label>
                  <span>Desde</span>
                  <input
                    type="date"
                    value={fromText}
                    max={toText || undefined}
                    onChange={(event) => {
                      setFromText(event.target.value);
                      applyTypedDate("from", event.target.value);
                    }}
                  />
                </label>
                <i>→</i>
                <label>
                  <span>Hasta (incluido)</span>
                  <input
                    type="date"
                    value={toText}
                    min={fromText || undefined}
                    onChange={(event) => {
                      setToText(event.target.value);
                      applyTypedDate("to", event.target.value);
                    }}
                  />
                </label>
                <em className={dayCount > MAX_DAYS ? "bad" : undefined}>
                  {dayCount ? `${dayCount} día${dayCount === 1 ? "" : "s"}` : "—"}
                </em>
              </div>

              <DayPicker
                key={pickerKey}
                mode="range"
                selected={draft}
                month={month}
                onMonthChange={setMonth}
                onSelect={(range, triggerDate) => {
                  // Como Analytics: si el rango ya estaba completo, empieza uno nuevo.
                  if (draft.from && draft.to && triggerDate) {
                    const day = startOfDay(triggerDate);
                    setDraft({ from: day, to: undefined });
                    setFromText(iso(day));
                    setToText("");
                    setActivePreset("custom");
                    setMonth(startOfMonth(day));
                    return;
                  }
                  const next = range ?? { from: undefined, to: undefined };
                  setDraft(next);
                  setFromText(next.from ? iso(startOfDay(next.from)) : "");
                  setToText(next.to ? iso(startOfDay(next.to)) : "");
                  setActivePreset(
                    matchPreset(
                      presets,
                      next.from ? startOfDay(next.from) : undefined,
                      next.to ? startOfDay(next.to) : undefined,
                    ),
                  );
                  if (next.from) setMonth(startOfMonth(next.from));
                }}
                numberOfMonths={2}
                locale={es}
                weekStartsOn={1}
                disabled={
                  draft.from && !draft.to
                    ? [
                        { after: addDays(draft.from, MAX_DAYS - 1) },
                        { before: draft.from },
                      ]
                    : undefined
                }
              />

              {error && <p className="date-error">{error}</p>}
            </div>
          </div>

          <div className="date-actions">
            <button className="btn" type="button" onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button
              className="btn primary"
              type="button"
              disabled={!valid}
              onClick={() => {
                if (!draft.from || !draft.to) return;
                onApply(iso(draft.from), iso(toExclusiveDate(draft.to)));
                setOpen(false);
              }}
            >
              <Check size={15} /> Aplicar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
