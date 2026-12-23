# Engineering Excellence

Primer entregable del proyecto de aprendizaje de ingeniería de software. Expone una API Fastify en TypeScript con una respuesta simulada, sin llamadas a proveedores externos de IA.

## Requisitos

- Node.js 22 LTS
- pnpm 9.15.5
- Docker Desktop, para ejecutar la configuración de Compose

## Instalación

La instalación reproducible usa exactamente las versiones declaradas por el lockfile:

```bash
pnpm install --frozen-lockfile
```

## Desarrollo y ejecución

```bash
pnpm dev
```

La aplicación usa `data/questions.sqlite` por defecto. Se puede cambiar con la variable `DATABASE_PATH`, por ejemplo:

```bash
DATABASE_PATH=data/local.sqlite pnpm dev
```

Para ejecutar la versión compilada: `pnpm build` y luego `pnpm start`. El servidor escucha en `http://localhost:3000`; también se pueden configurar `PORT` y `HOST`.

## API

`POST /questions` recibe un objeto JSON con una propiedad `question` de texto no vacío de hasta 1000 caracteres. Responde con la pregunta y una respuesta simulada:

```bash
curl -X POST http://localhost:3000/questions \\
  -H "content-type: application/json" \\
  -d '{"question":"¿Qué es Fastify?"}'
# {"question":"¿Qué es Fastify?","answer":"This is a simulated answer for the first iteration."}
```

`GET /questions` devuelve el historial persistido, ordenado por el identificador de inserción:

```bash
curl http://localhost:3000/questions
# [{"id":1,"question":"¿Qué es Fastify?","answer":"This is a simulated answer for the first iteration."}]
```

`GET /health` responde `{"status":"ok"}`. El endpoint de preguntas rechaza cuerpos sin `question`, preguntas vacías, valores que no sean texto y propiedades adicionales con HTTP 400.

## Persistencia y límites de esta iteración

La API separa las rutas Fastify, el servicio de preguntas, el repositorio y la conexión de base de datos. SQLite guarda cada pregunta y su respuesta en el archivo indicado por `DATABASE_PATH`; al reiniciar la aplicación, `GET /questions` conserva el historial.

Node.js 22 incluye `node:sqlite`, por lo que esta iteración no añade una dependencia nativa adicional ni necesita compilar un driver externo. La respuesta continúa siendo simulada. No hay proveedor de IA, autenticación, frontend, paginación ni operaciones de actualización o eliminación.

## Calidad

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

El workflow de GitHub Actions ejecuta la instalación congelada con el lockfile y valida formato, lint, tipos, pruebas y build con Node.js 22 y pnpm 9.15.5.

## Docker

Construir la imagen de producción:

```bash
docker build -t engineering-excellence:local .
```

Ejecutar y detener el contenedor directamente:

```bash
docker run --name engineering-excellence -p 3000:3000 engineering-excellence:local
docker stop engineering-excellence
docker rm engineering-excellence
```

La configuración de Compose define `DATABASE_PATH=/app/data/questions.sqlite` y monta el volumen nombrado `questions-data` en `/app/data`. Ese volumen conserva el historial entre reinicios de contenedores. La imagen prepara permisos para el usuario `node` antes de arrancar la aplicación.

```bash
docker compose up -d --build
curl http://localhost:3000/health
# {"status":"ok"}
curl -X POST http://localhost:3000/questions -H "content-type: application/json" -d '{"question":"Docker smoke test"}'
curl http://localhost:3000/questions
docker compose down
```

`docker compose down` detiene los servicios y conserva el volumen nombrado. La imagen compila la aplicación en una etapa separada y ejecuta solo `dist` y las dependencias de producción.

`buildApp` crea la aplicación sin abrir un puerto. `src/server.ts` es el único punto de arranque, por lo que las pruebas usan inyección HTTP de Fastify sin iniciar un proceso servidor.
