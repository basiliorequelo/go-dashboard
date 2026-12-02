GO Direction — instrucciones permanentes para Codex
Objetivo
Construir un panel privado de dirección para GO Delivery (primera ciudad: Utrera, cityId=1) con frontend React/TypeScript y backend Node.js/TypeScript independientes. Se desarrollará localmente y, tras validación, podrá desplegarse en AWS.
Seguridad y costes — reglas innegociables
- NO modificar, desplegar, invocar como dependencia ni acceder al código de la API de producción antigua de GO Delivery. Está desactualizada y no hay acceso de mantenimiento.
- NO usar OpenAI API, claves OPENAI_API_KEY, asistentes de pago dentro de la aplicación ni otros servicios que consuman el presupuesto API de producción. Codex debe autenticarse mediante ChatGPT Plus, no API key.
- La nueva API conectará directamente a MySQL AWS con un usuario limitado a SELECT, desde backend únicamente. No exponer credenciales en frontend, archivos públicos, Git ni logs. .env excluido de Git; proporcionar solo .env.example sin secretos. Preferir TLS y conectividad privada o túnel; no abrir puerto 3306 al mundo.
- No realizar escrituras ni migraciones sobre la base godelivery-prod; no ejecutar consultas pesadas sin índices, límites y validación.
- No inventar importes ni resultados. Etiquetar datos como históricos, estimados o verificados. Añadir pruebas para cálculos económicos. No sustituir una pantalla funcional por una versión reducida.
Estado real del material inicial
- GO_Direction_Proyecto_v03.zip contiene código base go-direction/ (backend y frontend) anterior a varios cambios.
- GO_Direction_Dashboard_v08_Fechas_Mapa_Ranking.html es la última vista previa HTML, posterior al código base. Integrar funcionalidades de ambas fuentes en un único proyecto, NO incrustar el HTML como sustituto permanente de componentes React.
- Han existido fallos de vistas vacías, navegación rota y pérdida de gráficas. Antes de añadir funcionalidades: ejecutar proyecto, comprobar consola del navegador, validar navegación y datos demo, y establecer tests de humo.
- No se ha conectado aún MySQL AWS. El histórico agregado no permite verificar comisiones por modalidad ni delivery fee GO exacto.
Reglas de negocio verificadas por dirección
- order contiene issueId; order_issue.id identifica incidencia; order_issue.type puede ser GO, USER, STORE y existen columnas como amount, relatedOrderId por verificar en esquema.
- Modalidad de reparto: GO_RIDERS, STORE_RIDERS, PICKUP_IN_STORE. PAY_IN_STORE es método de PAGO, no modalidad de entrega.
- Ingreso comisión = base subtotal elegible multiplicada por porcentaje específico de tarifa y modalidad; tarifas en store.rateId -> rate.id. NO usar 20/8/10% genéricos como verdad de producción.
- Delivery fee reconocido como ingreso GO: SOLO si deliveryType = 'GO_RIDERS' y la incidencia no tiene type = 'GO'. Si STORE_RIDERS, el delivery fee pertenece a la tienda. Si PICKUP_IN_STORE, no imputar delivery fee a GO sin evidencia.
- Una incidencia GO elimina el delivery fee reconocido GO; la comisión depende del subtotal elegible y la resolución. Incidencia USER o STORE puede mantener comisión e ingreso de envío según datos y modalidad. No deducir sin evidencia la semántica del amount ni duplicar ingresos de pedidos relacionados.
- Conciliar resultado comercial, cobro efectivo/caja y coste: son conceptos diferentes. PAY_IN_STORE puede generar comisiones a cobrar que no entraron directamente en caja.
- order.created está en UTC; para septiembre 2026 en Utrera usar Europe/Madrid (+02:00 entonces), idealmente timezone real. No usar order.updated como fecha real de entrega (puede cambiarse manualmente). ETA es estimada, no entrega real.
- El enlace de order a order_delivery: order.deliveryId -> order_delivery.id, y de ahí riderId. Identidades históricas duplicadas: Rider 17 IDs 17 y 68 son una persona.
- Se cambian turnos entre personas sin modificar cuadrante, manteniendo normalmente las mismas horas; distinguir productividad global/cobertura programada de ranking individual estimado. Nunca calificar negativamente a alguien solo por discrepancia de identidad.
- Operaciones combinadas: reparto comida, Amazon y call center. Horas Amazon marcadas 📦 pueden incluir al final entregas de comida; no duplicar horas ni costes. Amazon factura 0,80 EUR por paquete sin IVA. Se quiere captura MANUAL de paquetes Amazon por fecha y filtros por semanas; persistencia local de prototipo no equivale a sincronización multiusuario.
- Call center: Edelmira y María José, últimas filas de cuadrantes, cuestan cada una 750 EUR brutos al MES, total 1.500 EUR/mes, según instrucción expresa; no multiplicar sus horas por 11 EUR/h, ni reemplazar el importe que indicó dirección por un coste empresarial estimado. Otros turnos de call center de Miguel deben clasificarse aparte.
- Coste general de 11 EUR/h es supuesto de simulación para repartidores, NO nómina real confirmada.
Módulos obligatorios (no eliminar al consolidar)
1. Resumen ejecutivo con filtros de fechas y estado de calidad de datos.
2. Restaurantes: semanal por tienda, subtotal, comisión según tarifa/método, delivery fee GO REAL y separado, detalles clicables por tipos de entrega y posteriormente pedidos individuales; ranking de margen. No mostrar el delivery fee global como ingreso real GO.
3. Flota y costes: serie de pedidos por horas; mapa de calor días × horas para una semana individual con valores exactos y para múltiples semanas con medias por día/hora; filtros globales; comparativas semanales; ranking riders por volumen y productividad CON avisos de intercambios; horas de comida/Amazon/call center y costes separados. Futuro: cobertura por franjas de 15 min derivada de cuadrantes.
4. Amazon: ingreso por paquete 0,80 EUR + IVA, registro manual de número de paquetes por día o semana, filtros y coste imputado sin duplicaciones; distinguir rentabilidad aislada de contribución incremental.
5. Incidencias: issueId -> order_issue, type=GO/USER/STORE, impacto por pedido/restaurante, filtros y distinción de ingresos reconocidos y costes extraordinarios.
6. Caja/cobros: métodos de pago separados de métodos de entrega; diferenciar devengo e ingresos cobrados.
Contrato de trabajo
- Leer archivos y diagnosticar qué funciona antes de refactorizar.
- Mantener filtros de fecha unificados donde datos lo permitan; indicar si datos históricos están agregados por semana y no permiten filtrar días.
- No hacer afirmaciones de ingresos GO reales si solo existe deliveryFee agregado sin separación por entrega.
- Desarrollar por hitos: ejecutar proyecto actual, consolidar frontend con módulos, validar con demo y tests; crear endpoint de salud y lectura controlada; inspeccionar esquema de MySQL solo cuando haya conexión segura; añadir SQL real y reconciliaciones; preparar despliegue AWS al final.
- Al acabar cada hito: archivos modificados, pruebas ejecutadas, funcionalidades conservadas, limitaciones y siguiente hito.