# Checklist para la implementación

## Diseño

- [ ] Contrato de persistencia aprobado.
- [ ] Driver y versión compatibles con Node.js 22 y Docker.
- [ ] Esquema, restricciones e índices documentados.
- [ ] Ruta del archivo SQLite configurable y excluida del control de versiones.
- [ ] Migraciones y estrategia de respaldo definidas.

## Implementación

- [ ] Inicialización idempotente sin efectos secundarios al importar rutas.
- [ ] Operaciones de lectura y escritura encapsuladas en un módulo de persistencia.
- [ ] Transacciones usadas donde una operación modifica varios registros.
- [ ] Errores de SQLite convertidos a respuestas HTTP coherentes.
- [ ] Contrato actual de validación y respuesta conservado, salvo cambios aprobados.

## Verificación

- [ ] Pruebas de esquema e inicialización desde una base vacía.
- [ ] Prueba de persistencia tras cerrar y abrir la conexión.
- [ ] Pruebas de entradas inválidas y errores de almacenamiento.
- [ ] Pruebas de regresión de `GET /health` y `POST /questions`.
- [ ] `pnpm test`.
- [ ] `pnpm build`.
- [ ] `pnpm typecheck`.
- [ ] `pnpm lint`.
- [ ] `pnpm format:check`.
- [ ] Smoke test en Docker, si la imagen cambia.

## Documentación y entrega

- [ ] README actualizado con configuración y operación de SQLite.
- [ ] `.gitignore` protege la base local y archivos temporales.
- [ ] No se incluyeron archivos de base de datos en el commit.
- [ ] Commit convencional con las verificaciones ejecutadas.
