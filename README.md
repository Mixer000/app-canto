# Armonía Studio

Aplicación web (100% en el navegador, sin backend) para **detectar notas de una voz cantada a capella**, estimar su tonalidad y **calcular, visualizar y practicar segundas voces diatónicas** acompañadas por un piano de cola realista sincronizado al milisegundo.

## Características principales

- **Captura vocal directa o por archivo:**
  - Grabación desde el micrófono con osciloscopio de onda en tiempo real, medidor dB y temporizador (desactivando `autoGainControl` y `noiseSuppression` para preservar colas vocales limpias).
  - Carga Drag & Drop de archivos `WAV`, `MP3` y `M4A`.
  - Generador integrado de **voz de ejemplo con formantes reales** para probar todo el flujo DSP al instante sin micrófono.
- **Motor DSP Vocal (YIN + Segmentación Humana en Web Worker):**
  - Pre-acondicionamiento vocal pasa-banda Butterworth (`60 Hz – 1450 Hz`) y extracción de frecuencia fundamental `F0` mediante **YIN** con interpolación parabólica.
  - Limpieza inteligente para voz humana: puerta de ruido adaptativa, filtro de mediana anti-saltos, histéresis de vibrato, fusión de micro-silencios (`< 60 ms`), descarte de notas breves (`< 80 ms`) y salida estrictamente monofónica.
  - Panel colapsable de **Ajustes finos de detección** con recalibración instantánea en memoria sin volver a grabar.
- **Teoría Musical y Segunda Voz Diatónica:**
  - Estimación automática de tonalidad (**Mayor / Menor natural**) mediante correlación con los perfiles cognitivos de **Krumhansl-Schmuckler**.
  - Selectores manuales de Tónica (`Do..Si` o `C..B`), Modo (`Mayor / Menor`) e intervalos diatónicos (`3ra arriba`, `3ra abajo`, `5ta arriba`, `5ta abajo`, `Octava arriba`, `Octava abajo`).
  - **Cuantización inteligente a escala:** cualquier nota cantada fuera de la escala se ajusta automáticamente al grado diatónico más cercano antes de armonizar para evitar disonancias.
- **Piano Roll Canvas 60fps + Mezclador Multipista Tone.js:**
  - Visualización de voz principal (cian), curva continua de afinación `F0` y segunda voz (ámbar), con edición manual **±1 semitono** al hacer clic sobre cualquier nota de la segunda voz.
  - Reproducción multipista sample-accurate entre **Tu voz original**, **Piano — Segunda voz** y **Piano — Voz principal** (*Salamander Grand Piano* por CDN oficial de Tone.js con fallback automático a `Tone.PolySynth`).
  - Velocidades de práctica (`0.75x`, `0.85x`, `1.0x`) con **preservación de afinación WSOLA** sin desfase, **Loop A–B** y **exportación MIDI (`.mid`)**.

## Arquitectura del proyecto

```text
src/
├── audio/
│   ├── micRecorder.ts         # Captura de micrófono + telemetría RMS/dB/onda en vivo
│   └── studioEngine.ts        # Motor multipista Tone.js (Salamander Sampler + WSOLA Player)
├── components/
│   ├── HeaderBar.tsx          # Cabecera, estado del motor de piano y notación Latina/Americana
│   ├── AudioInputPanel.tsx    # Grabación, Drag & Drop de audio y progreso DSP
│   ├── HarmonyControls.tsx    # Tonalidad K-S, intervalos de 2da voz y ajustes finos DSP
│   ├── PianoRoll.tsx          # Visualizador Canvas 60fps, playhead, seek y edición ±1 st
│   └── MultitrackMixer.tsx    # Transporte, velocidad WSOLA, Loop A-B, consola M/S y MIDI
├── dsp/
│   ├── yinPitchDetector.ts    # Algoritmo YIN monofónico con filtro Butterworth vocal
│   ├── noteSegmenter.ts       # Limpieza vocal (vibrato, micro-silencios, duración mínima)
│   ├── pitchWorker.ts         # Web Worker para análisis DSP sin bloquear la interfaz
│   ├── pitchAnalyzerClient.ts # Cliente asíncrono del Worker con fallback automático
│   ├── wsolaTimeStretch.ts    # Estiramiento temporal WSOLA manteniendo afinación exacta
│   └── demoVocalGenerator.ts  # Síntesis vocal de formantes (/a/) para prueba inmediata
├── music/
│   ├── theory.ts              # Escalas diatónicas, cuantización y cálculo de 2da voz
│   ├── keyEstimator.ts        # Perfiles de Krumhansl-Schmuckler ponderados por duración
│   └── midiExport.ts          # Codificador binario Standard MIDI File (.mid)
└── types/
    └── studio.ts              # Tipado estricto TypeScript de todo el dominio
```

## Ejecución local

```bash
npm install
npm run dev
```

Para ejecutar las pruebas unitarias del motor DSP, teoría musical, WSOLA y exportación MIDI:

```bash
npm test
npm run build
```
