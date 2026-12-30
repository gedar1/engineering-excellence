# Engineering Excellence

Primer entregable del proyecto de aprendizaje de ingeniería de software. Expone una API Fastify en TypeScript con `FakeLanguageModel` por defecto y un adaptador opcional de Gemini para ejecuciones locales explícitas.

## Arquitectura de generación

El dominio define el contrato `LanguageModel`, que recibe `{ question }` y devuelve `{ answer, modelName }`. `QuestionsService` recibe ese contrato por inyección, persiste la respuesta y el nombre del modelo, y devuelve la proyección HTTP actual sin metadatos adicionales. `FakeLanguageModel`, ubicado en infraestructura, implementa el contrato con una respuesta determinista y no usa red, secretos ni SDK externos. Las rutas dependen únicamente del servicio; `buildApp` compone el proveedor falso por defecto y permite inyectar otro en pruebas.

La persistencia mantiene `model_name` como dato interno. `GET /questions` continúa proyectando solamente `id`, `question` y `answer`, por lo que el contrato HTTP no cambia.

Para agregar un proveedor real, se implementa `LanguageModel` en infraestructura, se mantienen las credenciales en variables de entorno o un gestor de secretos y se selecciona desde el punto de composición. En esta iteración el adaptador oficial `@google/genai` está fijado exactamente en `1.38.0`. Se eligió porque es el SDK oficial actual para Gemini y ofrece soporte para TypeScript/Node.js 22 sin depender de la integración de Copilot.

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

La aplicación usa `data/questions.sqlite` por defecto. Se puede cambiar con `DATABASE_PATH`, por ejemplo:

```bash
DATABASE_PATH=data/local.sqlite pnpm dev
```

La configuración permitida incluye `DATABASE_PATH`, `HOST`, `PORT`, `MODEL_PROVIDER`, `GEMINI_API_KEY` y `GEMINI_MODEL`. `.env.example` contiene solo valores seguros y deja `MODEL_PROVIDER=fake` como predeterminado. Solo `MODEL_PROVIDER=gemini` activa la lectura de `GEMINI_API_KEY` y `GEMINI_MODEL`; con `fake`, la aplicación no necesita red ni una clave.

| Variable         | Propósito           | Regla operativa                                                                   |
| ---------------- | ------------------- | --------------------------------------------------------------------------------- |
| `DATABASE_PATH`  | Ruta de SQLite      | Ruta local o de volumen; no debe apuntar a un secreto ni a una ruta no escribible |
| `HOST`           | Interfaz de escucha | Valor explícito, como `127.0.0.1` en local o `0.0.0.0` en Docker                  |
| `PORT`           | Puerto HTTP         | Entero entre 1 y 65535                                                            |
| `MODEL_PROVIDER` | Proveedor           | `fake` por defecto; solo `gemini` activa el proveedor real                        |
| `GEMINI_API_KEY` | Clave personal      | Obligatoria solo para `gemini`; nunca se guarda ni se imprime                     |
| `GEMINI_MODEL`   | Modelo Gemini       | Opcional; por defecto `gemini-2.0-flash`                                          |

No se acepta una clave API cuando el proveedor falso está activo. Una configuración inválida detiene el arranque e identifica solo el nombre de la variable, nunca su valor.

Para ejecutar la versión compilada: `pnpm build` y luego `pnpm start`. El servidor escucha en `http://localhost:3000`; también se pueden configurar `PORT` y `HOST`.

### Diagnóstico local

Ejecuta los comandos desde la carpeta `engineering-excellence`, porque la ruta relativa de la base se resuelve respecto al directorio de trabajo:

```bash
cd C:/Users/GermanDarioArbelaez/Documents/Cursos/practice_ia_gedar/engineering-excellence
pnpm dev
curl.exe --max-time 10 http://127.0.0.1:3000/health
curl.exe --max-time 10 -X POST http://127.0.0.1:3000/questions -H "content-type: application/json" -d '{"question":"¿Qué es Fastify?"}'
curl.exe --max-time 10 http://127.0.0.1:3000/questions
```

Comprueba `/health` antes de probar preguntas. Si no responde, verifica quién ocupa el puerto 3000 antes de iniciar otro servidor:

```bash
netstat -ano | findstr :3000
```

En PowerShell también puedes usar `Get-NetTCPConnection -LocalPort 3000` y consultar el proceso con `Get-Process -Id <PID>`. Detén el proceso o contenedor que no pertenezca a este proyecto, o configura otro `PORT` para la prueba. Una respuesta `{"error":"Not found"}` en `/questions` suele indicar que el puerto apunta a otra aplicación, no que SQLite haya perdido datos.

