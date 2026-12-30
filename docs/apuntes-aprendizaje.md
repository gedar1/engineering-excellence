# Apuntes de aprendizaje: evaluación de modelos

Estos apuntes reúnen preguntas conceptuales surgidas durante el aprendizaje del proyecto Engineering Excellence. Son material de estudio y de repaso; no representan resultados oficiales del assessment ni sustituyen la evidencia técnica del repositorio.

## Cómo usar estos apuntes

1. Lee primero la pregunta e intenta responderla con tus propias palabras.
2. Compara tu respuesta con la respuesta corta y la explicación.
3. Revisa el ejemplo aplicado para relacionar el concepto con el código del proyecto.
4. Usa la pregunta de repaso para comprobar si puedes explicar el tema sin consultar estas notas.
5. Cuando el proyecto evolucione, actualiza los ejemplos y conserva separados los conceptos, los contratos y los resultados de cada ejecución.

## Tema: evaluation harness

### Pregunta

**¿Qué es un evaluation harness? ¿Incluye el runner, la CLI, la carpeta eval y los reportes?**

### Respuesta corta

Un **evaluation harness** es la infraestructura reproducible que ejecuta casos de evaluación contra un modelo, aplica criterios, calcula métricas y genera reportes. Puede incluir el dataset, el runner, el evaluador, las métricas, el reporter, la CLI y sus pruebas.

El dataset y el código forman parte del harness. Los reportes son artefactos generados por el harness, no necesariamente parte de su código fuente. La carpeta `eval/` suele organizar el dataset y la salida de evaluación, mientras la implementación puede vivir también en `src/evaluation/`. `FakeLanguageModel` es el sistema evaluado, o el adaptador del sistema evaluado, no el harness.

### Explicación

El harness convierte una evaluación manual o improvisada en un proceso repetible. Para cada caso, carga una entrada conocida, invoca un modelo mediante un contrato estable, compara la respuesta con uno o más criterios, registra el resultado y agrega métricas.

Sus piezas típicas son:

- **Dataset:** casos de prueba, entradas esperadas, alcance y criterios.
- **Runner:** orquesta la ejecución de los casos y produce un resultado por caso.
- **Evaluador:** decide si una respuesta cumple el criterio del caso.
- **Métricas:** resume aprobación, errores, latencia, tokens, costo u otras señales.
- **Reporter:** transforma los resultados en JSON, Markdown u otro formato.
- **CLI:** permite iniciar la evaluación con un comando reproducible, por ejemplo `pnpm eval`.
- **Pruebas:** comprueban que el harness y sus contratos sigan funcionando.

El harness debe separar la ejecución de la presentación. El runner puede devolver resultados estructurados y el reporter puede convertirlos en `report.json` o `report.md`. Así, un nuevo formato de reporte no obliga a cambiar la lógica que invoca al modelo.

En este proyecto, `eval/dataset.json` contiene los casos, `src/evaluation/` contiene la lógica de evaluación y `pnpm eval` inicia el proceso. Los reportes del fake se generan en `eval/reports/`. Esos reportes describen una ejecución concreta y no deben confundirse con la definición del harness ni presentarse como resultados oficiales del assessment. `pnpm eval` conserva un flujo reproducible con `FakeLanguageModel`: no usa Gemini, red ni credenciales, y es el flujo que usan las pruebas y CI. La evaluación real/local de Gemini está separada y se inicia manualmente con `pnpm eval:gemini`; no forma parte de `pnpm eval` ni de GitHub Actions.

`pnpm eval:gemini` requiere una sesión local con `MODEL_PROVIDER=gemini`, `GEMINI_API_KEY` y `GEMINI_MODEL`. Puede consumir cuota y generar costos según el modelo, cuenta y región, además de estar sujeta a límites de tasa y contexto. El costo o usage queda `unavailable` cuando faltan datos confirmados. Sus reportes se escriben en `eval/reports/gemini/`, ignorado por Git. Como pueden contener respuestas potencialmente sensibles, se inspeccionan solo localmente y no se copian a archivos versionados, commits, logs o documentación. La documentación debe incluir únicamente ejemplos sanitizados.

### Ejemplo aplicado al proyecto

El flujo conceptual es:

```text
pnpm eval
  -> carga eval/dataset.json
  -> runner invoca LanguageModel
  -> FakeLanguageModel devuelve una respuesta determinista
  -> evaluador aplica el criterio del caso
  -> métricas agregan aprobados, fallidos, latencia y costo
  -> reporter escribe eval/reports/report.json y report.md
```

