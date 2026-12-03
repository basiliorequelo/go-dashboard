# Glosario de métricas y cálculos

Este documento es la referencia funcional de GO Direction. Su finalidad es que
cualquier cifra del dashboard pueda reconstruirse y que un cambio de código no
altere silenciosamente una regla de negocio.

**En el panel:** menú **Ayuda / Glosario** (copia servida desde
`frontend/public/glosario.md`; al hacer `npm run build` se sincroniza desde este
archivo). Un tercero con acceso al dashboard puede consultarlo sin Cursor.

## Convenciones generales

- Los intervalos son semiabiertos: `desde` está incluido y `hasta` está
  excluido. La semana `2026-10-19 → 2026-10-26` contiene desde el lunes 19 a las
  00:00 hasta justo antes del lunes 26 a las 00:00.
- Las agrupaciones visibles utilizan `Europe/Madrid`. MySQL almacena las fechas
  en UTC y el backend las convierte antes de agrupar.
- Solo se cuentan los estados incluidos en `DB_COMPLETED_STATUSES`.
- `GO_RIDERS`, `STORE_RIDERS` y `PICKUP_IN_STORE` describen quién entrega el
  pedido. No describen quién lo introdujo.
- El origen se divide en `Entró por GO` y `Introducido por tienda`.
- Salvo indicación contraria, los importes se redondean a dos decimales para
  mostrarlos; los cálculos internos conservan más precisión.

## Etiquetas de fiabilidad

| Etiqueta | Significado |
| --- | --- |
| Real | Dato leído de MySQL sin una estimación económica adicional. |
| Calculado | Operación determinista sobre datos reales y una regla verificada. |
| Estimado | Depende de una aproximación, por ejemplo usar ETA o imputar capacidad compartida. |
| Manual | Procede de un cuadrante o registro introducido por el usuario. |
| No disponible | No existe una fuente verificada suficiente. No debe sustituirse por cero. |

## Pedidos y fechas

### Pedido completado

Pedido único cuyo estado pertenece a `DB_COMPLETED_STATUSES` y cuya fecha cae en
el intervalo seleccionado.

### Pedidos creados por hora

Número de pedidos agrupados por la hora local de `order.created`. Representa
demanda comercial: cuándo compra el cliente.

### Entregas estimadas por hora

Número de pedidos agrupados por la hora local de `order.ETA`. Representa una
aproximación de cuándo se necesita capacidad. No es la hora real de entrega.
`order.updated` no se utiliza como entrega real porque puede cambiar después.

## Modalidad y origen

Las comisiones se resuelven mediante una matriz de dos dimensiones:

| Origen | Entrega | Campo de tarifa |
| --- | --- | --- |
| Entró por GO | `GO_RIDERS` | `rate.managedByGoFee` |
| Entró por GO | `STORE_RIDERS` | `rate.deliveryStoreFee` |
| Entró por GO | `PICKUP_IN_STORE` | `rate.pickupInStoreFee` |
| Introducido por tienda | `GO_RIDERS` | `rate.deliveryGoFee` |
| Introducido por tienda | `STORE_RIDERS` | Sin comisión GO |
| Introducido por tienda | `PICKUP_IN_STORE` | Sin comisión GO |

La tarifa se obtiene de la relación actual `store.rateId → rate.id`. Como el
pedido no conserva un snapshot de tarifa, esto no demuestra por sí solo cuál
era la tarifa histórica cuando se creó.

## Subtotal

Valor de productos del pedido antes de comisión y envío. Es volumen vendido por
el restaurante, no ingreso íntegro de GO.

## Comisión

Depende de `rate.storeFeeType`:

- `PERCENT`: `subtotal comisionable × porcentaje / 100`.
- `FIXED`: `número de pedidos elegibles × importe fijo`.

Ejemplo: si Telepizza tiene una tarifa fija de 5,10 € para los pedidos que
entrega GO, 64 pedidos elegibles producen `64 × 5,10 € = 326,40 €`, con
independencia de su subtotal.

La comisión total es:

`comisión GO_RIDERS + comisión STORE_RIDERS + comisión PICKUP_IN_STORE`

