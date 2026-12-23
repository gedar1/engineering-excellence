# Engineering Excellence

Primer entregable del proyecto de aprendizaje de ingeniería de software. Expone una API Fastify en TypeScript con una respuesta simulada, sin llamadas a proveedores externos de IA.

## Requisitos

- Node.js 22 LTS
- pnpm 9 o posterior

## Instalación

```bash
pnpm install
```

## Desarrollo y ejecución

```bash
pnpm dev
```

Para ejecutar la versión compilada: `pnpm build` y luego `pnpm start`. El servidor escucha en `http://localhost:3000`; se pueden configurar `PORT` y `HOST`.

## API

```bash
curl http://localhost:3000/health
# {"status":"ok"}

curl -X POST http://localhost:3000/questions -H "content-type: application/json" -d '{"question":"¿Qué es Fastify?"}'
# {"question":"¿Qué es Fastify?","answer":"This is a simulated answer for the first iteration."}
```

El endpoint rechaza cuerpos sin `question`, preguntas vacías, valores que no sean texto y propiedades adicionales con HTTP 400.

## Calidad

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm format:check
```

`buildApp` crea la aplicación sin abrir un puerto. `src/server.ts` es el único punto de arranque, por lo que las pruebas usan inyección HTTP de Fastify sin iniciar un proceso servidor.
