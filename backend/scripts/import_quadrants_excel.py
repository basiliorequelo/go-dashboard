#!/usr/bin/env python3
"""Genera un JSON por pestaña semanal desde el Excel de cuadrantes."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from datetime import date, datetime, time, timedelta
from pathlib import Path
from typing import Any

try:
    from openpyxl import load_workbook
    from openpyxl.utils import column_index_from_string
except ImportError:
    print("Falta openpyxl. Ejecuta: python3 -m pip install -r requirements-quadrants.txt", file=sys.stderr)
    raise SystemExit(2)


CELL_RE = re.compile(r"ISNUMBER\(([A-Z]+)(\d+)\)")


def as_time(value: Any) -> time | None:
    if isinstance(value, time):
        return value
    if isinstance(value, datetime):
        return value.time()
    if isinstance(value, (int, float)) and 0 <= value < 1:
        seconds = round(value * 86400) % 86400
        return time(seconds // 3600, (seconds % 3600) // 60)
    if isinstance(value, str):
        match = re.fullmatch(r"(\d{1,2}):(\d{2})", value.strip())
        if match:
            return time(int(match.group(1)), int(match.group(2)))
    return None


def format_time(value: time) -> str:
    return f"{value.hour:02d}:{value.minute:02d}"


def hours_between(start: time, end: time) -> float:
    start_minutes = start.hour * 60 + start.minute
    end_minutes = end.hour * 60 + end.minute
    return ((end_minutes - start_minutes) % 1440) / 60


def cached_hours(value: Any) -> float | None:
    if isinstance(value, timedelta):
        return value.total_seconds() / 3600
    if isinstance(value, time):
        return value.hour + value.minute / 60 + value.second / 3600
    if isinstance(value, (int, float)):
        return float(value) * 24
    return None


def sheet_dates(sheet: Any) -> list[date]:
    values: set[date] = set()
    for row in sheet.iter_rows():
        for cell in row:
            if isinstance(cell.value, datetime):
                candidate = cell.value.date()
                if 2020 <= candidate.year <= 2100:
                    values.add(candidate)
    ordered = sorted(values)
    for index in range(max(0, len(ordered) - 6)):
        block = ordered[index : index + 7]
        if len(block) == 7 and all(
            block[position] == block[0] + timedelta(days=position)
            for position in range(7)
        ):
            return block
    raise ValueError("no se encontraron siete fechas consecutivas")


def activity(marker: Any) -> str:
    value = str(marker or "").upper()
    if "📦" in value or value.strip() == "Z":
        return "AMAZON"
    if "☎" in value or value.strip() == "C":
        return "CALL_CENTER"
    return "FOOD"


def rider_rows(sheet: Any) -> list[tuple[int, int, int, str, list[tuple[str, str]]]]:
    rows = []
    for row_number in range(1, sheet.max_row + 1):
        rider_number = sheet.cell(row_number, 2).value
        if not isinstance(rider_number, int):
            continue
        formula = None
        for cell in sheet[row_number]:
            if isinstance(cell.value, str) and "ISNUMBER(" in cell.value:
                formula = cell.value
                break
        if not formula:
            continue
        references = CELL_RE.findall(formula)
        if len(references) < 28 or len(references) % 2:
            continue
        pairs = [
            (references[index][0], references[index + 1][0])
            for index in range(0, 28, 2)
        ]
        time_row = int(references[0][1])
        rows.append((row_number, time_row, rider_number, str(sheet.cell(row_number, 1).value or "").strip().upper(), pairs))
    return rows


def extract_sheet(formula_sheet: Any, value_sheet: Any, source: str) -> dict[str, Any]:
    dates = sheet_dates(formula_sheet)
    week_start = dates[0]
    warnings: list[str] = []
    rows = rider_rows(formula_sheet)
    active_names = [name for row, time_row, number, name, pairs in rows if name]
    duplicate_names = {name for name, count in Counter(active_names).items() if count > 1}
    shifts: list[dict[str, Any]] = []
    mappings: list[dict[str, Any]] = []

    for header_row, time_row, rider_number, source_name, pairs in rows:
        canonical_name = source_name or f"RIDER {rider_number}"
        if canonical_name in duplicate_names:
            same_name_numbers = [number for _, _, number, name, _ in rows if name == source_name]
            if rider_number != min(same_name_numbers):
                canonical_name = f"{canonical_name} {rider_number}"
                warnings.append(
                    f"Nombre duplicado '{source_name}'; rider {rider_number} guardado como '{canonical_name}'."
                )
        calculated = 0.0
        for slot, (start_column, end_column) in enumerate(pairs):
            start_index = column_index_from_string(start_column)
            end_index = column_index_from_string(end_column)
            start = as_time(formula_sheet.cell(time_row, start_index).value)
            end = as_time(formula_sheet.cell(time_row, end_index).value)
            if start is None and end is None:
                continue
            if start is None or end is None:
                warnings.append(
                    f"Rider {rider_number}, {dates[slot // 2].isoformat()}, celda {slot + 1}: turno incompleto."
                )
                continue
            day = dates[slot // 2]
            crosses_midnight = (end.hour, end.minute) <= (start.hour, start.minute)
            end_date = day + (timedelta(days=1) if crosses_midnight else timedelta())
            calculated += hours_between(start, end)
            marker = formula_sheet.cell(time_row, start_index - 1).value
            shifts.append(
                {
                    "riderName": canonical_name,
                    "date": day.isoformat(),
                    "start": format_time(start),
                    "endDate": end_date.isoformat(),
                    "end": format_time(end),
                    "activity": activity(marker),
                }
            )

        # La columna que contiene la fórmula SUM conserva su valor calculado en el libro.
        formula_cell = next(
            cell
            for cell in formula_sheet[header_row]
            if isinstance(cell.value, str) and "ISNUMBER(" in cell.value
        )
        expected = cached_hours(value_sheet.cell(header_row, formula_cell.column).value)
        if expected is not None and abs(calculated - expected) > 0.01:
            warnings.append(
                f"Rider {rider_number} ({canonical_name}): extraído {calculated:.2f} h; total Excel {expected:.2f} h."
            )
        if calculated > 0:
            mappings.append(
                {
                    "riderId": rider_number,
                    "riderName": canonical_name,
                    "sourceName": source_name,
                }
            )

    return {
        "schemaVersion": 1,
        "week": week_start.isocalendar().week,
        "year": week_start.isocalendar().year,
        "weekStart": week_start.isoformat(),
        "weekEndExclusive": (week_start + timedelta(days=7)).isoformat(),
        "timezone": "Europe/Madrid",
        "source": f"{source} · {formula_sheet.title}",
        "hourlyCost": 11,
        "riderMappings": mappings,
        "shifts": shifts,
        "fixedMonthlyStaff": [
            {"name": "EDELMIRA", "grossMonthlyCost": 750},
            {"name": "MARÍA JOSÉ", "grossMonthlyCost": 750},
        ],
        "warnings": warnings,
    }


def main() -> int:
    backend = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=backend / "data/quadrant-pdfs")
    parser.add_argument("--output", type=Path, default=backend / "data/quadrants")
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()
    books = sorted(args.input.glob("*.xlsx"))
    if not books:
        print(f"No hay archivos XLSX en {args.input}")
        return 0
    args.output.mkdir(parents=True, exist_ok=True)
    generated = skipped = failed = 0

    for book in books:
        print(f"Libro: {book.name}")
        formulas = load_workbook(book, data_only=False, read_only=False)
        values = load_workbook(book, data_only=True, read_only=False)
        for sheet_name in formulas.sheetnames:
            try:
                quadrant = extract_sheet(formulas[sheet_name], values[sheet_name], book.name)
                target = args.output / f"{quadrant['year']}-W{quadrant['week']:02d}.json"
                if target.exists() and not args.overwrite:
                    print(f"- {sheet_name}: omitida; ya existe {target.name}")
                    skipped += 1
                    continue
                target.write_text(
                    json.dumps(quadrant, ensure_ascii=False, indent=2) + "\n",
                    encoding="utf-8",
                )
                status = "AVISOS" if quadrant["warnings"] else "OK"
                print(
                    f"- {sheet_name}: {status} -> {target.name} "
                    f"({len(quadrant['shifts'])} turnos, {len(quadrant['warnings'])} avisos)"
                )
                generated += 1
            except Exception as error:
                print(f"- {sheet_name}: ERROR: {error}", file=sys.stderr)
                failed += 1
    print(f"Resultado: {generated} generados, {skipped} omitidos, {failed} errores")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