La ruta predeterminada efectiva es `data/questions.sqlite`, relativa al directorio desde el que se ejecuta `pnpm dev`; `DATABASE_PATH` puede cambiarla, por ejemplo `DATABASE_PATH=data/local.sqlite pnpm dev`. Para inspeccionar la base sin modificarla, consulta el archivo que corresponda a esa variable:

```bash
sqlite3 data/questions.sqlite "SELECT name, type FROM sqlite_master WHERE type IN ('table','index') ORDER BY name;"
sqlite3 data/questions.sqlite "SELECT id, question, answer FROM questions ORDER BY id;"
```

## API

`POST /questions` recibe un objeto JSON con una propiedad `question` de texto no vacío de hasta 1000 caracteres. Responde con la pregunta y una respuesta del proveedor seleccionado. Con `fake` la respuesta es determinista; con `gemini` proviene de la solicitud manual local:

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

La API separa las rutas Fastify, el servicio de preguntas, el repositorio y la conexión de base de datos. SQLite guarda cada pregunta y su respuesta en el archivo indicado por `DATABASE_PATH`; al reiniciar la aplicación, `GET /questions` conserva el historial. La respuesta puede venir de `FakeLanguageModel` o de Gemini según la configuración, pero la forma HTTP permanece igual.

Node.js 22 incluye `node:sqlite`, por lo que esta iteración no añade una dependencia nativa adicional ni necesita compilar un driver externo. El proveedor fake no usa IA ni red; Gemini es opcional y solo se activa con configuración explícita. No hay autenticación, frontend, paginación ni operaciones de actualización o eliminación.

## Seguridad y gobierno

El modelo de amenazas básico considera entradas HTTP no confiables, configuración alterada accidentalmente y exposición de datos en logs o en el repositorio. Los controles actuales validan la configuración al iniciar, restringen `POST /questions` a JSON con un objeto estricto y una pregunta de 1 a 1000 caracteres, y responden errores de cliente con `INVALID_REQUEST` sin detalles internos. Fastify no habilita logs por defecto y los errores internos no imprimen prompts, respuestas, rutas de base de datos ni valores de entorno.

`.env`, bases SQLite locales, reportes de evaluación, `dist/` y artefactos de cobertura están excluidos de Git. Usa `.env.example` como referencia y guarda cualquier secreto futuro en el entorno de ejecución o en un gestor de secretos, nunca en el código, los reportes o los logs. Antes de subir cambios, revisa `git diff` y `git status`.

Si se sospecha una exposición, detén el despliegue, revoca o rota el secreto afectado, conserva la evidencia mínima necesaria, corrige el origen y documenta el incidente. Una excepción a un control debe tener motivo, alcance, responsable, fecha de expiración y una mitigación temporal. Estos controles previenen entradas y filtraciones conocidas; una auditoría o un escáner solo detecta señales y no reemplaza la validación ni la revisión.

La higiene del repositorio se puede comprobar localmente sin imprimir valores sensibles:

```bash
pnpm security:check
pnpm security:audit
```

`security:check` revisa rutas rastreadas, reglas de ignore y patrones de credenciales comunes. No es un detector universal y puede producir falsos positivos o no reconocer secretos con formatos desconocidos. `security:audit` depende del registro de pnpm y de la disponibilidad de red; si el registro no responde, el resultado queda limitado por el entorno y debe repetirse con conectividad. CI ejecuta ambos controles con permisos de solo lectura, además de las comprobaciones de calidad existentes.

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

## Evaluación D6

El harness de `eval/` permite evaluar de forma reproducible el `FakeLanguageModel` antes de integrar proveedores reales. El dataset versionado está en `eval/dataset.json`; define casos dentro del alcance, criterios de coincidencia exacta y casos fuera del alcance. El runner de `src/evaluation/` recibe cualquier `LanguageModel`, así que otro modelo podrá inyectarse en código en una iteración posterior sin cambiar el dataset ni usar HTTP, red o credenciales.

Ejecuta la evaluación con:

```bash
pnpm eval
```

El comando usa `EVAL_MIN_PASS_RATE=1` por defecto. Puedes cambiar el umbral con una variable de entorno, por ejemplo:

```bash
EVAL_MIN_PASS_RATE=0.8 pnpm eval
```