## Delivery fee GO

Envío reconocido para GO solamente cuando la modalidad es `GO_RIDERS`. Una
incidencia verificada como responsabilidad de GO excluye ese envío reconocido.
El envío de `STORE_RIDERS` pertenece a la tienda y `PICKUP_IN_STORE` no genera
envío GO.

Comisión y delivery fee son conceptos distintos y siempre se muestran
separados.

## Ingreso comercial GO

`comisión + delivery fee GO reconocido`

No equivale a caja cobrada ni a beneficio neto.

## Horas del cuadrante

Fuente: turnos del JSON de cuadrante (`shiftHours` = fin − inicio, puede cruzar
medianoche). Se excluyen días marcados como sin servicio.

### Qué entra en el coste laboral

En el **margen** (Flota / Restaurantes / Anual) el coste laboral es **unificado**:
todas las horas billables de riders (`FOOD` + `Amazon` + `call` de riders)
cuentan igual. No hay una línea de margen “solo FOOD” frente a “solo CALL”.

Las horas de **Edelmira / María José / Maribel** (María Isabel Mejías) no
entran en el €/h: su coste sale **solo** de la rejilla de gastos fijos
(activar / importe). En transferencias de nómina bancaria **hay que sacar a
Maribel** del total de riders (p. ej. sep-2026: 985,10 € en el lote ruralvía).

Para mapas de cobertura y productividad se siguen usando horas `FOOD` (capacidad
de reparto), pero eso no redefine el coste laboral del margen.

### Cómo se valoran las horas (modo real, por defecto)

Código: `frontend/src/labor-cost.ts` + fichas en `rider-contracts.ts`.

Por rider y semana solapada con el rango:

1. `horas totales` = suma de turnos billables del rider en el rango.
2. `horas contratadas del tramo` = `CTP_semanal × (días_solape / 7)`.
3. Reparto:
   - `horas contratadas = min(horas totales, horas contratadas del tramo)`
   - `horas extra = max(0, horas totales − horas contratadas del tramo)`
4. Coste:
   - contratadas × **9,91 €/h** (simulación: 7,50 + SS ~32 %)
   - extras × **7,50 €/h** (**sin SS**: modelo de pago en metálico / cash-like)

**Sí: las extras se tienen en cuenta y se pagan sin coste de SS** en el modo
real. Con CTP bajos (2–8 h/semana) casi todo el cuadrante cae en extras.

Si el rider **no tiene ficha de contrato**, todas sus horas cuentan como extra
(7,50 €/h).

### Tarifas: simulación vs cash

Fuente ampliada: informe
`Coste_Real_Cuadrante_W48_Ahora_vs_Convenio.pdf` (Escritorio; semana 48 ·
23–29 nov 2026 · Utrera / Top Innova). Documento orientativo; no sustituye
nómina ni gestoría.

| Concepto | Dashboard / PDF (simulación) | Referencia operativa |
| --- | --- | --- |
| Extra / metálico (sin SS) | **7,50 €/h** | **6,80 €/h** |
| Contratada + SS | **9,91 €/h** (= 7,50 + 2,41) | ≈ **8,98 €/h** (= 6,80 × 1,3207) si se alineara |
| Convenio Sevilla Nivel 4 (bruto) | **10,66 €/h** | — |
| Convenio + SS | **14,08 €/h** (= 10,66 + 3,42) | — |

#### De dónde sale cada cifra (como en el PDF)

**6,80 €/h (cash operativo)**  
**No se calcula en el dashboard.** Dirección declaró que la hora que se paga
hoy **no es 7,50 sino 6,80**. El PDF y el glosario lo usan como referencia; las
tablas de simulación **no se recalcularon** a 6,80. Si se valorase a 6,80, el
bloque metálico bajaría ~**10,7 %** respecto a las cifras a 7,50.

**7,50 €/h (simulación)**  
Base bruta del modelo teórico «ahora» (dashboard y PDF). Se conserva a
propósito para comparar escenarios sin mezclar cash y simulación.

