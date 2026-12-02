#!/usr/bin/env python3
"""Convierte en lote los PDF de cuadrantes GO Delivery a JSON normalizado."""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

try:
    import pdfplumber
except ImportError:
    print("Falta pdfplumber. Instálalo con: python3 -m pip install pdfplumber", file=sys.stderr)
    raise SystemExit(2)


MONTHS = {
    "ene": 1,
    "feb": 2,
    "mar": 3,
    "abr": 4,
    "may": 5,
    "jun": 6,
    "jul": 7,
    "ago": 8,
    "sept": 9,
    "sep": 9,
    "oct": 10,
    "nov": 11,
    "dic": 12,
}
TIME_RE = re.compile(r"\d{1,2}:\d{2}")
DATE_RE = re.compile(r"(\d{1,2})-([a-záéíóú]+)", re.IGNORECASE)
VEHICLE_RE = re.compile(r"(?:\d+\s*cc|CALL|MENOR|125|49)", re.IGNORECASE)


def minutes(value: str) -> int:
    hours, mins = map(int, value.split(":"))
    return hours * 60 + mins


def duration(start: str, end: str) -> float:
    result = (minutes(end) - minutes(start)) % (24 * 60)
    return result / 60


def printed_hours(value: str) -> float:
    hours, mins = map(int, value.split(":"))
    return hours + mins / 60


def metadata_year(metadata: dict[str, Any]) -> int | None:
    raw = str(metadata.get("CreationDate", ""))
    match = re.search(r"(?:D:)?(20\d{2})", raw)
    return int(match.group(1)) if match else None


def clean_name(text: str) -> str:
    for line in text.splitlines():
        candidate = " ".join(line.strip().split())
        if candidate and not VEHICLE_RE.fullmatch(candidate):
            return candidate.upper()
    return ""