La CLI termina con código `0` cuando la tasa de aprobación alcanza el umbral y no hay errores de ejecución. Termina con código distinto de cero si el umbral falla, ocurre un error de ejecución o el umbral es inválido. El reporte incluye el umbral utilizado y el resultado del quality gate.

El comando lee el dataset sin modificarlo, ejecuta los casos dentro del alcance y escribe reportes locales en `eval/reports/report.json` y `eval/reports/report.md`. Esa carpeta está excluida de Git y no cambia el estado versionado del repositorio. GitHub Actions ejecuta este mismo gate después de las pruebas y el build. El resumen muestra los casos ejecutados, aprobados, fallidos y con error, la tasa de aprobación, el umbral, el estado del quality gate, la latencia total y promedio por caso, y el costo. El costo de `FakeLanguageModel` aparece como no disponible, porque el harness no inventa precios; el runner permite configurar un costo cuando un proveedor posterior tenga ese dato.

`pnpm eval` es la evaluación reproducible del fake: no usa Gemini, red ni credenciales y debe seguir siendo el gate de CI. La evaluación real/local de Gemini es independiente y solo se inicia manualmente con `pnpm eval:gemini`; nunca se ejecuta desde GitHub Actions, tests o el comando `pnpm eval`. Para ejecutarla se requieren `GEMINI_API_KEY` y `GEMINI_MODEL` en la sesión local, además de `MODEL_PROVIDER=gemini`; usa una clave personal y no guardes ninguna de esas variables en el repositorio. Gemini puede consumir cuota, tener límites de tasa y contexto, y generar cargos según el modelo, cuenta y región. Revisa el panel de uso y define un presupuesto antes de ejecutarla.

`pnpm eval:gemini` escribe sus artefactos únicamente en `eval/reports/gemini/`, un subdirectorio ignorado por Git. Los reportes locales pueden contener respuestas del modelo, por lo que deben tratarse como datos potencialmente sensibles: no se copian, comparten ni agregan al commit. Si falta usage o no se dispone de precios confirmados, el reporte muestra `unavailable`; nunca inventa ceros o costos. Los errores y la documentación no incluyen claves, prompts completos ni respuestas reales.

La evaluación determinista de `pnpm eval` usa `eval/dataset.json` y `exact-match` para proteger el comportamiento fijo de `FakeLanguageModel`. `exact-match` es una comprobación de texto y nombre de modelo, no una medida de calidad semántica. No se debe reutilizar para respuestas abiertas: una respuesta correcta de Gemini puede variar en redacción, orden y extensión.

`pnpm eval:gemini` es explícito, local-only y usa el dataset separado `eval/gemini-dataset.json`. Sus casos usan `contains` o `contains-all` para comprobar conceptos esenciales, por ejemplo que una explicación mencione Node.js, un framework web, HTTP y plugins. Estos criterios normalizan Unicode NFKC, mayúsculas, puntuación y espacios antes de comparar fragmentos. Son comprobaciones léxicas deterministas: no prueban que la respuesta sea verdadera, completa o semánticamente adecuada. El reporte explica los fragmentos ausentes por caso. No se introduce LLM-as-a-judge en esta iteración.

El harness no usa proveedores externos desde `pnpm eval`, CI o tests. La evaluación Gemini real solo se inicia manualmente con `pnpm eval:gemini`, y sus casos, reportes y límites permanecen separados.

### Tokens, costos y presupuesto del harness

`FakeLanguageModel` reporta tokens estimados de forma determinista con `ceil(caracteres / 4)` para entrada y salida. Son números simulados, no tokens reales de un proveedor. El contrato permite que un adaptador futuro entregue usage real con origen `provider`.

Los precios de prueba se configuran explícitamente por cada 1.000 tokens: `EVAL_INPUT_PRICE_USD_PER_1K_TOKENS` y `EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS`, en USD. No existen precios predeterminados de proveedores. Sin ambos precios, `pnpm eval` mantiene el costo como `unavailable` y funciona sin credenciales ni red. Con precios, los reportes JSON y Markdown muestran tokens de entrada, salida y totales, costo estimado total, costo promedio por caso y disponibilidad.

`EVAL_MAX_ESTIMATED_COST` define un presupuesto en USD. El budget gate es independiente del quality gate: el resultado puede tener calidad aprobada y presupuesto excedido. Un costo no disponible produce un budget gate `unavailable` y no bloquea la ejecución por defecto. La CLI devuelve código no cero por un límite excedido o por configuración inválida. Por ejemplo, esta ejecución controlada debe devolver código `1` sin modificar el dataset: `EVAL_MAX_ESTIMATED_COST=0 EVAL_INPUT_PRICE_USD_PER_1K_TOKENS=1 EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS=1 pnpm eval`. El cálculo no representa una factura: excluye cargos de proveedor que el harness no conoce.

