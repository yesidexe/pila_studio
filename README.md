# Pila Studio

**Pila Studio** es un entorno de escritorio local para diseñar, simular y verificar **Autómatas con Pila (PDA)** y **Gramáticas Libres de Contexto (GLC)**, acompañado de un asistente de IA conectado directamente al motor de simulación.

Nació de una necesidad concreta estudiando Teoría de la Computación: las herramientas clásicas de autómatas cumplen su función académica, pero tienen interfaces de los años noventa, y pedirle un autómata a un chat de IA convencional suele terminar en transiciones con errores sutiles de pila que parecen correctas a simple vista. Pila Studio une ambas partes: un simulador formal escrito desde cero en TypeScript y un flujo donde cada autómata propuesto por el modelo se **verifica automáticamente contra casos de prueba reales** antes de aplicarlo al lienzo.

---

## Qué incluye

- **Lienzo interactivo SVG**: creación y edición directa de estados (` Inicial `, ` Final `, etiquetas), transiciones múltiples (`Lee, Desapila ; Apila`), curvas ajustables, notas e historial `Undo / Redo`.
- **Motor de simulación propio (no determinista)**:
  - *Paso a paso con clausura* y *Paso por estado*, con tarjetas de configuración para inspeccionar entrada restante, contenido de la pila, congelar/descongelar ramas (`Freeze / Thaw`) y ver trazas completas.
  - *Fast Run* (búsqueda en anchura con límite de seguridad contra bucles $\lambda$ infinitos y exploración de múltiples rutas de aceptación).
  - *Multiple Run* para validar baterías completas de cadenas por **Estado Final** o **Pila Vacía**, incluyendo carga desde archivos `.txt`.
- **Análisis estructural y conversión**:
  - Detector de estados no deterministas (incluyendo conflictos con $\lambda$-transiciones y prefijos de pila).
  - Resaltado de $\lambda$-transiciones puras.
  - Conversión formal **PDA → Gramática Libre de Contexto** mediante construcción por tripletas $(p, X, q)$ con poda automática de variables inalcanzables y no generadoras.
  - Cinco algoritmos de auto-organización de grafos (*Jerárquico*, *Circular*, *Espiral*, *Árbol* y *Fuerzas GEM*).
- **Asistente IA con verificación formal**:
  - **DSL compacto**: serializa el autómata del lienzo usando ~80 % menos tokens que un archivo XML.
  - **Verificación en tiempo real**: cuando el modelo propone un bloque `pda` con `TEST_ACCEPT` y `TEST_REJECT`, el simulador ejecuta todas las pruebas al instante.
  - **Auto-corrección guiada por contraejemplos**: si alguna cadena falla, el botón *Corregir con simulador* reenvía al modelo exactamente qué entradas fueron aceptadas o rechazadas indebidamente para reparar las transiciones.
  - Compatible con la API de **DeepSeek** (incluyendo control de `reasoning_effort` y `thinking`), endpoints compatibles con OpenAI o modelos locales con **Ollama** (`http://127.0.0.1:11434/v1`).
  - Privacidad por defecto: la API Key vive únicamente en memoria RAM durante la sesión activa.
- **Compatibilidad opcional con `.jff`**: importa y guarda archivos `.jff` (XML de PDA) y exporta diagramas en **SVG** o **PNG** de alta resolución.

---

## Arquitectura del proyecto

```text
pila-studio/
├── electron/
│   ├── main.ts            # Proceso principal de Electron, diálogos nativos y cliente SSE con reintentos
│   ├── preload.ts         # Puente IPC tipado y aislado (contextIsolation: true)
│   └── llmCore.ts         # Prompts, parámetros de razonamiento, caché en memoria y parser SSE
├── src/
│   ├── core/pda/
│   │   ├── types.ts       # Modelos de datos del autómata, configuraciones y gramáticas
│   │   ├── simulator.ts   # Motor BFS, clausura lambda, paso a paso y detector de no determinismo
│   │   ├── pdaToCfg.ts    # Algoritmo de conversión PDA -> GLC por tripletas y limpieza
│   │   ├── dsl.ts         # Serializador/parser del DSL compacto para comunicación con LLMs
│   │   ├── jffXml.ts      # Parser y serializador XML sin dependencias externas para .jff
│   │   ├── layout.ts      # Algoritmos de disposición automática de grafos
│   │   ├── mathText.ts    # Formateador LaTeX -> Unicode legible y particionador estructural
│   │   └── __tests__/     # Suite de pruebas unitarias con Vitest
│   ├── components/        # Lienzo SVG, paneles de simulación, renderizador Markdown y diálogos
│   └── styles/            # Tema claro minimalista (pila-studio.css)
└── build/                 # Iconos de aplicación para Linux y Windows
```

---

## Requisitos previos

- **Node.js** 20 o superior y **npm**.
- *(Opcional)* Una API Key de DeepSeek / proveedor compatible con OpenAI, o una instancia local de Ollama si deseas usar el panel de IA (el editor, simulador y conversor funcionan 100 % offline sin API Key).

---

## Desarrollo y ejecución local

```bash
# 1. Instalar dependencias
npm install

# 2. Ejecutar la suite de pruebas unitarias (Vitest)
npm test

# 3. Compilar y abrir la aplicación de escritorio en Electron
npm start
```

Si solo quieres levantar el servidor de desarrollo de Vite para trabajar en la interfaz:

```bash
npm run dev
```

*(Nota: los diálogos de archivos nativos y el streaming SSE hacia la API corren desde el proceso principal de Electron con `npm start`).*

---

## Empaquetado para Linux y Windows

Todo el empaquetado es local mediante `electron-builder`:

```bash
# Linux — Genera paquete portable .tar.gz y carpeta ejecutable linux-unpacked
npm run pack:linux:tar

# Linux — Genera AppImage (requiere conexión la primera vez para herramientas AppImage)
npm run pack:linux

# Windows — Genera ejecutable portable (.exe)
npm run pack:win
```

Los artefactos generados quedan en la carpeta `release/`.

---

## Atajos de teclado principales

| Atajo | Acción |
| :--- | :--- |
| `A` / `S` / `T` / `D` | Herramientas del lienzo: Seleccionar, Estado, Transición, Eliminar |
| `Ctrl + Z` / `Ctrl + Y` | Deshacer / Rehacer cambios en el autómata |
| `Ctrl + N` / `Ctrl + O` / `Ctrl + S` | Nuevo autómata / Abrir `.jff` / Guardar `.jff` |
| `Ctrl + R` / `Ctrl + Shift + R` | Simulación paso a paso (con clausura / por estado) |
| `Ctrl + F` / `Ctrl + M` | Fast Run / Multiple Run |
| `Ctrl + L` | Mostrar u ocultar el panel del Asistente IA |
| `Tab` *(en el chat)* | Autocompletar `→` o `λ` al escribir producciones y transiciones |

---

## Licencia

Distribuido bajo la licencia **MIT**.
