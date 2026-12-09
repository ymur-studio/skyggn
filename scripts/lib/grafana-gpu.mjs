// The graphics card's figures, the pure part: what nvidia-smi is asked, how its answer is read, and
// the OTLP body the poller (scripts/grafana-gpu.mjs) sends to the stack's own collector.
//
// For the whole card only: in WSL the card is shared with Windows, so a reading is every app on the
// machine together and cannot say which app. Nothing per process is asked, and never the card's
// serial number or UUID: only its index and its model name go on the figures.
//
// OpenTelemetry's hardware names (semantic conventions, hardware metrics): hw.gpu.utilization (a
// ratio, 0 to 1), hw.gpu.memory.usage and hw.gpu.memory.limit (bytes), hw.temperature (degrees
// Celsius) and hw.power (watts), each with hw.id (the card's index), hw.type (gpu) and hw.model
// (its model name). In Prometheus they read hw_gpu_utilization_ratio, hw_gpu_memory_usage_bytes,
// hw_gpu_memory_limit_bytes, hw_temperature_celsius and hw_power_watts.

// What is asked of nvidia-smi, in this order, and how.
export const GPU_FIELDS = ['index', 'name', 'utilization.gpu', 'memory.used', 'memory.total', 'temperature.gpu', 'power.draw']
export const GPU_ARGS = [`--query-gpu=${GPU_FIELDS.join(',')}`, '--format=csv,noheader,nounits']

// How often the poller reads the card, and how long one reading may take.
export const GPU_EVERY_MS = 30000
export const GPU_TIMEOUT_MS = 10000

// The service the machine's figures and the card's are sent under.
export const MACHINE_SERVICE = 'machine'

const MIB = 1048576

// A number nvidia-smi printed, or null for what it could not say ([N/A], [Not Supported], nothing).
const num = text => {
  const t = String(text ?? '').trim()
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null
}

// nvidia-smi's answer, one card a line: [{ index, model, utilization, memoryUsed, memoryTotal,
// temperature, power }], the figures in nvidia-smi's own units (%, MiB, °C, W), null where it could
// not say. A line that is not one card (a warning, a line too short) is left out. The model name may
// hold a comma: the index is the first field and the five figures the last.
export function parseGpus(text) {
  const out = []
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const parts = line.split(',')
    if (parts.length < GPU_FIELDS.length) continue
    const index = parts[0].trim()
    if (!/^\d+$/.test(index)) continue
    const figures = parts.slice(-5).map(num)
    const model = parts.slice(1, -5).join(',').trim()
    if (!model) continue
    const [utilization, memoryUsed, memoryTotal, temperature, power] = figures
    out.push({ index, model, utilization, memoryUsed, memoryTotal, temperature, power })
  }
  return out
}

// The OTLP/JSON body for these cards at `now` (ms): one gauge per figure, one point per card that
// said it. Null when no card said anything.
export function gpuBody(gpus, now = Date.now()) {
  const time = String(BigInt(Math.round(now)) * 1000000n)
  const metrics = [
    ['hw.gpu.utilization', '1', 'how busy the card is, all its apps together', g => (g.utilization === null ? null : g.utilization / 100)],
    ['hw.gpu.memory.usage', 'By', 'the card\'s memory in use, all its apps together', g => (g.memoryUsed === null ? null : g.memoryUsed * MIB)],
    ['hw.gpu.memory.limit', 'By', 'the card\'s memory in all', g => (g.memoryTotal === null ? null : g.memoryTotal * MIB)],
    ['hw.temperature', 'Cel', 'the card\'s temperature', g => g.temperature],
    ['hw.power', 'W', 'the card\'s power draw', g => g.power],
  ].map(([name, unit, description, value]) => {
    const dataPoints = gpus.filter(g => value(g) !== null).map(g => ({
      timeUnixNano: time,
      asDouble: value(g),
      attributes: [
        { key: 'hw.id', value: { stringValue: g.index } },
        { key: 'hw.type', value: { stringValue: 'gpu' } },
        { key: 'hw.model', value: { stringValue: g.model } },
      ],
    }))
    return dataPoints.length ? { name, unit, description, gauge: { dataPoints } } : null
  }).filter(Boolean)
  if (!metrics.length) return null
  return {
    resourceMetrics: [{
      resource: { attributes: [{ key: 'service.name', value: { stringValue: MACHINE_SERVICE } }] },
      scopeMetrics: [{ scope: { name: 'skyggn.gpu' }, metrics }],
    }],
  }
}

// One plain line for what went wrong with nvidia-smi, from what spawnSync or execFile gave: null when
// it answered.
export function gpuTrouble({ error, status, stderr } = {}) {
  if (error?.code === 'ENOENT') return 'no nvidia-smi here'
  if (error?.code === 'ETIMEDOUT' || error?.killed || error?.signal === 'SIGTERM') return `nvidia-smi did not answer within ${GPU_TIMEOUT_MS / 1000} s`
  if (error) return `nvidia-smi failed: ${error.code ?? error.message}`
  if (status !== 0 && status !== undefined && status !== null) {
    const last = String(stderr ?? '').trim().split('\n').filter(Boolean).pop()
    return `nvidia-smi failed (exit ${status}${last ? `: ${last.slice(0, 160)}` : ''})`
  }
  return null
}