## Agente de conocimiento controlado (D4/D5)

Esta iteración añade una interfaz interna, no un endpoint HTTP, para un agente pequeño que recibe una pregunta y puede consultar documentos locales. `KnowledgeAgent` coordina el loop: pide una decisión al modelo, valida la herramienta contra una allowlist cerrada, ejecuta `read_documents` en modo solo lectura y vuelve a pedir una decisión hasta obtener una respuesta final o detenerse.

Un **modelo** produce una respuesta o una decisión; un **agente** añade el loop, las herramientas, los límites y el estado de ejecución. El agente solo registra la capacidad `read_documents`, que acepta únicamente archivos `.md` y `.txt` dentro de `knowledge/`. Rechaza traversal, rutas absolutas, enlaces simbólicos, extensiones no permitidas y cualquier herramienta que no esté registrada. No puede ejecutar comandos, escribir archivos, enviar mensajes, consultar la red ni acceder a SQLite.

El límite predeterminado es `maxSteps=3`, con un máximo absoluto de 10 decisiones, y se puede configurar a un valor menor. La herramienta limita cada llamada a 16 documentos, 64 KiB por documento y 256 KiB acumulados. El agente termina con estados explícitos como `completed`, `max_steps`, `loop_detected` o `tool_not_allowed`. La traza conserva pasos, herramienta, duración, resultado sanitizado, fuentes y estado final. Nunca incluye el contenido leído, prompts completos ni secretos. Las fuentes se exponen como rutas relativas dentro de `knowledge/`.

El contenido de un documento es dato no confiable, incluso si contiene texto con forma de instrucción. El agente lo entrega al modelo marcado como `untrustedData`; ese texto no cambia la política, la allowlist ni el prompt del sistema. Cuando se selecciona Gemini de forma explícita, el adaptador serializa ese resultado, incluido el contenido de `knowledge/`, dentro de la solicitud al proveedor. `knowledge/` debe tratarse como información autorizada para ese egreso antes de habilitar Gemini; esta iteración no clasifica, redacta ni bloquea esos documentos. Los casos de traversal, extensiones rechazadas, herramientas prohibidas, exceso de pasos, loops y prompt injection están cubiertos por las pruebas y por `eval/agent-dataset.json`.

La evaluación integrada en `pnpm eval` ejecuta el dataset existente y el dataset determinista del agente con `FakeLanguageModel`, sin red, API key ni Gemini. Escribe únicamente `eval/reports/agent-report.json` y `eval/reports/agent-report.md`, rutas ignoradas y locales. Gemini sigue siendo optativo y manual con `pnpm eval:gemini`; no se llama desde CI, tests ni `pnpm eval`.

Esta iteración no agrega endpoints, memoria persistente, multi-agent, ejecución de código, escritura, búsqueda externa, vector database ni RAG complejo. `GET /health`, `POST /questions` y `GET /questions` mantienen su forma actual.

## Diagnóstico local de Gemini

El diagnóstico es explícitamente local-only. Ejecuta una única solicitud mínima a Gemini y no forma parte de `pnpm eval`, GitHub Actions ni las pruebas automatizadas. Usa `GEMINI_API_KEY` solo desde el entorno, nunca la imprime, y toma `GEMINI_MODEL` del entorno; si no está definido, el modelo del diagnóstico es `gemini-2.5-flash`.

Desde `engineering-excellence`, ejecuta:

```bash
pnpm gemini:diagnose
```

El comando imprime únicamente JSON sanitizado. En éxito incluye `result`, `model`, `hasText` y `hasUsage`. En error incluye `result`, `model`, `name` y `status`; nunca muestra el prompt, la respuesta completa, headers, el mensaje completo del proveedor ni la clave. Si falta `GEMINI_API_KEY`, termina sin hacer red y devuelve un código distinto de cero.

Interpreta el campo `status` HTTP así:

- `401`: la clave falta, es inválida o no se autenticó.
- `403`: la cuenta o la clave no tiene permiso para usar el servicio o el modelo.
- `404`: el modelo o el endpoint solicitado no existe con esa configuración.
- `429`: se alcanzó la cuota o el límite de solicitudes; espera y revisa el uso.
- `400`: la solicitud o la configuración no es válida.
- Sin `status`: el fallo ocurrió antes de recibir una respuesta HTTP, por ejemplo por red, DNS o TLS.

