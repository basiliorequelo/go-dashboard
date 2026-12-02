# Glosario de métricas y cálculos

Este documento es la referencia funcional de GO Direction. Su finalidad es que
cualquier cifra del dashboard pueda reconstruirse y que un cambio de código no
altere silenciosamente una regla de negocio.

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

## Horas FOOD del cuadrante

Suma del solapamiento exacto de todos los turnos con actividad `FOOD` dentro del
intervalo. Amazon y call center quedan excluidos. Los turnos pueden empezar o
terminar a mitad de hora y pueden cruzar medianoche.

## Coste FOOD del cuadrante

Para cada turno:

`horas FOOD × hourlyCost del cuadrante`

Actualmente es un coste operativo estimado; no es una nómina conciliada.

## Coste de riders imputado a un restaurante

La imputación se realiza por fecha y hora operativa, no mediante una prorrata
semanal global:

1. Se divide cada turno `FOOD` entre las horas de reloj que solapa.
2. En cada franja se calcula `horas rider activas × coste/hora`.
3. MySQL aporta los pedidos `GO_RIDERS` de cada restaurante agrupados por hora
   local de `order.ETA`.
4. El coste de la franja se reparte proporcionalmente a los pedidos de cada
   restaurante en esa misma franja.
5. Se suman todas las participaciones del restaurante.

Para un restaurante `R` y una franja `F`:

`coste imputado(R,F) = coste riders(F) × pedidos GO(R,F) / pedidos GO totales(F)`

No se imputan costes a `STORE_RIDERS` ni a `PICKUP_IN_STORE`.

## Horas equivalentes imputadas

Participación del restaurante en las horas de capacidad compartida:

`horas equivalentes(R,F) = horas rider(F) × pedidos GO(R,F) / pedidos GO totales(F)`

No significa que un rider haya trabajado exclusivamente para ese restaurante.
Se muestra para que el coste imputado sea auditable.

## Capacidad sin pedidos GO

Coste de las franjas del cuadrante que tienen horas `FOOD`, pero ningún pedido
`GO_RIDERS` asociado por ETA:

`capacidad ociosa = coste FOOD programado − coste imputado a restaurantes`

Este coste permanece como coste general de flota. No se carga artificialmente
a un restaurante. La reconciliación debe cumplir:

`coste FOOD = coste imputado + capacidad sin pedidos GO`

## Margen operativo estimado por restaurante

`ingreso comercial GO − coste riders imputado`

### Porcentaje de margen GO

`margen operativo estimado / ingreso comercial GO × 100`

Mide qué porcentaje del ingreso comercial permanece después del coste de riders
imputado. No se calcula sobre el subtotal del restaurante y no representa
beneficio neto.

Para evitar falsa precisión, el dashboard solo publica margen y porcentaje
cuando el restaurante tiene al menos 10 entregas `GO_RIDERS` imputadas en el
período. Con una muestra menor se conserva el coste bruto en la exportación para
auditoría, pero la rentabilidad aparece como `Muestra insuficiente`. Un margen
negativo con 10 o más entregas no se oculta: puede señalar un problema real de
tarifa, demanda o cobertura.

Es estimado porque:

- utiliza ETA y no una entrega real confirmada;
- reparte capacidad compartida mediante número de pedidos;
- no incorpora todavía todos los costes, impuestos, descuentos, reembolsos o
  liquidaciones;
- depende de que el cuadrante de la semana esté completo y sea correcto.

No debe denominarse beneficio neto.

### Margen operativo total del período

`ingreso comercial GO de todos los restaurantes − coste FOOD completo`

Este KPI sí descuenta la capacidad sin pedidos. Por eso puede ser inferior a la
suma de los márgenes mostrados por restaurante, donde la capacidad ociosa no se
atribuye arbitrariamente a ningún local.

## Productividad de rider

`pedidos GO_RIDERS asignados al rider / horas FOOD del rider`

Debe interpretarse junto con demanda y cobertura. Un rider puede tener una
productividad menor por trabajar en horas de poca demanda; la cifra aislada no
mide completamente su rendimiento individual.

## Pedidos por hora de cobertura

En una franja:

`pedidos GO_RIDERS / suma de horas FOOD solapadas`

Ejemplo: dos riders presentes durante una hora aportan dos horas de cobertura.
Ocho pedidos en esa franja equivalen a `4 pedidos/hora de cobertura`.

### Ahorro potencial de capacidad

`horas prudentes revisables × coste por hora`

El mapa de capacidad utiliza siempre pedidos por ETA, aunque el gráfico comercial
esté mostrando `created`. El escenario prudente conserva al menos un rider
equivalente por franja observada y dimensiona el resto a 3,5 pedidos por
hora-rider. También se muestra, por transparencia, el techo matemático a 4
pedidos/h. Ninguna de las dos cifras es una recomendación automática: antes
deben comprobarse recurrencia, esperas, distancias, incidencias y servicio.

## Coste por pedido de flota

`coste FOOD del período / pedidos GO_RIDERS del período`

Es una media de red y no el coste exacto de cada entrega.

## Amazon

- Paquetes: registro manual guardado en el navegador.
- Ingreso sin IVA: `paquetes × 0,80 €`.
- Las horas Amazon permanecen separadas de `FOOD`.
- El margen Amazon continúa no disponible hasta conciliar sus costes exclusivos.

## Personal fijo de call center

Edelmira y María José se mantienen como costes manuales separados de 750 €
brutos mensuales cada una. No se presentan como nómina real ni se mezclan con
horas FOOD o Amazon.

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