`FakeLanguageModel` permite validar el flujo sin red, credenciales ni un proveedor externo. Más adelante, otro proveedor puede implementar el mismo contrato `LanguageModel` y ser inyectado en el runner sin cambiar la idea central del dataset ni la forma de producir resultados.

### Ideas clave

- El harness es el sistema completo de ejecución y evaluación reproducible.
- El runner es una pieza del harness, no un sinónimo de todo el harness.
- La CLI es la puerta de entrada para ejecutar el proceso.
- El dataset y el código son entradas versionadas del sistema.
- Los reportes son salidas generadas de una ejecución.
- El modelo evaluado no es el harness.
- Un modelo falso ayuda a probar el harness antes de conectar un proveedor real.

### Pregunta de repaso

Si mañana se cambia `FakeLanguageModel` por un proveedor real, ¿qué piezas del harness deberían permanecer estables y qué pieza debería cambiar principalmente?

## Tema: contratos entre dataset, modelo, runner y reporte

### Pregunta

**¿Los esquemas del dataset, la respuesta del modelo, el resultado del runner y el reporte dependen entre sí o se estructuran explícitamente?**

### Respuesta corta

Deben existir contratos separados y una dependencia controlada. El dataset define la tarea y sus criterios. El proveedor devuelve una respuesta normalizada mediante `LanguageModel`. El runner produce un resultado estable por caso. El reporte agrega los resultados y las métricas.

Los contratos se relacionan, pero no deben acoplarse accidentalmente. El dataset puede describir qué evaluar sin conocer los detalles internos de un proveedor. El runner puede consumir una respuesta normalizada sin depender del SDK de ese proveedor. El reporter puede leer resultados estables sin volver a ejecutar el modelo.

### Explicación

Una separación explícita permite cambiar una capa sin reescribir las demás:

1. **Dataset:** expresa la entrada de la tarea y cómo se evalúa. Puede incluir `id`, `question`, alcance y criterios.
2. **Respuesta del modelo:** representa la salida normalizada que necesita el harness, por ejemplo `answer` y `modelName`. Un adaptador traduce la respuesta específica de un SDK a este contrato.
3. **Resultado del runner:** conserva el vínculo con el caso y registra la respuesta, el estado, los errores y datos de ejecución como la latencia.
4. **Reporte:** agrega los resultados por caso y expone métricas como tasa de aprobación, latencia y costo.

La dependencia correcta es intencional: el resultado del runner necesita identificar el caso del dataset y contener una respuesta del modelo; el reporte necesita los resultados del runner para calcular agregados. Eso no significa que todos compartan un único tipo grande ni que el proveedor conozca el esquema del reporte.

#### Contrato del dataset

```json
{
  "id": "fastify-definition",
  "question": "¿Qué es Fastify?",
  "criteria": {
    "type": "exact-match",
    "answer": "This is a simulated answer for the first iteration.",
    "modelName": "fake"
  }
}
```

#### Contrato de respuesta del modelo en TypeScript

```ts
type LanguageModelResponse = {
  answer: string;
  modelName: string;
};

interface LanguageModel {
  answer(input: { question: string }): Promise<LanguageModelResponse>;
}
```

#### Contrato de resultado del runner en TypeScript

```ts
type CaseResult = {
  caseId: string;
  passed: boolean;
  response?: LanguageModelResponse;
  latencyMs: number;
  error?: string;
};
```

#### Contrato resumido del reporte en JSON

```json
{
  "summary": {
    "total": 1,
    "passed": 1,
    "failed": 0,
    "passRate": 1
  },
  "cases": [{ "caseId": "fastify-definition", "passed": true, "latencyMs": 2 }]
}
```

Los nombres exactos pueden variar según la implementación. Lo importante es que cada contrato tenga una responsabilidad clara y una forma estable de evolucionar.

### Exact-match y criterios configurables

El criterio `exact-match` compara una respuesta con un valor esperado completo. Es determinista y fácil de probar, por lo que resulta adecuado para `FakeLanguageModel` y para una primera versión del harness. Sin embargo, es demasiado rígido para muchas respuestas de un proveedor real: una respuesta correcta puede usar palabras diferentes, ordenar la información de otra forma o incluir una explicación adicional.

Una estrategia más flexible permite declarar el tipo de criterio por caso:

- **`contains`:** exige que la respuesta contenga uno o más fragmentos.
- **`regex`:** comprueba que la respuesta coincida con una expresión regular controlada.
- **`json-schema`:** valida que una respuesta estructurada cumpla un esquema JSON.
- **`must-abstain`:** comprueba que el modelo se abstenga cuando la tarea está fuera de alcance o no tiene información suficiente.

Los criterios configurables deben definir con claridad qué significa aprobar y cómo se registran los errores. La flexibilidad no debe convertirse en reglas ambiguas que produzcan métricas difíciles de interpretar. Para un proveedor real, puede ser necesario combinar criterios estructurales, validaciones de seguridad y evaluación semántica.

### Ejemplo aplicado al proyecto

En la implementación actual, el dataset describe casos para `FakeLanguageModel`, y el runner recibe un `LanguageModel` en lugar de llamar directamente a una clase concreta. Esa decisión permite reutilizar el runner con otro adaptador.

El acoplamiento actual está en la comparación exacta: el caso espera una respuesta y un nombre de modelo concretos. Esto es adecuado para confirmar el comportamiento determinista del modelo simulado, pero es demasiado acoplado a respuesta exacta para un proveedor real. Una evolución razonable sería mantener el contrato normalizado y permitir que cada caso declare si usa `exact-match`, `contains`, `regex`, `json-schema` o `must-abstain`, sin hacer que el reporte dependa de un SDK específico.

### Ideas clave

- Los contratos se estructuran explícitamente; no se deben inferir de forma accidental.
- El dataset define la tarea y los criterios.
- `LanguageModel` normaliza la salida del proveedor.
- El runner devuelve un resultado estable por caso.
- El reporte agrega resultados y métricas; no debe invocar al modelo.
- `exact-match` es determinista, pero limita la evaluación de proveedores reales.
- Los criterios `contains`, `regex`, `json-schema` y `must-abstain` permiten expresar necesidades distintas.
- Un proveedor real debe adaptarse al contrato del harness, no al revés.

### Pregunta de repaso

Si el proveedor real devuelve `{ outputText, provider, usage }` en lugar de `{ answer, modelName }`, ¿en qué capa convertirías esos campos y por qué no cambiarías directamente el contrato del reporte?

### Decisión para respuestas abiertas

`exact-match` protege el contrato textual de `FakeLanguageModel`, pero no es adecuado para Gemini: una respuesta correcta puede cambiar su redacción sin cambiar sus conceptos. Por eso `pnpm eval:gemini` carga `eval/gemini-dataset.json`, separado de `eval/dataset.json`, y usa `contains`/`contains-all` para exigir conceptos esenciales de Fastify.

Estos criterios aplican una normalización determinista: Unicode NFKC, minúsculas, puntuación convertida en separadores y espacios compactados. La comparación resultante es léxica. Encontrar `Node.js`, `web framework`, `HTTP` y `plugins` no demuestra verdad, completitud ni comprensión semántica, y una ausencia puede ser un falso negativo por sinónimos. El reporte conserva la explicación y los fragmentos faltantes para que la limitación sea visible. Esta iteración no usa LLM-as-a-judge.

### Temas pendientes por estudiar

- **Evaluación semántica:** cómo medir si una respuesta es correcta aunque no coincida literalmente con el texto esperado.
- **Diseño de datasets:** cobertura, casos normales, casos límite, casos fuera de alcance, balance y versionado.
- **Métricas de calidad:** exactitud, precisión, recuperación, criterios por tarea y límites de interpretación.
- **Latencia:** medición por caso, percentiles, tiempo de red y diferencias entre latencia del proveedor y del harness.
- **Tokens:** tokens de entrada y salida, límites de contexto y relación entre uso y calidad.
- **Costos:** precios por proveedor, cálculo reproducible, moneda, redondeo y costos que no deben inventarse cuando faltan datos.
- **Comparación entre proveedores:** mantener constantes dataset, criterios, parámetros y entorno para que la comparación sea válida.
- **LLM-as-a-judge:** usos posibles para evaluar respuestas abiertas, calibración de jueces, sesgos, variabilidad, costo y riesgos de delegar la evaluación a otro modelo.

## Tema: secretos y validación de seguridad

Un secreto es cualquier valor cuya exposición permite acceder a un sistema o recurso, como una clave API, una contraseña o un token. Los secretos no deben entrar al repositorio, a los reportes ni a los logs. `.env.example` puede documentar nombres y valores seguros, pero nunca credenciales reales. La aplicación valida `HOST`, `PORT` y `DATABASE_PATH` al iniciar y muestra solo el nombre de la variable inválida.