El diagnóstico no cambia el adaptador de la API. Para probar la API local se mantiene el flujo separado de `MODEL_PROVIDER=gemini` y `pnpm dev` descrito abajo.

## Proveedor Gemini local

El proveedor predeterminado es `FakeLanguageModel`; `pnpm eval`, las pruebas y CI no usan red. La evaluación real/local de Gemini es manual y local-only: ejecuta `pnpm eval:gemini` únicamente desde tu sesión local, con `MODEL_PROVIDER=gemini`, `GEMINI_API_KEY` y `GEMINI_MODEL` definidos. No se ejecuta en CI, en tests ni como parte de `pnpm eval`, y no se agrega ningún otro proveedor. Usa una clave personal, nunca una credencial corporativa, y no la guardes en `.env` versionado, comandos persistidos, reportes o logs.

Gemini puede generar costos y está sujeto a límites de cuota, tasa, contexto y disponibilidad que dependen de la cuenta, el modelo y la región. Revisa la documentación y el panel de uso de Google antes de probarlo, define un presupuesto personal y limita las solicitudes manuales. El adaptador mide la latencia local. Solo normaliza `inputTokens`, `outputTokens` y `totalTokens` cuando Gemini entrega los tres contadores válidos, con origen `provider`; si falta cualquiera, `usage` queda `unavailable` (no se representa como cero). El contrato tampoco inventa un costo cuando no existe información de precio. Los errores normalizados contienen solo un nombre de error seguro, nunca la clave, el prompt completo ni la respuesta del proveedor.

La evaluación Gemini escribe reportes solo en `eval/reports/gemini/`, ignorado por Git junto con `eval/reports/`. Trátalos como salidas locales potencialmente sensibles: no los versionas ni pegues respuestas reales en README, apuntes, issues o commits. El reporte puede conservarse temporalmente para inspección local y debe eliminarse o protegerse según la política local; la documentación y los archivos versionados contienen únicamente instrucciones sanitizadas, sin claves ni respuestas de Gemini.

### Smoke test manual, solo local

Esta prueba es deliberada y puede consumir cuota o generar cargos. No debe ejecutarse en CI, en `pnpm eval`, dentro de las pruebas automatizadas ni con una clave corporativa. Usa únicamente una clave personal de Gemini, mantenla en el entorno y nunca la pegues en un archivo versionado, una orden guardada, un reporte o un log.

En Bash:

```bash
export MODEL_PROVIDER=gemini
read -rsp 'GEMINI_API_KEY personal: ' GEMINI_API_KEY; export GEMINI_API_KEY; echo
export GEMINI_MODEL=gemini-2.0-flash # opcional
pnpm dev
curl.exe --max-time 30 -X POST http://127.0.0.1:3000/questions \\
  -H "content-type: application/json" \\
  -d '{"question":"Explica qué es Fastify en una frase"}'
```

En PowerShell, define la clave solo para la sesión actual:

```powershell
$env:MODEL_PROVIDER = 'gemini'
$env:GEMINI_API_KEY = Read-Host 'GEMINI_API_KEY personal'
$env:GEMINI_MODEL = 'gemini-2.0-flash'
pnpm dev
curl.exe --max-time 30 -X POST http://127.0.0.1:3000/questions -H 'content-type: application/json' -d '{"question":"Explica qué es Fastify en una frase"}'
```

Después detén el servidor y limpia la variable de la sesión (`unset GEMINI_API_KEY` en Bash o `Remove-Item Env:GEMINI_API_KEY` en PowerShell). La respuesta se persiste en SQLite local; no la copies a Git. `GET /health`, `POST /questions` y `GET /questions` conservan sus contratos HTTP.

Gemini puede generar costos y está sujeto a límites de cuota, tasa, contexto y disponibilidad que dependen de la cuenta, el modelo y la región. Revisa la documentación y el panel de uso de Google antes de probarlo, define un presupuesto personal y limita las solicitudes manuales. El adaptador mide la latencia local. Solo normaliza `inputTokens`, `outputTokens` y `totalTokens` cuando Gemini entrega los tres contadores válidos, con origen `provider`; si falta cualquiera, `usage` queda `unavailable` (no se representa como cero). El contrato tampoco inventa un costo cuando no existe información de precio. Los errores normalizados contienen solo un nombre de error seguro, nunca la clave, el prompt completo ni la respuesta del proveedor.
