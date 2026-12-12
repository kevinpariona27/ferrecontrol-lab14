# FerreControl · Laboratorio 14 (IS-882)

Inventario para una ferretería: panel de supervisión en Angular, app de almacén en React Native y API REST con SQLite. El stock se calcula a partir del Kardex; no se edita en el catálogo.

## Iniciar la API

Usá Node.js 24 y Git Bash desde la raíz. Generá dos claves distintas para esta sesión; no las guardes en el repositorio.

```bash
export INVENTORY_ADMIN_KEY="$(node -p "require('node:crypto').randomBytes(24).toString('hex')")"
export INVENTORY_OPERATOR_KEY="$(node -p "require('node:crypto').randomBytes(24).toString('hex')")"
export INVENTORY_DB=ferrecontrol.sqlite
npm run start:api
```

La API escucha en `http://127.0.0.1:3000`. Conservá el archivo SQLite para mantener el inventario entre reinicios. Para consultar el servicio:

```bash
curl http://127.0.0.1:3000/api/health
curl -H "Authorization: Bearer $INVENTORY_OPERATOR_KEY" http://127.0.0.1:3000/api/productos
```

El rol se asigna en la API. La clave de almacén no permite editar productos, administrar proveedores, aprobar reversiones ni consultar la valorización. Para probar desde un teléfono o contenedor, iniciá la API con `HOST=0.0.0.0` solo en una red de desarrollo confiable. Usá TLS si necesitás exponerla fuera de esa red.

## Iniciar los clientes

Instalá las dependencias desde la raíz con `npm ci`.

| Cliente | Comando | Acceso |
|---|---|---|
| Panel Angular | `npm run start --workspace @ferrecontrol/web` | Abrí `http://localhost:4200` y usá la clave de supervisión. |
| Almacén móvil | `npm run start --workspace @ferrecontrol/mobile` | Abrí con Expo SDK 54. Usá la clave de almacén y la dirección de la API; en el emulador Android es `http://10.0.2.2:3000`. |

Para el móvil, consultá también [la guía de operación offline](apps/mobile/README.md).

## Pruebas de dominio y API

```bash
npm run test:domain
npm run test:api
```

Las pruebas de la API usan SQLite en memoria y no modifican el inventario del laboratorio. Para los clientes:

```bash
npm test --workspace @ferrecontrol/web -- --watch=false --browsers=ChromeHeadless
npm test --workspace @ferrecontrol/mobile
npm run typecheck --workspace @ferrecontrol/mobile
npm run build
```

Jasmine/Karma necesita Chrome; si no está en la ubicación habitual, configurá `CHROME_BIN` con la ruta del ejecutable.

## Contenedor web

Con la API accesible desde Docker en el puerto 3000, ejecutá:

```bash
docker build -t ferrecontrol-web .
docker run --name ferrecontrol-web --add-host=host.docker.internal:host-gateway -p 8080:80 ferrecontrol-web
```

Abrí `http://localhost:8080`. nginx sirve el frontend y reenvía `/api` a `host.docker.internal:3000`. El contenedor no almacena datos; SQLite queda con la API.

[Informe del laboratorio](docs/informe-laboratorio-14.md).
