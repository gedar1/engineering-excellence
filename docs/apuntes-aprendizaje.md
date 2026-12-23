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

En este proyecto, `eval/dataset.json` contiene los casos, `src/evaluation/` contiene la lógica de evaluación y `pnpm eval` inicia el proceso. Los reportes locales se generan en `eval/reports/`. Esos reportes describen una ejecución concreta y no deben confundirse con la definición del harness ni presentarse como resultados oficiales del assessment.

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

## Temas pendientes por estudiar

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