def load_aliases(input_dir: Path) -> dict[str, str]:
    target = input_dir / "rider-aliases.json"
    if not target.exists():
        return {}
    value = json.loads(target.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise ValueError("rider-aliases.json debe contener un objeto")
    return {str(key): str(name).strip().upper() for key, name in value.items()}


def extract_pdf(pdf_path: Path, forced_year: int | None, aliases: dict[str, str]) -> dict[str, Any]:
    warnings: list[str] = []
    with pdfplumber.open(pdf_path) as document:
        if len(document.pages) != 1:
            raise ValueError("el cuadrante debe tener exactamente una página")
        page = document.pages[0]
        words = page.extract_words(x_tolerance=1, y_tolerance=2, keep_blank_chars=False)
        full_text = page.extract_text() or ""

        week_match = re.search(r"SEMANA\s+(\d{1,2})", full_text, re.IGNORECASE)
        if not week_match:
            raise ValueError("no se encontró el número de semana")
        week = int(week_match.group(1))

        date_words = []
        for word in words:
            match = DATE_RE.fullmatch(word["text"])
            if match and word["top"] < page.height * 0.22:
                month = MONTHS.get(match.group(2).lower())
                if month:
                    date_words.append((word["x0"], int(match.group(1)), month))
        date_words = sorted({(round(x, 1), day, month) for x, day, month in date_words})
        if len(date_words) < 7:
            raise ValueError("no se encontraron las siete fechas de la semana")

        year = forced_year or metadata_year(document.metadata or {})
        if not year:
            raise ValueError("no se pudo determinar el año; usa --year")
        first_day, first_month = date_words[0][1], date_words[0][2]
        week_start = date(year, first_month, first_day)
        if week_start.isocalendar().week != week:
            warnings.append(
                f"La fecha inicial {week_start.isoformat()} no coincide con la semana ISO {week}."
            )

        # Coordenadas relativas de la plantilla: 14 celdas (comida/cena por día).
        grid_left = page.width * 0.2503
        grid_right = page.width * 0.8130
        slot_width = (grid_right - grid_left) / 14
        summary_id_left = page.width * 0.818
        summary_id_right = page.width * 0.836
        total_left = page.width * 0.837
        total_right = page.width * 0.870

        rider_markers = [
            word
            for word in words
            if summary_id_left <= word["x0"] <= summary_id_right
            and word["text"].isdigit()
        ]
        rider_markers.sort(key=lambda item: item["top"])
        if not rider_markers:
            raise ValueError("no se encontraron filas de riders")

        shifts: list[dict[str, Any]] = []
        mappings: list[dict[str, Any]] = []
        for index, marker in enumerate(rider_markers):
            rider_number = int(marker["text"])
            band_top = marker["top"] - 4
            band_bottom = (
                rider_markers[index + 1]["top"] - 4
                if index + 1 < len(rider_markers)
                else marker["bottom"] + 16
            )
            total_tokens = [
                word["text"]
                for word in words
                if total_left <= word["x0"] <= total_right
                and band_top <= word["top"] < band_bottom
                and TIME_RE.fullmatch(word["text"])
            ]
            expected = printed_hours(total_tokens[0]) if total_tokens else 0
            if expected == 0:
                continue

            crop = page.crop((page.width * 0.059, band_top, page.width * 0.119, band_bottom))
            source_name = clean_name(crop.extract_text(x_tolerance=1, y_tolerance=2) or "")
            rider_name = aliases.get(str(rider_number), source_name or f"RIDER {rider_number}")
            if rider_name != source_name:
                warnings.append(
                    f"Rider {rider_number}: '{source_name}' normalizado como '{rider_name}' mediante aliases."
                )
            mappings.append(
                {
                    "riderId": rider_number,
                    "riderName": rider_name,
                    "sourceName": source_name,
                }
            )

            cells: dict[int, list[dict[str, Any]]] = defaultdict(list)
            for word in words:
                center = (word["x0"] + word["x1"]) / 2
                if (
                    grid_left <= center < grid_right
                    and band_top <= word["top"] < band_bottom
                ):
                    slot = max(0, min(13, int((center - grid_left) // slot_width)))
                    cells[slot].append(word)

            calculated = 0.0
            for slot, cell_words in sorted(cells.items()):
                times = [
                    word["text"]
                    for word in sorted(cell_words, key=lambda item: item["x0"])
                    if TIME_RE.fullmatch(word["text"])
                ]
                if not times:
                    continue
                if len(times) != 2:
                    warnings.append(
                        f"Rider {rider_number}, celda {slot + 1}: se esperaban dos horas y se encontraron {len(times)}."
                    )
                    continue
                start, end = times
                day_date = week_start + timedelta(days=slot // 2)
                end_date = day_date + (timedelta(days=1) if minutes(end) <= minutes(start) else timedelta())
                tokens = [word["text"] for word in cell_words]
                activity = (
                    "AMAZON"
                    if any("📦" in token for token in tokens)
                    else "CALL_CENTER"
                    if any("☎" in token for token in tokens)
                    else "FOOD"
                )
                calculated += duration(start, end)
                shifts.append(
                    {
                        "riderName": rider_name,
                        "date": day_date.isoformat(),
                        "start": start.zfill(5),
                        "endDate": end_date.isoformat(),
                        "end": end.zfill(5),
                        "activity": activity,
                    }
                )

            if abs(calculated - expected) > 0.01:
                warnings.append(
                    f"Rider {rider_number} ({rider_name}): total extraído {calculated:.2f} h; total impreso {expected:.2f} h."
                )

        return {
            "schemaVersion": 1,
            "week": week,
            "year": year,
            "weekStart": week_start.isoformat(),
            "weekEndExclusive": (week_start + timedelta(days=7)).isoformat(),
            "timezone": "Europe/Madrid",
            "source": pdf_path.name,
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
    parser.add_argument("--year", type=int, help="Año forzado si el PDF no lo identifica correctamente")
    parser.add_argument("--overwrite", action="store_true")
    args = parser.parse_args()
    args.input.mkdir(parents=True, exist_ok=True)
    args.output.mkdir(parents=True, exist_ok=True)
    aliases = load_aliases(args.input)
    pdfs = sorted(args.input.glob("*.pdf"))
    if not pdfs:
        print(f"No hay PDF en {args.input}")
        return 0

    generated = skipped = failed = 0
    for pdf_path in pdfs:
        try:
            quadrant = extract_pdf(pdf_path, args.year, aliases)
            target = args.output / f"{quadrant['year']}-W{quadrant['week']:02d}.json"
            if target.exists() and not args.overwrite:
                print(f"- {pdf_path.name}: omitido; ya existe {target.name}")
                skipped += 1
                continue
            target.write_text(
                json.dumps(quadrant, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
            status = "AVISOS" if quadrant["warnings"] else "OK"
            print(
                f"- {pdf_path.name}: {status} -> {target.name} "
                f"({len(quadrant['shifts'])} turnos, {len(quadrant['warnings'])} avisos)"
            )
            generated += 1
        except Exception as error:
            print(f"- {pdf_path.name}: ERROR: {error}", file=sys.stderr)
            failed += 1
    print(f"Resultado: {generated} generados, {skipped} omitidos, {failed} errores")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
