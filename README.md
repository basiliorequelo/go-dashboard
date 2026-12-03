# GO Direction — v0.1

Panel de dirección para GO Delivery. **No toca la API antigua. No usa la API de OpenAI.**

## Documentación funcional

- [Glosario de métricas y cálculos](docs/GLOSARIO_METRICAS.md) — fuente,
  fórmula, alcance y fiabilidad de las cifras mostradas en el dashboard.
- El botón `Descargar informe Excel` de **Flota y costes** genera un libro
  estructurado para revisión directiva o análisis posterior mediante ChatGPT.
- [Instrucciones para el Proyecto privado de ChatGPT](docs/CHATGPT_PROJECT_INSTRUCTIONS.md)
  — configuración sin API para analizar cada informe recurrente.

## Incluye
- React + TypeScript + Vite, interfaz tipo Stripe; filtros por semana y tienda, tabla, mix por modalidad y exportación CSV.
- Express + TypeScript, API separada con autenticación Bearer (provisional **solo para desarrollo interno**), limitación de peticiones y conexión MySQL opcional.
- Histórico Utrera 2026 desde CSV proporcionado por el usuario, **hasta 2026-03-09**; los importes son históricos, NO beneficios netos ni comisiones validadas contra `rate`.
- Pantalla de flota con números preliminares y simulador de coste, distinguiendo Amazon/GO; sin atribuir márgenes definitivos a turnos mixtos.

## Arrancar local
Requiere Node.js 20+.

```bash
npm install
npm run install:all
cp backend/.env.example backend/.env
# Elegir un APP_TOKEN aleatorio para uso local. No usar en un navegador público.
npm run dev
```

Frontend: http://localhost:5173 · Backend: http://localhost:3001

El prototipo visual usa un snapshot histórico empaquetado y no necesita la API para cargar. La API `/api/stores/weekly` está protegida con Bearer.

## Pendiente para conectar producción
1. Identificar RDS o EC2, red privada, grupo de seguridad y certificado raíz TLS.
2. Crear un usuario MySQL `SELECT` sobre vistas/tablas mínimas; preferir réplica de lectura.
3. Inspeccionar `INFORMATION_SCHEMA` para verificar columnas reales de `rate`, `order`, `order_store`, métodos de entrega y descuentos antes de implementar cálculos.
4. Resolver comisiones vigentes por pedido (si cambian en el tiempo), base comisionable, tasas, promociones a cargo de GO, gastos de envío que conserva GO, cobros PAY_IN_STORE, IVA y costes variables.
5. API live con consultas parametrizadas, límites temporales, agregados materializados o caché; **nunca exponer credenciales en frontend**.
6. Implementar autenticación real (SSO o sesiones con cookie HttpOnly/SameSite) y control de roles antes de ponerlo en Internet. `APP_TOKEN` de ejemplo es solo para desarrollo local.
7. Probar en staging; establecer alertas de carga y plan de reversión. No desplegar sobre servidores de la API antigua.

## Conexión local MySQL de solo lectura

El backend incorpora una conexión TLS independiente a RDS, límites de consultas y endpoints de lectura. Para preparar los archivos privados sin imprimir el token:

```bash
cd backend
npm run setup:local
```

Después completa `backend/.env` con el endpoint, usuario y contraseña de solo lectura. Cambia `DEMO_MODE=false` únicamente cuando esté listo. El script descarga la CA oficial de RDS para `eu-west-1`; tanto el certificado local como `.env` están excluidos de Git.

1. Arranca con `npm run dev` desde la raíz.
2. Comprueba `/api/db/check` usando el `APP_TOKEN` guardado en `.env`.
3. Consulta `/api/data-quality` para revisar columnas e índices de las siete tablas autorizadas.
4. Tras verificar los valores reales de estado, añádelos separados por coma en `DB_COMPLETED_STATUSES`.
5. En el dashboard selecciona `MySQL real` y pega el token en el campo local. El token se mantiene solo en memoria y desaparece al recargar.

La comisión, caja y costes devuelven valores no disponibles hasta que su origen y semántica estén verificados. No hay endpoint de SQL libre ni operaciones de escritura.

## Protección de presupuesto
No existe ninguna variable `OPENAI_API_KEY` ni dependencia OpenAI en este repositorio. Los cálculos y filtros funcionan sin tokens.

## Estructura
- `frontend/` — React y estilos
- `backend/` — API y comprobación opcional de conectividad TLS
- `data/demo-history.json` — snapshot de histórico aportado (Utrera 2026)


## Versión 0.2
Se añade visualización de subtotal, deliveryFee TOTAL y comisión histórica separados; flota con Amazon y costes. Los ingresos GO por delivery fee y caja requieren datos por modalidad/pago; no equiparar deliveryFee_sum a ingresos GO. Vista previa autónoma: GO_Direction_Vista_Previa_v02_Flota_Ingresos.html (distribuida por separado).


## Versión 0.3 · Regla de deliveryType confirmada
- `backend/src/economics.ts` contiene una función determinista sin dependencias externas: comisión = subtotal × tarifa de la modalidad; envío de `GO_RIDERS` se atribuye a GO, envío `STORE_RIDERS` a la tienda, recogida sin ingreso de envío GO.
- El margen es `null` si faltan costes/descuentos por pedido; la caja es `null` hasta conciliar `paymentMethod` y destinatario del cobro. No se imputa ningún `deliveryFee` agregado histórico a GO sin desglose.
- Una tarifa actual **no prueba** la tarifa histórica: registrar vigencia o fuente de tarifa por pedido antes de calcular márgenes históricos.
- Los informes de flota (septiembre) y el histórico comercial (enero–marzo) siguen en períodos distintos y NO se suman.
- Acceso a producción deshabilitado. No se toca la API antigua; no se usan llamadas a OpenAI API.

## Versión consolidada 0.8 · React

- Se integran en React las seis vistas: resumen, restaurantes, flota, Amazon, incidencias y caja.
- Flota conserva los 2.914 pedidos y las 63 filas semanales de riders de la vista previa v0.8 mediante `tools/extract-v08-data.mjs`.
- Amazon permite registro local por fecha, filtrado por rango y exportación CSV a 0,80 €/paquete sin IVA.
- Incidencias aplica la exclusión del delivery fee cuando la responsabilidad es GO; el detalle histórico real queda pendiente de datos por pedido.
- Call center (Edelmira / María José / Maribel, etc.): solo vía gastos fijos configurables (activar/importe); excluidas del €/h del cuadrante.
- `npm test` valida reglas económicas y el modelo de navegación; `npm run build` compila frontend y backend.
