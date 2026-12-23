# Implementation Plan

- [ ] 1. Introducir la configuración de persistencia y el acceso SQLite con el módulo integrado `node:sqlite` de Node.js 22.
      Usar `DatabaseSync` para evitar una dependencia nativa adicional y mantener la imagen `node:22-slim` sencilla; resolver `DATABASE_PATH` con un valor local como `data/questions.sqlite`, crear el directorio padre cuando sea necesario y ejecutar una inicialización idempotente de la tabla `questions` (id, question, answer, created_at). Encapsular la conexión y el SQL en infraestructura y repositorio, sin abrir la base al importar rutas.
      Files: `src/config.ts` (crear), `src/infrastructure/sqlite.ts` (crear), `src/repositories/questions-repository.ts` (crear), `package.json`, `pnpm-lock.yaml`.
      Verify: `pnpm typecheck` y `pnpm build` — el acceso `node:sqlite` compila con Node.js 22 y se genera `dist` sin errores.

- [ ] 2. Separar el servicio de preguntas e integrar POST y GET sin cambiar la validación existente.
      Crear contratos explícitos para la pregunta persistida y el resultado de respuesta simulada, mover la generación de la respuesta y la coordinación de persistencia a un servicio, e inyectar dependencias desde `buildApp` para que cada app de prueba pueda usar una base aislada. Mantener `POST /questions` con su cuerpo estricto y respuesta `{ question, answer }`, hacer que `GET /questions` devuelva el historial persistido en un orden determinista, y conservar `GET /health` y el manejador de errores claros.
      Files: `src/types/questions.ts` (crear), `src/services/questions-service.ts` (crear), `src/routes/questions.ts`, `src/app.ts`, `src/server.ts`.
      Verify: `pnpm test` — pasan las regresiones de salud, POST y entradas inválidas, además de las pruebas de historial y persistencia tras recrear la app.

- [ ] 3. Ampliar la cobertura unitaria y de integración con aislamiento de bases de datos.
      Añadir pruebas del repositorio/servicio para inicialización desde una base vacía, inserción, consulta y reapertura; ampliar las pruebas HTTP para GET, persistencia de POST, validaciones actuales y separación entre archivos temporales por prueba. Cerrar siempre conexiones y eliminar temporales desde los hooks de prueba, sin usar la base local por defecto.
      Files: `tests/app.test.ts`, `tests/questions-repository.test.ts` (crear), `tests/questions-service.test.ts` (crear, si la separación requiere pruebas unitarias directas), `vitest.config.ts` solo si hace falta configurar el entorno.
      Verify: `pnpm test` — todas las pruebas Vitest pasan sin compartir registros entre casos.

- [ ] 4. Configurar operación local y Docker, y documentar la decisión y el contrato.
      Excluir `data/*.sqlite`, archivos SQLite auxiliares y cualquier dato temporal en `.gitignore`; montar un volumen persistente en Compose y configurar `DATABASE_PATH` dentro del contenedor con una ruta escribible por el usuario `node`. Actualizar README con `DATABASE_PATH`, esquema/alcance de SQLite integrado en Node 22, los contratos de POST/GET, comandos de pruebas y smoke tests Docker; actualizar el contrato técnico del MVP solo si existe un documento específico que deba reflejar esta decisión.
      Files: `.gitignore`, `docker-compose.yml`, `Dockerfile` solo si el runtime necesita un ajuste, `README.md`, documentación técnica/MVP existente solo si se localiza durante la implementación.
      Verify: `pnpm install --frozen-lockfile`, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`; después `docker compose up -d --build`, comprobar `curl http://localhost:3000/health`, `curl -X POST .../questions` y `curl http://localhost:3000/questions`, y finalizar con `docker compose down`. Confirmar con `git status --short` que no aparecen bases SQLite ni datos temporales.

## Decisiones y límites

- Se elige `node:sqlite`/`DatabaseSync`, disponible en Node.js 22, porque elimina compilación de una dependencia nativa en Docker y es suficiente para una tabla y el volumen actual. No se añade proveedor externo de IA, autenticación, frontend ni un sistema de migraciones complejo; la creación idempotente de la tabla es lo único necesario en esta iteración.
- La base por defecto es `data/questions.sqlite`; `DATABASE_PATH` permite usar otra ruta. Las pruebas pasan rutas temporales mediante inyección, no modifican la base local.
- El registro persistido contiene la pregunta, la respuesta simulada y una marca temporal; el endpoint de historial expone los registros según el contrato que implementen los tipos y pruebas, sin inventar paginación o filtros no solicitados.

## Digest

- `src/app.ts`, `src/routes/questions.ts`: `buildApp()` y el plugin `questionsRoutes`, actualmente responsables de registrar health, validar POST y generar la respuesta; se modifican para construir/integrar las dependencias y registrar POST/GET. Regresión cubierta por `tests/app.test.ts`; verificar con `pnpm test`, `pnpm typecheck`, `pnpm build`.
- `src/server.ts`: arranque actual que llama `buildApp()` y lee `PORT`/`HOST`; conservarlo como único punto de arranque y permitir que la configuración de base llegue desde el entorno. Verificar con `pnpm build` y smoke test Docker.
- `src/config.ts`, `src/infrastructure/sqlite.ts`, `src/repositories/questions-repository.ts`: nuevos límites de configuración, conexión/tabla y operaciones persistentes. Cubrir con `tests/questions-repository.test.ts` y `tests/app.test.ts`; verificar con `pnpm test` y `pnpm typecheck`.
- `src/types/questions.ts`, `src/services/questions-service.ts`: nuevos contratos y coordinación de respuesta simulada + repositorio. Cubrir con pruebas unitarias del servicio si se crea el archivo y con integración HTTP; verificar con `pnpm test`.
- `tests/app.test.ts`, `tests/questions-repository.test.ts`, `tests/questions-service.test.ts`: pruebas de regresión, persistencia, historial, invalidación y aislamiento. Verificar con `pnpm test`.
- `package.json`, `pnpm-lock.yaml`: reflejar únicamente el script/dependencia estrictamente necesaria, preferentemente ninguna dependencia SQLite si `node:sqlite` está disponible en el Node 22 del proyecto. Verificar `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm build`.
- `.gitignore`, `docker-compose.yml`, `Dockerfile`, `README.md`: excluir datos, persistir el volumen/configurar runtime solo donde sea necesario y documentar operación. Verificar `pnpm format:check`, `pnpm lint`, los comandos completos de calidad y el smoke test Docker.

Limitaciones conocidas: `node:sqlite` depende de la versión efectiva de Node.js 22; se debe comprobar que el Node 22 usado localmente y por la imagen expone ese módulo. La solución no cubre concurrencia avanzada, backups, recuperación de corrupción, paginación ni migraciones más allá de crear la tabla inicial.