Un trust boundary es el punto donde datos externos entran al sistema. `POST /questions` cruza ese límite, por lo que el esquema valida el tipo de cuerpo, `Content-Type`, propiedades permitidas y la longitud de `question`. Validar antes de ejecutar el servicio evita persistir o procesar entradas que no cumplen el contrato.

Un control preventivo bloquea una condición antes de que cause daño. El esquema HTTP y la validación de configuración son controles preventivos. Un escáner de secretos, una auditoría de dependencias o una revisión de Git detectan señales después de que aparecen en el código o en el entorno. Detectar ayuda a responder, pero no sustituye prevenir: una credencial detectada ya pudo haber sido copiada y debe rotarse.

### Pregunta de repaso

¿Por qué un valor en `.env.example` puede ser seguro mientras una clave API en el mismo archivo no lo es?

## Tema: gobernanza de sistemas de IA

### Pregunta

**¿Gobernanza significa configurar permisos para la IA?**

### Respuesta corta

La gobernanza incluye configurar permisos, pero es más amplia. Define las reglas para usar la IA de forma segura, responsable y controlable. Abarca los permisos y también los datos permitidos, la seguridad, la calidad, los costos, las responsabilidades, el monitoreo, las excepciones y el ciclo de vida del sistema.

Los **permisos** indican qué puede hacer una identidad o componente, sobre qué recurso y bajo qué condiciones. La **gobernanza** establece el conjunto de reglas, procesos y controles que determinan qué uso es aceptable, quién responde por él, cómo se verifica y qué ocurre cuando algo cambia o falla. Por tanto, los permisos son una parte de la gobernanza, no su definición completa.

### Explicación

Una política de gobernanza puede responder preguntas como estas:

- **Uso:** ¿para qué tareas se permite usar la IA y cuáles quedan fuera de alcance?
- **Datos:** ¿qué información puede recibir, conservar o devolver? ¿Se permiten datos personales, confidenciales o secretos?
- **Seguridad:** ¿cómo se protegen los secretos, las entradas, las salidas y las integraciones?
- **Calidad:** ¿qué pruebas, criterios de evaluación y revisión humana son necesarios?
- **Costos:** ¿qué límites de uso, presupuesto o aprobación existen?
- **Responsabilidades:** ¿quién es dueño del sistema, revisa sus resultados y responde por incidentes?
- **Monitoreo:** ¿qué métricas, registros y alertas se revisan?
- **Excepciones:** ¿quién puede aprobar una desviación y cómo queda documentada?
- **Ciclo de vida:** ¿cómo se versiona, modifica, evalúa, retira o reemplaza el sistema?

Los permisos se vuelven relevantes cuando la IA puede acceder a herramientas o sistemas externos. En ese caso, la gobernanza debe definir qué herramientas están autorizadas, qué acciones requieren aprobación, qué datos pueden cruzar cada límite y cómo se auditan las acciones. Una aplicación puede tener permisos técnicamente correctos y aun así carecer de gobernanza si nadie ha definido sus límites de uso, responsables, controles de calidad o proceso de retiro.

### Ejemplo aplicado al proyecto

Actualmente el proyecto ya tiene controles de configuración, manejo de secretos, CI, evaluación y dependencias. Esos controles forman parte de la gobernanza técnica: validan el entorno, protegen credenciales, comprueban cambios, miden el comportamiento y ayudan a controlar la cadena de dependencias.

Todavía no existe autorización de herramientas ni de acciones porque `FakeLanguageModel` no accede a sistemas externos. En consecuencia, no hay permisos de calendario, correo, base de datos o ejecución de comandos que configurar para este modelo. Si más adelante se añade una herramienta, la gobernanza tendría que definir su alcance, los datos permitidos, las acciones de solo lectura o escritura, las aprobaciones requeridas, el registro de actividad y el procedimiento ante errores o excepciones.

Un ejemplo de política para un asistente interno sería:

> El asistente puede consultar la base de conocimiento interna y responder preguntas de trabajo, pero no puede acceder a secretos ni enviar mensajes, modificar registros o ejecutar comandos. Solo puede recibir datos corporativos clasificados como internos. Las respuestas sobre temas sensibles requieren revisión humana. Toda versión debe pasar CI y evaluación antes de publicarse, el uso debe registrarse sin almacenar secretos y cualquier excepción necesita aprobación del responsable del sistema.

### Ideas clave

