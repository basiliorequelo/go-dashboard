import { CircleHelp } from "lucide-react";

const HELP: Record<string, string> = {
  "Top 3 · ingreso comercial GO":
    "Ordena los restaurantes por comisión más delivery fee reconocido para GO. No representa dinero cobrado ni beneficio neto.",
  Comisión:
    "Comisión según una matriz: primero origen GO/tienda y después GO_RIDERS, STORE_RIDERS o PICKUP. PERCENT se aplica al subtotal y FIXED por pedido.",
  "Delivery fee GO":
    "Envío reconocido como ingreso de GO solo para pedidos GO_RIDERS sin una incidencia atribuida a GO.",
  "Pedidos completados":
    "Pedidos únicos cuyo estado está configurado como completado dentro del período seleccionado.",
  "Subtotal productos":
    "Suma de productos antes de comisión y envío. Es volumen vendido por los restaurantes, no ingreso íntegro de GO.",
  "Comisión histórica":
    "Comisión calculada por pedido cruzando origen y entrega con managedByGoFee, deliveryGoFee, deliveryStoreFee o pickupInStoreFee. Usa la tarifa actual de la tienda.",
  "Tiendas en el período":
    "Una fila por restaurante y semana. El detalle separa GO_RIDERS, STORE_RIDERS y recogida en tienda.",
  "Pedidos GO_RIDERS":
    "Pedidos completados cuya modalidad es GO_RIDERS. Se excluyen repartos de la tienda y recogidas del cliente.",
  "Horas totales":
    "Suma de turnos FOOD, Amazon y call center del cuadrante en el rango. Todas las horas se pagan igual.",
  "Horas comida":
    "Suma exacta de turnos FOOD del cuadrante dentro del rango. Amazon y call center permanecen separados.",
  "Coste estimado":
    "Horas (real o plano) más plus de productividad (real por turno o fijo mensual prorrateado). Mismos checks que usa Restaurantes.",
  "Plus productividad":
    "Por defecto real: por rider y turno FOOD, max(0, pedidos ETA − 11) × 0,40 €. Con “Plus fijo mensual” se aplica una media editable (p. ej. 200 €/mes) prorrateada al rango. Entra en el coste laboral de Restaurantes.",
  "Coste laboral riders":
    "Coste unificado del cuadrante (FOOD + Amazon + call) + plus. Modo real: contratadas ~10,01 €/h (coste empresa según nómina) y extras 6,80 €/h sin SS. Call center fijo solo en la rejilla de gastos.",
  "Coste/reparto":
    "Coste laboral total del período dividido entre pedidos asignados a riders.",
  "Demanda y cobertura del cuadrante":
    "Cruza pedidos GO_RIDERS por ETA con horas FOOD solapadas en cada franja. La carga es pedidos divididos entre horas de cobertura.",
  "Coste y productividad individual · cuadrante":
    "Relaciona pedidos asignados en MySQL con las horas del rider (todas las actividades). El coste sigue el modo contratado o plano.",
  "Lectura de productividad":
    "La productividad bruta depende de la demanda disponible. Debe interpretarse junto al mapa de cobertura y no aisladamente.",
  "Actividades y costes":
    "Un solo coste laboral del cuadrante + plus. Sin desglose FOOD/CALL en la lectura de margen; call center fijo solo en gastos configurables.",
  "Registrar paquetes":
    "Registro manual guardado en este navegador. No modifica MySQL ni se sincroniza automáticamente con otros equipos.",
  Paquetes:
    "Total de paquetes Amazon registrados manualmente dentro del rango.",
  "Ingresos sin IVA":
    "Paquetes registrados multiplicados por 0,80 €. Es ingreso calculado sin IVA.",
  "Días registrados": "Número de fechas con un registro manual de paquetes.",
  "Margen Amazon":
    "No disponible hasta separar y conciliar las horas y demás costes imputables exclusivamente a Amazon.",
  "Registro diario":
    "Detalle manual de paquetes e ingreso calculado por fecha. Los datos se conservan en localStorage.",
  "Incidencias reales en el período":
    "Conteo real agrupado por order_issue.type para los pedidos completados del rango seleccionado.",
  "Impacto por pedido":
    "Simulación aislada para comprobar reglas económicas. No modifica datos ni sustituye una conciliación real.",
  Estado:
    "Indica si la vista utiliza MySQL real de solo lectura o datos de demostración.",
  Amazon:
    "Ingreso calculado a partir del registro manual de paquetes del navegador.",
  "Call center fijo":
    "Importe neto de Edelmira / María José / Maribel activos en la rejilla de gastos fijos. Se activan, desactivan o editan ahí; no hay hardcode. Fuera del €/h del cuadrante.",
  Disponible: "Fuentes y cálculos que ya están conectados o implementados.",
  "Pendiente de conciliación":
    "Métricas que no deben considerarse definitivas hasta verificar sus fuentes económicas.",
  "Caja y cobros":
    "Pendiente de relacionar pedidos, métodos de pago, cobros reales, reembolsos y liquidaciones a restaurantes.",
  "Importar cuadrante semanal":
    "Valida un JSON normalizado de turnos y lo guarda localmente en el backend. Nunca escribe en MySQL.",
  "Semanas guardadas":
    "Histórico de cuadrantes disponibles para calcular horas, cobertura, productividad y costes.",
  Período:
    "Filtro global. La fecha inicial está incluida y la fecha final queda excluida de todas las consultas.",
  "Visión anual":
    "Misma lógica que Restaurantes a más rango: comisión + envío GO − coste laboral unificado − fijos. Tarifas: ~10,01 €/h contratada (nómina) y 6,80 €/h extra. Estimación, no contabilidad cerrada.",
  "Comisiones GO":
    "Comisión reconocida con la matriz origen × modalidad y la tarifa actual de la tienda.",
  "Ingresos envío GO_RIDERS":
    "Delivery fee solo si reparte GO_RIDERS y la incidencia no es GO. No entra el envío de STORE_RIDERS.",
};

export function helpFor(label: string) {
  return (
    HELP[label] ??
    "Explica el dato mostrado dentro del período activo y la fuente utilizada para calcularlo."
  );
}

export function InfoTip({
  text,
  label = "Más información",
}: {
  text: string;
  label?: string;
}) {
  return (
    <details className="info-tip">
      <summary aria-label={label} title={label}>
        <CircleHelp size={15} />
      </summary>
      <div role="note">{text}</div>
    </details>
  );
}