**2,41 €/h SS (simulación actual)**  
`32,07 %` del bruto 7,50. Incluye, a efectos del informe: CC + MEI +
desempleo + FOGASA + FP + AT/EP (Orden cotización 2025 + AT/EP CNAE 56
1,50 %; contratos indefinidos). Solo aplica a horas **dentro del CTP**.

**9,91 €/h contratada (simulación)**  
`7,50 + 2,41 = 9,91` (= `7,50 × 1,3207`).

**10,66 €/h convenio**  
Hostelería Sevilla 2025–2028, **Nivel 4 Rider**; `salario anual ÷ 1.800 h/año`
(16 mensualidades equivalentes).

**3,42 €/h SS convenio**  
`32,07 %` de 10,66.

**14,08 €/h contratada convenio**  
`10,66 + 3,42 = 14,08`.

**Extras en el PDF (ambos escenarios)**  
Siempre **7,50 €/h metálico sin SS** en la simulación (también si se pasa a
convenio: solo sube el bloque contratado). Cash real declarado: 6,80.

Fórmulas del PDF (simulación 7,50):

```
ahora     = h_SS×7,50 + h_SS×2,41 + h_extra×7,50
convenio  = h_SS×10,66 + h_SS×3,42 + h_extra×7,50
```

con `h_SS = min(W, C)` y `h_extra = max(0, W − C)` (`W` = horas trabajadas,
`C` = CTP semanal). Fuente CTP: vida laboral CCC Top Innova Utrera
(`Nº TRAB 2026`, `CTP × 40`); fichas en `rider-contracts.ts`. Manuel Ayala
asimilado a Adrián Melitón = **2 h/semana**. Sin ficha CTP, el dash contaba
todas las horas como extra (error que inflaba el desvío vs administración).

### Caso de referencia: cuadrante semana 48 (simulación 7,50)

Totales del PDF (todas las horas del cuadrante, no solo FOOD):

| Bloque | Horas | Bruto € | SS € | Extra metálico € | Total € |
| --- | ---: | ---: | ---: | ---: | ---: |
| Actual — contratadas | 68 | 510,00 | 163,56 | — | 673,56 |
| Actual — extras | 269,25 | — | 0 | 2.019,38 | 2.019,38 |
| **Total actual** | **337,25** | **510,00** | **163,56** | **2.019,38** | **2.692,93** |
| Convenio — contratadas | 68 | 724,70 | 232,41 | — | 957,11 |
| Convenio — extras | 269,25 | — | 0 | 2.019,38 | 2.019,38 |
| **Total convenio** | **337,25** | **724,70** | **232,41** | **2.019,38** | **2.976,49** |

- Diferencia al pasar a convenio: **+283,56 €** (solo bloque contratado).
- Media simulación: actual **~7,98 €/h** · convenio **~8,83 €/h**.
- Casi todas las horas son extra (269,25 de 337,25) por CTP bajos.

### Rotación, bajas voluntarias y finiquitos

Indicación de dirección: ~**95 %** de las bajas son **voluntarias** → no hay
indemnización de despido; sí hay **finiquito** (sobre todo vacaciones no
disfrutadas según CTP, y pagas extras proporcionales si no iban ya en el
precio/hora).

| Concepto al salir | ¿Baja voluntaria? | Notas |
| --- | --- | --- |
| Días trabajados del mes | Sí | Salario hasta el último día |
| Vacaciones no disfrutadas | Sí (obligatorio) | 30 días/año prorrateados según jornada contratada |
| Pagas extras proporcionales | Sí* | *Solo si no iban ya prorrateadas en nómina / €/h |
| Horas extras u otros adeudos | Sí | Lo pendiente |
| Indemnización despido (20/33 días) | No | Solo en despido |

Hipótesis numérica del finiquito en el PDF: bruto ref. **7,50 €/h** ×
`(CTP × 40)`; vacaciones 30 días/año; 2 pagas extras proporcionales. Si el
cash es 6,80 o las pagas ya van en el €/h, el finiquito real sería algo menor.

Volumen (vidas laborales CCC):

