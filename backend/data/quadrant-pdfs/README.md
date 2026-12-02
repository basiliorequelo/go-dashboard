# Bandeja de PDF de cuadrantes

Copia aquí todos los PDF que quieras convertir y ejecuta, desde `backend`:

```bash
python3 scripts/import_quadrants.py
```

Los archivos `AAAA-WNN.json` se guardarán en `backend/data/quadrants`. Los PDF
de esta carpeta están excluidos de Git.

El importador está diseñado para la plantilla visual actual de GO Delivery. Si
las horas extraídas no coinciden con el total semanal impreso, el JSON incluirá
un aviso y la consola lo marcará para revisión.

Opciones útiles:

```bash
python3 scripts/import_quadrants.py --overwrite
python3 scripts/import_quadrants.py --year 2025
python3 scripts/import_quadrants.py --input /otra/carpeta
```
