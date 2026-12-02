# Cuadrantes importados

Esta carpeta almacena los cuadrantes semanales normalizados que utiliza GO
Direction. Los archivos reales `*.json` están excluidos de Git.

Convención de nombre: `AAAA-WNN.json`, por ejemplo `2026-W38.json`.

Antes de guardar un cuadrante debe revisarse cualquier elemento incluido en
`warnings`. Las fechas usan `YYYY-MM-DD`, las horas `HH:mm` y el final del
intervalo semanal es exclusivo (lunes siguiente).

Actividades admitidas:

- `FOOD`: reparto de comida.
- `AMAZON`: reparto de paquetes Amazon.
- `CALL_CENTER`: trabajo de call center u oficina.

El archivo `quadrant-template.example.json` documenta el formato de importación.
