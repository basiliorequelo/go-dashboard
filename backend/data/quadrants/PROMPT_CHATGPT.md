# Instrucción para convertir un cuadrante PDF a JSON

Adjunta el PDF del cuadrante y pega la instrucción entregada en este archivo.
La respuesta debe guardarse con el nombre `AAAA-WNN.json`.

No confirmes el cuadrante si el resultado contiene elementos en `warnings` sin
revisar.

## Prompt

Analiza el PDF de cuadrante que adjunto y conviértelo a un único objeto JSON
válido para GO Direction.

Reglas obligatorias:

1. Devuelve exclusivamente JSON, sin bloque Markdown, explicaciones ni texto
   antes o después.
2. No inventes nombres, fechas, horarios ni actividades. Si una celda no se
   puede leer con seguridad, no adivines: añádela a `warnings` indicando rider,
   fecha y motivo.
3. Conserva cada tramo de trabajo por separado. No devuelvas solamente totales
   semanales.
4. Usa fechas `YYYY-MM-DD`, horas de 24 horas `HH:mm` y zona horaria
   `Europe/Madrid`.
5. La semana comienza el lunes incluido y termina el lunes siguiente excluido.
6. Clasifica cada turno únicamente como `FOOD`, `AMAZON` o `CALL_CENTER`.
7. Si un turno cruza medianoche, indica en `endDate` el día siguiente.
8. No incluyas vacaciones, descansos o celdas vacías como turnos.
9. Edelmira y María José no son riders por horas: inclúyelas en
   `fixedMonthlyStaff` con `grossMonthlyCost: 750`, sin inventar turnos.
10. Usa `hourlyCost: 11`, salvo que yo indique expresamente otro coste.
11. Comprueba que la duración de cada turno sea positiva y que todas las fechas
    pertenezcan al intervalo semanal.
12. Incluye nombres exactamente como aparecen en el PDF y utiliza este formato:

{
  "schemaVersion": 1,
  "week": 38,
  "year": 2026,
  "weekStart": "2026-09-14",
  "weekEndExclusive": "2026-09-21",
  "timezone": "Europe/Madrid",
  "source": "nombre-del-archivo.pdf",
  "hourlyCost": 11,
  "shifts": [
    {
      "riderName": "NOMBRE",
      "date": "2026-09-14",
      "start": "13:00",
      "endDate": "2026-09-14",
      "end": "16:30",
      "activity": "FOOD"
    }
  ],
  "fixedMonthlyStaff": [
    { "name": "EDELMIRA", "grossMonthlyCost": 750 },
    { "name": "MARÍA JOSÉ", "grossMonthlyCost": 750 }
  ],
  "warnings": []
}

Sustituye completamente los valores de ejemplo por los datos reales del PDF.
Antes de responder, verifica las sumas de horas por persona y por actividad
contra los totales visibles en el documento, si existen. Si no coinciden,
descríbelo en `warnings` y no ajustes las horas artificialmente.