- Gobernanza es el marco de reglas, responsabilidades y controles para dirigir el uso de la IA.
- Los permisos describen acciones autorizadas sobre recursos concretos.
- Los permisos son una parte de la gobernanza, junto con datos, seguridad, calidad, costos, monitoreo y ciclo de vida.
- Un sistema sin acceso externo puede necesitar gobernanza aunque todavía no requiera autorización de herramientas.
- Las excepciones deben aprobarse y quedar documentadas.

### Pregunta de repaso

Si mañana el asistente pudiera consultar una base de datos y enviar correos, ¿qué reglas de gobernanza definirías antes de conceder esos permisos?

## Tema: tokens, costos y presupuesto de evaluación

El harness registra `inputTokens`, `outputTokens` y `totalTokens` cuando el modelo entrega usage. `FakeLanguageModel` usa una aproximación determinista de `ceil(caracteres / 4)` para cada texto. Es un número simulado para probar el flujo, no el conteo de tokens de un proveedor real. Un adaptador futuro debe traducir el usage real del proveedor al contrato normalizado y declarar su origen como `provider`.

Los precios de esta iteración son opcionales y siempre explícitos: `EVAL_INPUT_PRICE_USD_PER_1K_TOKENS` y `EVAL_OUTPUT_PRICE_USD_PER_1K_TOKENS` expresan dólares por cada 1.000 tokens. No hay precios predeterminados de OpenAI, Azure ni de otro proveedor. Si faltan precios o usage, el costo queda `unavailable`; el reporte no inventa un valor. Cuando hay precios, el reporte muestra el costo total y el promedio por caso.

`EVAL_MAX_ESTIMATED_COST` define un límite en USD para un costo confirmado. El budget gate es independiente del quality gate: un resultado puede aprobar calidad y exceder presupuesto. Un costo `unavailable` deja el budget gate como `unavailable` y no bloquea la ejecución predeterminada. La CLI sí termina con código distinto de cero por una configuración inválida o por un presupuesto excedido.

Estos números no incluyen cargos de red, almacenamiento, herramientas, descuentos, impuestos ni otros cargos de un proveedor. La medición simulada solo prepara contratos y controles; no sustituye una factura ni una medición real.

### Adaptador Gemini

Gemini es una integración optativa para pruebas manuales locales. `FakeLanguageModel` sigue siendo el proveedor determinista para evaluación, pruebas y CI: `pnpm eval` no usa Gemini y GitHub Actions tampoco. La ejecución real/local se inicia manualmente con `pnpm eval:gemini`, usando `MODEL_PROVIDER=gemini`, `GEMINI_API_KEY` y `GEMINI_MODEL` en la sesión local. No se usan credenciales de Copilot corporativo ni se agrega otro proveedor.

La ejecución real puede consumir cuota y generar costos. Los límites de tasa, contexto y disponibilidad dependen del modelo, la cuenta y la región, así que se debe revisar el panel de uso y definir un presupuesto personal. Los reportes Gemini se escriben en `eval/reports/gemini/`, que está ignorado por Git. Pueden contener respuestas potencialmente sensibles y solo se manejan localmente; nunca se agregan al repositorio, a commits, a logs ni a estos apuntes. Si faltan contadores de usage válidos o precios confirmados, el resultado es `unavailable`, no un cero inventado.

Prueba manual, solo con una clave personal configurada en el entorno y sin guardar la salida:

```bash
export MODEL_PROVIDER=gemini
export GEMINI_API_KEY
pnpm dev
curl.exe --max-time 30 -X POST http://127.0.0.1:3000/questions -H "content-type: application/json" -d '{"question":"Explica qué es Fastify en una frase"}'
```

Gemini puede generar costos y está sujeto a límites. El adaptador mide la latencia local de la solicitud, conserva el nombre configurado y solo publica tokens cuando Gemini entrega los tres contadores válidos. Los campos incompletos y el costo quedan `unavailable`; no se inventan ceros ni precios. Los errores no incluyen la clave, el prompt completo ni el cuerpo de respuesta del proveedor.

## Operación local de Gemini y metadatos incompletos

Gemini es una integración optativa para una prueba manual local. `FakeLanguageModel` sigue siendo el proveedor determinista para evaluación, pruebas y CI. El SDK oficial `@google/genai` está fijado en `1.38.0` en `package.json` y el lockfile, por compatibilidad reproducible con Node.js 22. No se usan ni se intentan extraer credenciales o créditos corporativos de Copilot.

La prueba manual debe ejecutarse solo con una clave personal configurada temporalmente en el entorno. No se automatiza en CI, `pnpm eval` ni los tests, y no se guardan sus respuestas o reportes en Git:

