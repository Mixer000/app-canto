/**
 * Algoritmo WSOLA (Waveform Similarity Overlap-Add) para estirar o comprimir el tiempo
 * de una grabación de voz humana preservando su afinación exacta (0 semitonos de cambio).
 *
 * Esto permite reproducir la voz a 0.75x y 0.85x mediante un AudioBufferSourceNode / Tone.Player
 * en el mismo reloj de muestras (AudioContext) que el piano de Tone.js, logrando 0 ms de desfase.
 */
export function timeStretchMonoSamplesWSOLA(
  input: Float32Array,
  sampleRate: number,
  playbackSpeed: number,
): Float32Array {
  if (Math.abs(playbackSpeed - 1.0) < 1e-4 || input.length === 0) {
    return new Float32Array(input)
  }

  const stretchFactor = 1 / playbackSpeed // ej. speed 0.75x -> 1.3333x de longitud
  const outputLength = Math.max(1, Math.round(input.length * stretchFactor))
  const output = new Float32Array(outputLength)
  const normWeight = new Float32Array(outputLength)

  // Ventana de Hann de 36 ms con 50% de solapamiento (óptima para periodos glotales de voz humana)
  let winSize = Math.round(sampleRate * 0.036)
  if (winSize % 2 !== 0) winSize += 1
  const synthHop = winSize / 2
  const analysisHop = synthHop * playbackSpeed
  // Margen de búsqueda ±11 ms (cubre más de 1 periodo fundamental incluso en voces graves > 90 Hz)
  const seekRadius = Math.round(sampleRate * 0.011)

  const hann = new Float32Array(winSize)
  for (let i = 0; i < winSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / winSize))
  }

  let prevBestAnalysisStart = 0
  let synthPos = 0
  let frameIndex = 0

  while (synthPos + winSize <= outputLength) {
    const targetAnalysisPos = Math.round(frameIndex * analysisHop)
    let bestAnalysisPos = targetAnalysisPos

    if (frameIndex > 0) {
      // Continuación natural esperada desde el frame anterior para coherencia de fase perfecta
      const naturalContinuation = prevBestAnalysisStart + synthHop
      if (
        naturalContinuation >= 0 &&
        naturalContinuation + synthHop <= input.length
      ) {
        const minSearch = Math.max(0, targetAnalysisPos - seekRadius)
        const maxSearch = Math.min(
          input.length - winSize,
          targetAnalysisPos + seekRadius,
        )

        if (maxSearch >= minSearch) {
          let bestCorr = -Infinity
          // Paso de 2 muestras en correlación cruzada normalizada para máxima velocidad (< 20 ms total)
          for (let candidate = minSearch; candidate <= maxSearch; candidate += 2) {
            let dot = 0
            let energyCand = 1e-8
            for (let k = 0; k < synthHop; k += 2) {
              const refSample = input[naturalContinuation + k]
              const candSample = input[candidate + k]
              dot += refSample * candSample
              energyCand += candSample * candSample
            }
            const corr = dot / Math.sqrt(energyCand)
            if (corr > bestCorr) {
              bestCorr = corr
              bestAnalysisPos = candidate
            }
          }

          // Refinamiento fino ±1 muestra alrededor del mejor candidato
          for (
            let fine = Math.max(minSearch, bestAnalysisPos - 1);
            fine <= Math.min(maxSearch, bestAnalysisPos + 1);
            fine++
          ) {
            let dot = 0
            let energyCand = 1e-8
            for (let k = 0; k < synthHop; k += 2) {
              const refSample = input[naturalContinuation + k]
              const candSample = input[fine + k]
              dot += refSample * candSample
              energyCand += candSample * candSample
            }
            const corr = dot / Math.sqrt(energyCand)
            if (corr > bestCorr) {
              bestCorr = corr
              bestAnalysisPos = fine
            }
          }
        }
      }
    }

    bestAnalysisPos = Math.max(0, Math.min(input.length - winSize, bestAnalysisPos))
    prevBestAnalysisStart = bestAnalysisPos

    for (let i = 0; i < winSize; i++) {
      const w = hann[i]
      output[synthPos + i] += input[bestAnalysisPos + i] * w
      normWeight[synthPos + i] += w
    }

    synthPos += synthHop
    frameIndex++
  }

  // Normalizar bordes donde la suma de ventanas Hann no alcanza 1.0
  for (let i = 0; i < outputLength; i++) {
    if (normWeight[i] > 1e-4) {
      output[i] /= normWeight[i]
    }
  }

  return output
}

/**
 * Aplica WSOLA a un AudioBuffer completo devolviendo un nuevo AudioBuffer con afinación intacta.
 */
export function timeStretchAudioBuffer(
  sourceBuffer: AudioBuffer,
  audioContext: BaseAudioContext,
  playbackSpeed: number,
): AudioBuffer {
  if (Math.abs(playbackSpeed - 1.0) < 1e-4) {
    return sourceBuffer
  }

  const numChannels = sourceBuffer.numberOfChannels
  const sampleRate = sourceBuffer.sampleRate
  const stretchedChannels: Float32Array[] = []

  for (let ch = 0; ch < numChannels; ch++) {
    const inputData = sourceBuffer.getChannelData(ch)
    stretchedChannels.push(
      timeStretchMonoSamplesWSOLA(inputData, sampleRate, playbackSpeed),
    )
  }

  const outLength = stretchedChannels[0].length
  const outBuffer = audioContext.createBuffer(numChannels, outLength, sampleRate)
  for (let ch = 0; ch < numChannels; ch++) {
    outBuffer.copyToChannel(new Float32Array(stretchedChannels[ch]), ch)
  }
  return outBuffer
}
