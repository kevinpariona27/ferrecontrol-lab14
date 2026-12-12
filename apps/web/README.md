# FerreControl web

Desde la raíz, instalá las dependencias del workspace según el proyecto y ejecutá `npm start --workspace @ferrecontrol/web`. El proxy de desarrollo envía `/api` a `http://127.0.0.1:3000`; iniciá primero la API y utilizá una clave configurada en ella. La clave permanece en memoria durante la sesión. El servidor determina el rol y verifica todas las operaciones y el stock.

Compilación: `npm run build --workspace @ferrecontrol/web`. Pruebas: `npm test --workspace @ferrecontrol/web -- --watch=false --browsers=ChromeHeadless`.
