# FerreControl · Informe de laboratorio N.º 14

| Carátula | Datos |
|---|---|
| Programa | Ingeniería de Sistemas (plan 2018 R) |
| Asignatura | IS-882 · Desarrollo Web (Electivo) |
| Docente | Mtro. Ing. Oscar Meneses Yaranga |
| Semestre | 2026-II · Presencial |
| Estudiante | [Completar nombre y código] |
| Fecha | [Completar fecha de entrega] |

## 1. Objetivo

Desarrollar un inventario de ferretería con un panel web para supervisión, un cliente móvil para almacén y una API REST como fuente de verdad. La práctica abarca el catálogo, los movimientos del Kardex, la operación móvil sin conexión y el empaquetado del frontend.

## 2. Decisiones de implementación

- **El saldo se calcula, no se edita.** La API suma los movimientos de cada producto. Si el saldo es menor o igual al mínimo, se identifica un stock crítico.
- **El Kardex conserva las correcciones.** Una transacción verifica el saldo y confirma el movimiento. Se corrige un movimiento mediante otro de signo inverso, no editando el original.
- **Los permisos están en la API.** Almacén registra entradas y salidas; supervisión modifica el catálogo, aprueba reversiones, administra proveedores y consulta la valorización. Ocultar un botón no sustituye la comprobación en el servidor.
- **La validación se comparte.** El módulo de dominio contiene las reglas de formato del SKU, campos, precios, stock mínimo, lotes y vencimiento. El servidor vuelve a validar incluso si un cliente omite sus comprobaciones.
- **Un producto archivado conserva sus referencias.** Deja de aparecer en el catálogo activo, pero el historial y sus identificadores siguen disponibles.
- **La búsqueda combina filtros.** En `apps/web/src/app/app.component.ts`, RxJS espera 350 ms, evita búsquedas repetidas y usa `switchMap` para cancelar la consulta anterior. El mismo pedido combina nombre o código, categoría y stock crítico.
- **El móvil conserva el orden.** `apps/mobile/inventory.mjs` envía el primer movimiento y solo lo retira al recibir confirmación. Si hay un conflicto, retiene el pendiente, bloquea los posteriores y avisa al operador. Cada dirección de API tiene su propia cola para evitar mezclar inventarios.

## 3. Guion de demostración

1. Con la clave de supervisión, crear `PRD-0042` (Martillo de goma), con costo 18, precio 28 y mínimo 2. Verificar que el saldo inicial sea 0, que el SKU no se pueda cambiar al editar y que se rechace un SKU duplicado.
2. Registrar una entrada de 3 unidades y una salida de 1. Activar el filtro de stock crítico: debe aparecer con 2 unidades. Abrir el Kardex y verificar ambos movimientos.
3. En el móvil, desconectar la red y registrar una salida de esas 2 unidades. Registrar otra salida por la web antes de reconectar el móvil. Al volver la conexión, comprobar que el servidor rechace el pendiente y que el conflicto permanezca visible sin confirmar operaciones posteriores.
4. Escanear dos veces el mismo código en el conteo físico. La cantidad debe subir a 2 en una sola fila. Verificar que la cuenta de almacén no pueda editar el precio.
5. Ejecutar las pruebas y compilar el contenedor siguiendo el `README.md`. Verificar la página inicial, una ruta de la SPA y `/api/health` detrás de nginx.

## 4. Evidencia

| Verificación | Resultado observado |
|---|---|
| Validación compartida | 6 pruebas aprobadas con `npm run test:domain`. |
| API REST y Kardex | 9 pruebas aprobadas con `npm run test:api`. Una prueba independiente en SQLite persistente comprobó que, ante dos salidas incompatibles en dos instancias de la API, solo una se confirmó (`201` frente a `409`). También verificó la persistencia al reiniciar y la conservación del historial al archivar. |
| Panel Angular y Jasmine | Compilación exitosa y 4 pruebas aprobadas en ChromeHeadless. En el navegador: inicio de sesión, alta, stock crítico `0 / 2`, edición con SKU bloqueado y confirmación al intentar cerrar un formulario modificado. |
| Móvil y cámara | 6 pruebas aprobadas, también en una copia aislada del código: FIFO, conflicto, escaneos repetidos y separación de colas por dirección de API, incluyendo normalización sin `URL` global. TypeScript y exportación final del bundle Android correctos. En el emulador Android 17, la app inició sesión, cargó el catálogo y abrió la vista previa de cámara con el permiso concedido. En modo avión se encolaron una salida y una entrada; al volver la red, una salida concurrente provocó el aviso de stock insuficiente, sin confirmar la entrada posterior. Tras reiniciar la app e iniciar sesión, la cola y el conflicto seguían guardados. Al descartar la salida conflictiva, solo se confirmó la entrada que quedaba. No se verificó la lectura de un código físico con la cámara: la vista previa mostraba únicamente la escena simulada. |
| Docker y nginx | Imagen `ferrecontrol-web` construida con Node 20 Alpine y nginx. Una comprobación con la imagen ejecutándose verificó que `/` y `/ruta-local` devuelven la misma página y que `/api/health` responde `{"ok":true}` a través del proxy. |

## 5. Conclusiones y recomendaciones

Un Kardex inmutable explica cada cambio de saldo. La transacción evita confirmar dos salidas incompatibles, y la resolución del conflicto corresponde al operador que puede cotejar el inventario físico. Compartir validación reduce discrepancias, pero no reemplaza las reglas del servidor.

Para un despliegue real, usar TLS, cuentas individuales en lugar de claves por rol, respaldos verificados de SQLite y una prueba con dispositivos físicos que incluya apagado, pérdida de red y reconexión.
