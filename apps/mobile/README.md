# FerreControl móvil

Cliente Expo SDK 54. Desde la raíz, con dependencias del workspace instaladas, ejecutá `npm run start --workspace @ferrecontrol/mobile`. En el emulador Android la dirección predeterminada es `http://10.0.2.2:3000`; en un dispositivo físico ingresá la dirección accesible del servidor (`http://` o `https://`, con nombre DNS o IPv4 y puerto opcional). Usá TLS fuera de una red de desarrollo confiable.

Ingresá la clave configurada en la API. La clave solo permanece en memoria durante la sesión: después de reiniciar la app el primer inicio de sesión requiere conexión, aunque los movimientos pendientes persisten. El catálogo, el conteo, la cola y el estado de conflicto se guardan localmente separados por dirección canónica de API. Los datos de versiones anteriores sin servidor identificado se conservan sin modificar; se advierte de su presencia, pero no se muestran ni sincronizan para evitar asignarlos a un servidor incorrecto.

Al recuperar la conexión se intenta enviar la cola en orden. Si el primer movimiento entra en conflicto se muestra el mensaje del servidor y se detiene la cola; ante stock insuficiente revisá el inventario físico. Descartá explícitamente el movimiento antes de continuar; podés registrar otro movimiento corregido. Un escaneo queda desarmado hasta pulsar «Escanear siguiente».

Pruebas: `npm test --workspace @ferrecontrol/mobile`. Tipos: `npm run typecheck --workspace @ferrecontrol/mobile`.
