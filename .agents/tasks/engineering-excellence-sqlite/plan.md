# Plan de implementación SQLite

## Secuencia propuesta

1. Confirmar el contrato funcional de persistencia: campos, identificador, timestamps, recuperación y comportamiento ante reinicios.
2. Elegir el driver SQLite compatible con Node.js 22, TypeScript, pnpm y el modelo de despliegue Docker del repositorio.
3. Diseñar el esquema mínimo para preguntas y respuestas, incluyendo claves, restricciones e índices justificados.
4. Definir la ubicación configurable del archivo de base de datos y el comportamiento cuando el directorio no existe.
5. Añadir inicialización idempotente y migraciones versionadas, sin ejecutar trabajo de base de datos al importar módulos de rutas.
6. Integrar el repositorio de persistencia con la ruta existente, preservando validaciones y respuestas HTTP acordadas.
7. Añadir pruebas unitarias y de integración con una base temporal aislada, incluyendo reinicio y errores de persistencia.
8. Actualizar documentación, variables de entorno y Docker solo después de validar la implementación.

## Decisiones que deben aprobarse antes de codificar

- Driver: módulo nativo de Node.js, `better-sqlite3` u otra alternativa compatible.
- Persistencia de la respuesta simulada, de una respuesta real futura o de ambas.
- Endpoint de lectura, si el producto lo requiere.
- Nombre de la base de datos y variable de entorno para su ruta.
- Estrategia de migraciones y respaldo en entornos locales y de producción.
- Política de concurrencia, transacciones y manejo de corrupción o disco lleno.

## Riesgos y controles

- **Dependencia nativa:** validar instalación en Node.js 22 y en la imagen Docker antes de integrar.
- **Datos locales en el repositorio:** excluir el archivo SQLite y sus temporales mediante `.gitignore`.
- **Esquema irreversible:** usar migraciones versionadas y respaldos antes de cambios destructivos.
- **Pruebas acopladas al entorno:** usar archivos temporales y limpiar conexiones al terminar cada prueba.
- **Cambio de contrato HTTP:** fijar pruebas de regresión antes de reemplazar la respuesta simulada.

## Criterio de salida de la preparación

No se implementa hasta resolver las decisiones anteriores y contar con criterios de aceptación aprobados.
