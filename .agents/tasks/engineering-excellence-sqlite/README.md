# Preparación de implementación: persistencia SQLite

## Contexto

El repositorio expone una API Fastify en TypeScript con respuestas simuladas y actualmente no usa persistencia. Esta carpeta prepara la implementación de SQLite sin modificar el código de la aplicación.

## Objetivo de la siguiente etapa

Sustituir la respuesta simulada de `POST /questions` por una operación persistente en SQLite, manteniendo el contrato HTTP existente y agregando la capacidad de consultar los registros almacenados únicamente cuando se defina el endpoint correspondiente.

## Límites

- No incluye cambios de código en esta etapa.
- No define todavía una librería SQLite concreta.
- No añade migraciones, tablas ni dependencias.
- No cambia rutas, respuestas ni validaciones existentes hasta la etapa de implementación aprobada.
- No incluye push remoto.

## Estado de referencia

- Rama: `main`
- SHA base: `57fdfb2ae1cf7eed4f57642cb73351061a64b549`
- API actual: `GET /health` y `POST /questions`.
- Persistencia actual: inexistente.

## Entregables preparados

- `plan.md`: diseño de trabajo y decisiones pendientes.
- `checklist.md`: criterios de implementación y verificación.