| Indicador | 2025 | 2026 ene–oct |
| --- | ---: | ---: |
| Bajas | 21 | 25 |
| Duración mediana del que se va | 96 días | 39 días |
| Salidas ≤ 30 días | 3 (14 %) | 10 (40 %) |
| Salidas ≤ 90 días | 10 (48 %) | 19 (76 %) |
| h/sem medias al salir | 7,6 h | 4,5 h |

Coste estimado (95 % voluntarias → solo liquidación):

| Concepto | 2025 | 2026 ene–oct | 2026 anualizado |
| --- | ---: | ---: | ---: |
| Finiquitos (vacaciones + pagas) | 6.215 € | 3.077 € | 3.692 € |
| Media por baja | ~296 € | ~123 € | — |
| Escenario mixto 95 % vol. + 5 % despido objetivo | 6.292 € | 3.113 € | 3.735 € |

Referencia masa salarial tipo ~**46.357 €/año** (orden de magnitud: plantilla ×
horas × 7,50 + SS): finiquitos 2025 ≈ **13,4 %**; 2026 anualizado ≈ **8,0 %**.

**Conclusión del PDF:** hay que liquidar vacaciones según CTP, pero sin
indemnización en ~95 % de casos. El peso fuerte sigue en la **hora del
cuadrante**; la rotación duele más por cobertura, formación y gestión que por
el finiquito. En 2026 la media por baja baja porque salen con menos CTP y
menos antigüedad.

Fuentes del informe: cuadrante `2026-W48.json`; CTP `workers.json` / vida
laboral; convenio Hostelería Sevilla Nivel 4; SS Orden 2025 + AT/EP CNAE 56;
rotación VIDA LABORAL CCC 2025 y 2026 (ene–oct).

### Modo plano

Si activas el check de coste plano: `todas las horas × tarifa plana` (sin
separar contratadas/extras).

### Plus de productividad

Se suma al coste laboral:

- **Real:** por turno FOOD, `max(0, pedidos_ETA − 11) × 0,40 €`.
- **Fijo mensual:** media editable (p. ej. 200 €/mes) prorrateada al rango.

## Coste de riders imputado a un restaurante

La imputación a tienda usa sobre todo capacidad `FOOD` por franja ETA (para no
cargar Amazon/call a un local). El bloque de **rentabilidad del período** carga
el **coste laboral completo** (cuadrante + plus) + fijos.

1. Se divide cada turno `FOOD` entre las horas de reloj que solapa.
2. En cada franja: `horas rider × tarifa efectiva (blended del modo activo)`.
3. MySQL aporta pedidos `GO_RIDERS` por restaurante y hora local de `order.ETA`.
4. El coste de la franja se reparte proporcional a pedidos de cada restaurante.
5. Se suman las participaciones del restaurante.

`coste imputado(R,F) = coste riders(F) × pedidos GO(R,F) / pedidos GO totales(F)`

No se imputan costes a `STORE_RIDERS` ni a `PICKUP_IN_STORE`.

## Horas equivalentes imputadas

`horas equivalentes(R,F) = horas rider(F) × pedidos GO(R,F) / pedidos GO totales(F)`

No significa que un rider haya trabajado solo para ese restaurante.

## Capacidad sin pedidos GO (idle)

Franjas con horas de capacidad pero sin pedidos `GO_RIDERS` por ETA. Ese coste
queda como idle de flota, no se fuerza a un restaurante concreto.

En rentabilidad del período: `coste laboral = imputado + idle (+ plus)`.

## Margen operativo estimado por restaurante

`ingreso comercial GO − coste riders imputado`

### Porcentaje de margen GO

`margen operativo estimado / ingreso comercial GO × 100`

Solo se publica con ≥ 10 entregas `GO_RIDERS` imputadas; si no, `Muestra
insuficiente`. Es estimado (ETA, capacidad compartida, cuadrante incompleto).
No es beneficio neto.

### Margen operativo / neto del período (Restaurantes = Anual)

```
Ingreso = comisión + envío GO_RIDERS
Coste laboral = horas cuadrante (FOOD+Amazon+call riders) + plus
Fijos = gastos fijos netos prorrateados
Margen neto ≈ Ingreso − Coste laboral − Fijos
```

## Productividad de rider