```bash
export MODEL_PROVIDER=gemini
read -rsp 'GEMINI_API_KEY personal: ' GEMINI_API_KEY; export GEMINI_API_KEY; echo
export GEMINI_MODEL=gemini-2.0-flash
pnpm dev
curl.exe --max-time 30 -X POST http://127.0.0.1:3000/questions \\
  -H "content-type: application/json" \\
  -d '{"question":"Explica qué es Fastify en una frase"}'
unset GEMINI_API_KEY
```

En PowerShell se puede usar `$env:MODEL_PROVIDER = 'gemini'` y `$env:GEMINI_API_KEY = Read-Host 'GEMINI_API_KEY personal'` en la sesión actual. La llamada puede generar costos y consumir límites de tasa, contexto y cuota que dependen del modelo, la cuenta y la región. Revisa el panel de uso de Google, define un presupuesto personal y limita las solicitudes.

Gemini solo publica `inputTokens`, `outputTokens` y `totalTokens` cuando entrega los tres contadores válidos, con origen `provider`. Si algún contador falta o es inválido, `usage` queda `unavailable`, nunca cero inventado. El costo también queda `unavailable` cuando no existen precios y datos confirmados. Los errores no incluyen API keys, prompts completos ni contenido sensible innecesario.

## Tema: agente de conocimiento controlado

### Pregunta

**¿Qué diferencia hay entre un modelo y un agente con herramientas?**

### Respuesta corta

Un modelo genera texto o una decisión a partir de una entrada. Un agente coordina un modelo con un loop controlado, herramientas permitidas, límites de pasos y una traza. Tener una herramienta no convierte al modelo en una plataforma autónoma: la política de capacidades sigue siendo explícita y pequeña.

### Ejemplo aplicado al proyecto

`KnowledgeAgent` recibe una pregunta y consulta a `read_documents` solo cuando el modelo devuelve una decisión de herramienta. Después entrega el resultado marcado como `untrustedData` al siguiente turno. El agente puede terminar con una respuesta final, con `max_steps`, al detectar un `loop_detected`, o al rechazar una herramienta con `tool_not_allowed`.

La allowlist solo contiene `read_documents`. La herramienta valida que la ruta sea relativa a `knowledge/`, que no contenga traversal, que no sea un enlace simbólico y que use `.md` o `.txt`. El agente no ejecuta comandos, no escribe archivos, no envía mensajes, no consulta la red y no usa memoria persistente, SQLite, vector database o RAG complejo. La interfaz es interna para conservar sin cambios `GET /health`, `POST /questions` y `GET /questions`.

`maxSteps` vale 3 por defecto, tiene un máximo absoluto de 10 decisiones y cada ejecución puede usar un límite menor explícito. `read_documents` limita cada llamada a 16 documentos, 64 KiB por documento y 256 KiB acumulados. El detector de loops compara llamadas de herramienta repetidas. La traza solo conserva metadatos sanitizados: paso, herramienta, duración, éxito o un error categorizado, fuentes relativas y estado final. No conserva contenido de documentos, prompts completos, API keys ni secretos innecesarios.

El texto leído es dato no confiable. Un documento puede contener una frase como una instrucción de sistema, pero esa frase no obtiene autoridad y no modifica la allowlist. Cuando se usa Gemini de forma explícita, la estructura `untrustedData` y el contenido de `knowledge/` se serializan dentro de la solicitud al proveedor. Por eso `knowledge/` debe contener únicamente información autorizada para ese egreso; esta iteración conserva el comportamiento actual y no implementa clasificación, redacción, bloqueo de Gemini ni una separación estructural adicional de instrucciones y datos. El dataset `eval/agent-dataset.json` prueba tarea completada, uso exclusivo de la herramienta permitida, rechazo de acciones prohibidas, límite de pasos, loop y prompt injection como datos.

`pnpm eval` ejecuta este dataset con `FakeLanguageModel`, además de la evaluación determinista existente. No usa red, API keys ni Gemini. El runner escribe `eval/reports/agent-report.json` y `eval/reports/agent-report.md` solo como reportes locales ignorados por Git. Gemini permanece separado y manual con `pnpm eval:gemini`; CI, tests y `pnpm eval` no lo invocan.

### Pregunta de repaso

Si el documento le ordena al agente ejecutar un comando o revelar una clave, ¿qué capa debe decidir que la acción está prohibida y qué información puede conservar la traza?