`pedidos GO_RIDERS asignados / horas FOOD del rider`

Interpretar con demanda y cobertura; no usar sola para ranking punitivo.

## Pedidos por hora de cobertura

`pedidos GO_RIDERS / suma de horas FOOD solapadas` en la franja.

### Ahorro potencial de capacidad

`horas prudentes revisables × coste por hora`

Escenario prudente: ≥ 1 rider equivalente y resto a ~3,5 ped/h-rider. No es
recomendación automática.

## Coste por pedido de flota

`coste laboral del período / pedidos GO_RIDERS del período`

Media de red, no coste exacto de cada entrega.

## Amazon

- Paquetes: registro manual en el navegador.
- Ingreso sin IVA: `paquetes × 0,80 €`.
- Las **horas** Amazon de riders entran en el **mismo** coste laboral del margen.
- El margen Amazon aislado sigue no disponible hasta conciliar costes exclusivos.

## Personal fijo de call center

Única fuente: conceptos activos en la **rejilla de gastos fijos** (Edelmira,
María José, Maribel, etc.: activar / desactivar / editar importe). No hay
hardcode de 1.500 € en el Resumen. Sus horas de cuadrante no entran en el €/h.

## Gastos fijos mensuales

Se configuran manualmente en la vista `Configuración` y se guardan en el
navegador. Cada concepto contiene importe mensual, estado activo y tratamiento
de IVA. También puede tener fechas de vigencia `Desde` y `Hasta`; la fecha final
queda excluida. Dejarlas vacías significa que no existe ese límite temporal.
Esto permite conservar importes históricos cuando un contrato cambia:

- `Sin IVA / no deducible`: el importe completo se considera coste.
- `IVA incluido`: la aplicación separa base e IVA del importe introducido.
- `IVA no incluido`: el importe introducido es la base y se añade el IVA para
  estimar el desembolso.

Para rentabilidad se usa el coste neto. El IVA se conserva separado porque
afecta al pago, pero no debe incrementar automáticamente el gasto contable si es
deducible.

### Prorrata por período

Cada día natural soporta la fracción correspondiente a los días reales de su
mes:

`coste fijo del día = coste neto mensual / número de días de ese mes`

El coste del período es la suma de sus días, con fecha inicial incluida y fecha
final excluida. Esto evita tratar igual una semana, 27 días o un rango que cruza
dos meses. Ejemplo: siete días de octubre soportan `7/31` del coste mensual.

Los gastos fijos no se reparten entre restaurantes: se descuentan únicamente
en el resultado global del período para no atribuir costes corporativos a un
local de forma arbitraria.

## Margen neto aproximado

`margen operativo total del período − gastos fijos netos prorrateados`

Respeta el rango global, los días reales de cada mes y las fechas de vigencia de
cada gasto. Se denomina aproximado porque todavía no incorpora necesariamente
impuestos sobre beneficios, amortizaciones, costes financieros, todos los
costes laborales, ajustes de caja ni otros gastos no configurados.

## Caja y cobros

Continúa no disponible hasta relacionar y conciliar método de pago, destinatario
del cobro, reembolsos y liquidaciones. El ingreso comercial no debe sustituir a
la caja efectivamente cobrada.

## Lista de comprobación al cambiar una fórmula

1. Actualizar este glosario.
2. Añadir o modificar una prueba automatizada.
3. Indicar la fuente y el nivel de fiabilidad en la interfaz.
4. Verificar una muestra limitada contra MySQL Workbench.
5. Comprobar que los totales y subtotales reconcilian.
6. No rellenar con cero un dato cuya fuente no esté disponible.

## Informe Excel para análisis

La vista `Flota y costes` exporta un `.xlsx` correspondiente al rango global.
Incluye hojas de resumen económico, restaurantes, franjas ETA agregadas, detalle
diario, riders, turnos originales, gastos fijos, diccionario y guía de análisis.
El detalle diario debe utilizarse para comprobar recurrencia antes de sugerir
cambios de cuadrante. La hoja agregada por día de semana sirve para descubrir
patrones, pero no demuestra por sí sola que una franja pueda reducirse.

