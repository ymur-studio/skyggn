// OTLP as it is sent over HTTP, read whole: protobuf or JSON bodies of logs, metrics and traces
// turned into one plain shape, and every attribute key in them listed by where it sits. No process
// or network in it, so a spec can test it directly. The field numbers are opentelemetry-proto's.
import { IDENTITY_KEYS } from './grafana.mjs'

// --- protobuf ---

function fields(buf) {
  const out = []
  let i = 0
  const varint = () => {
    let r = 0n
    let s = 0n
    for (;;) {
      if (i >= buf.length) throw new Error('protobuf: cut short')
      const b = buf[i++]
      r |= BigInt(b & 0x7f) << s
      if (!(b & 0x80)) return r
      s += 7n
    }
  }
  while (i < buf.length) {
    const key = Number(varint())
    const no = key >> 3
    const wt = key & 7
    if (wt === 0) out.push([no, varint()])
    else if (wt === 1) { out.push([no, buf.subarray(i, i + 8)]); i += 8 }
    else if (wt === 2) {
      const n = Number(varint())
      if (i + n > buf.length) throw new Error('protobuf: cut short')
      out.push([no, buf.subarray(i, i + n)])
      i += n
    } else if (wt === 5) { out.push([no, buf.subarray(i, i + 4)]); i += 4 }
    else throw new Error(`protobuf: wire type ${wt}`)
  }
  return out
}
const all = (buf, no) => fields(buf).filter(([n]) => n === no).map(([, v]) => v)
const one = (buf, no) => all(buf, no)[0]
const text = (buf, no) => one(buf, no)?.toString('utf8')
const hex = (buf, no) => (one(buf, no)?.length ? one(buf, no).toString('hex') : undefined)
const fixed64 = (buf, no) => (one(buf, no) ? one(buf, no).readBigUInt64LE(0).toString() : undefined)
// A number as its wire type holds it: a varint, or the 4 bytes of a fixed32 (a log's and a span's
// flags are fixed32 in opentelemetry-proto) or the 8 of a fixed64, little-endian.
const num = (buf, no) => {
  const v = one(buf, no)
  if (v === undefined) return undefined
  if (!Buffer.isBuffer(v)) return Number(v)
  return v.length === 4 ? v.readUInt32LE(0) : v.length === 8 ? Number(v.readBigUInt64LE(0)) : NaN
}

// AnyValue: 1 string, 2 bool, 3 int, 4 double, 5 array, 6 kvlist, 7 bytes
function anyValue(buf) {
  if (!buf) return null
  for (const [no, v] of fields(buf)) {
    if (no === 1) return v.toString('utf8')
    if (no === 2) return v !== 0n
    if (no === 3) return Number(BigInt.asIntN(64, v))
    if (no === 4) return v.readDoubleLE(0)
    if (no === 5) return all(v, 1).map(anyValue)
    if (no === 6) return keyValues(all(v, 1))
    if (no === 7) return { bytes: v.toString('hex') }
  }
  return null
}
// KeyValue: 1 key, 2 value
const keyValues = list => Object.fromEntries(list.map(kv => [text(kv, 1) ?? '', anyValue(one(kv, 2))]))
// EntityRef: 1 schema_url, 2 type, 3 id_keys, 4 description_keys
const entityRefOf = buf => ({ schemaUrl: text(buf, 1) ?? '', type: text(buf, 2) ?? '', idKeys: all(buf, 3).map(b => b.toString('utf8')), descriptionKeys: all(buf, 4).map(b => b.toString('utf8')) })
// Resource: 1 attributes, 2 dropped_attributes_count, 3 entity_refs
const resourceOf = buf => ({ attributes: buf ? keyValues(all(buf, 1)) : {}, droppedAttributesCount: buf ? num(buf, 2) ?? 0 : 0, entityRefs: buf ? all(buf, 3).map(entityRefOf) : [] })
// InstrumentationScope: 1 name, 2 version, 3 attributes (4, its dropped count, is on the scope's entry)
const scopeOf = buf => (buf ? { name: text(buf, 1) ?? '', version: text(buf, 2) ?? '', attributes: keyValues(all(buf, 3)) } : { name: '', version: '', attributes: {} })
// What a resource's and a scope's entries hold beside them: 3 schema_url (and a scope's dropped count)
const scopeEntry = s => ({ scope: scopeOf(one(s, 1)), schemaUrl: text(s, 3) ?? '', scopeDropped: one(s, 1) ? num(one(s, 1), 4) ?? 0 : 0 })
// Exemplar: 7 filtered_attributes, 2 time, 3 as_double, 6 as_int, 4 span_id, 5 trace_id
const exemplarOf = buf => ({ attributes: keyValues(all(buf, 7)), time: fixed64(buf, 2), spanId: hex(buf, 4), traceId: hex(buf, 5) })

// a number point's value: 4 as_double, 6 as_int (sfixed64); a histogram's or a summary's, its sum (5)
function valueOf(kind, p) {
  if (kind === 'gauge' || kind === 'sum') {
    const d = one(p, 4)
    if (d) return d.readDoubleLE(0)
    const i = one(p, 6)
    return i ? Number(i.readBigInt64LE(0)) : 0
  }
  const s = one(p, 5)
  return s ? s.readDoubleLE(0) : 0
}
function pointsOf(kind, buf) {
  // the attributes, exemplars and flags of each kind of data point; every kind has 2 start and 3 time
  const where = { gauge: [7, 5, 8], sum: [7, 5, 8], histogram: [9, 8, 10], exponentialHistogram: [1, 11, 10], summary: [7, null, 8] }[kind]
  return all(buf, 1).map(p => ({
    attributes: keyValues(all(p, where[0])), exemplars: where[1] ? all(p, where[1]).map(exemplarOf) : [],
    value: valueOf(kind, p), start: fixed64(p, 2), time: fixed64(p, 3), flags: num(p, where[2]) ?? 0,
  }))
}

const fromProtobuf = {
  // ExportLogsServiceRequest 1 ResourceLogs {1 resource, 2 ScopeLogs {1 scope, 2 LogRecord}}
  // a resource's and a scope's schema_url are 3 of their entries
  logs: buf => all(buf, 1).map(r => ({
    resource: resourceOf(one(r, 1)), schemaUrl: text(r, 3) ?? '',
    scopes: all(r, 2).map(s => ({
      ...scopeEntry(s),
      records: all(s, 2).map(l => ({
        time: fixed64(l, 1), severityNumber: num(l, 2), severityText: text(l, 3), body: anyValue(one(l, 5)),
        attributes: keyValues(all(l, 6)), traceId: hex(l, 9), spanId: hex(l, 10), eventName: text(l, 12),
        observedTime: fixed64(l, 11), flags: num(l, 8) ?? 0, droppedAttributesCount: num(l, 7) ?? 0,
      })),
    })),
  })),
  // ExportMetricsServiceRequest 1 ResourceMetrics {1 resource, 2 ScopeMetrics {1 scope, 2 Metric}}
  metrics: buf => all(buf, 1).map(r => ({
    resource: resourceOf(one(r, 1)), schemaUrl: text(r, 3) ?? '',
    scopes: all(r, 2).map(s => ({
      ...scopeEntry(s),
      // Metric: 1 name, 2 description, 3 unit, 12 metadata; a sum's 3 is_monotonic
      metrics: all(s, 2).map(m => {
        const kinds = [['gauge', 5], ['sum', 7], ['histogram', 9], ['exponentialHistogram', 10], ['summary', 11]]
        const [kind, no] = kinds.find(([, n]) => one(m, n)) ?? ['none', 0]
        return { name: text(m, 1) ?? '', kind, points: no ? pointsOf(kind, one(m, no)) : [], metadata: keyValues(all(m, 12)), description: text(m, 2) ?? '', unit: text(m, 3) ?? '',
          monotonic: kind === 'sum' ? num(one(m, no), 3) === 1 : false }
      }),
    })),
  })),
  // ExportTraceServiceRequest 1 ResourceSpans {1 resource, 2 ScopeSpans {1 scope, 2 Span}}
  traces: buf => all(buf, 1).map(r => ({
    resource: resourceOf(one(r, 1)), schemaUrl: text(r, 3) ?? '',
    scopes: all(r, 2).map(s => ({
      ...scopeEntry(s),
      spans: all(s, 2).map(sp => {
        const status = one(sp, 15)
        return {
          traceId: hex(sp, 1), spanId: hex(sp, 2), parentSpanId: hex(sp, 4), name: text(sp, 5) ?? '', kind: num(sp, 6),
          start: fixed64(sp, 7), end: fixed64(sp, 8), attributes: keyValues(all(sp, 9)), traceState: text(sp, 3) ?? '',
          // Event: 1 time, 2 name, 3 attributes; Link: 1 trace, 2 span, 3 state, 4 attributes
          events: all(sp, 11).map(e => ({ time: fixed64(e, 1), name: text(e, 2) ?? '', attributes: keyValues(all(e, 3)) })),
          links: all(sp, 13).map(l => ({ traceId: hex(l, 1), spanId: hex(l, 2), traceState: text(l, 3) ?? '', attributes: keyValues(all(l, 4)) })),
          // Status: 2 message, 3 code
          status: status ? { message: text(status, 2) ?? '', code: num(status, 3) ?? 0 } : { message: '', code: 0 },
          flags: num(sp, 16) ?? 0, droppedAttributesCount: num(sp, 10) ?? 0, droppedEventsCount: num(sp, 12) ?? 0, droppedLinksCount: num(sp, 14) ?? 0,
        }
      }),
    })),
  })),
}

// --- JSON ---

function jsonValue(v) {
  if (!v || typeof v !== 'object') return null
  if ('stringValue' in v) return v.stringValue
  if ('boolValue' in v) return v.boolValue
  if ('intValue' in v) return Number(v.intValue)
  if ('doubleValue' in v) return Number(v.doubleValue)
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(jsonValue)
  if ('kvlistValue' in v) return jsonAttrs(v.kvlistValue.values)
  if ('bytesValue' in v) return { bytes: v.bytesValue }
  return null
}
const jsonAttrs = list => Object.fromEntries((list ?? []).map(a => [a.key, jsonValue(a.value)]))
const jsonScope = s => ({ name: s?.name ?? '', version: s?.version ?? '', attributes: jsonAttrs(s?.attributes) })
const jsonResource = r => ({ attributes: jsonAttrs(r?.attributes), droppedAttributesCount: Number(r?.droppedAttributesCount ?? 0),
  entityRefs: (r?.entityRefs ?? []).map(e => ({ schemaUrl: e.schemaUrl ?? '', type: e.type ?? '', idKeys: e.idKeys ?? [], descriptionKeys: e.descriptionKeys ?? [] })) })
const jsonEntry = s => ({ scope: jsonScope(s.scope), schemaUrl: s.schemaUrl ?? '', scopeDropped: Number(s.scope?.droppedAttributesCount ?? 0) })

const fromJson = {
  logs: doc => (doc.resourceLogs ?? []).map(r => ({
    resource: jsonResource(r.resource), schemaUrl: r.schemaUrl ?? '',
    scopes: (r.scopeLogs ?? []).map(s => ({
      ...jsonEntry(s),
      records: (s.logRecords ?? []).map(l => ({
        time: l.timeUnixNano, severityNumber: l.severityNumber, severityText: l.severityText, body: jsonValue(l.body),
        attributes: jsonAttrs(l.attributes), traceId: l.traceId || undefined, spanId: l.spanId || undefined, eventName: l.eventName,
        observedTime: l.observedTimeUnixNano, flags: Number(l.flags ?? 0), droppedAttributesCount: Number(l.droppedAttributesCount ?? 0),
      })),
    })),
  })),
  metrics: doc => (doc.resourceMetrics ?? []).map(r => ({
    resource: jsonResource(r.resource), schemaUrl: r.schemaUrl ?? '',
    scopes: (r.scopeMetrics ?? []).map(s => ({
      ...jsonEntry(s),
      metrics: (s.metrics ?? []).map(m => {
        const kind = ['gauge', 'sum', 'histogram', 'exponentialHistogram', 'summary'].find(k => m[k]) ?? 'none'
        const points = (m[kind]?.dataPoints ?? []).map(p => ({
          attributes: jsonAttrs(p.attributes),
          exemplars: (p.exemplars ?? []).map(e => ({ attributes: jsonAttrs(e.filteredAttributes), time: e.timeUnixNano, spanId: e.spanId, traceId: e.traceId })),
          value: Number(p.asDouble ?? p.asInt ?? p.sum ?? 0), start: p.startTimeUnixNano, time: p.timeUnixNano, flags: Number(p.flags ?? 0),
        }))
        return { name: m.name ?? '', kind, points, metadata: jsonAttrs(m.metadata), description: m.description ?? '', unit: m.unit ?? '', monotonic: kind === 'sum' && m.sum.isMonotonic === true }
      }),
    })),
  })),
  traces: doc => (doc.resourceSpans ?? []).map(r => ({
    resource: jsonResource(r.resource), schemaUrl: r.schemaUrl ?? '',
    scopes: (r.scopeSpans ?? []).map(s => ({
      ...jsonEntry(s),
      spans: (s.spans ?? []).map(sp => ({
        traceId: sp.traceId, spanId: sp.spanId, parentSpanId: sp.parentSpanId || undefined, name: sp.name ?? '', kind: sp.kind,
        start: sp.startTimeUnixNano, end: sp.endTimeUnixNano, attributes: jsonAttrs(sp.attributes), traceState: sp.traceState ?? '',
        events: (sp.events ?? []).map(e => ({ time: e.timeUnixNano, name: e.name ?? '', attributes: jsonAttrs(e.attributes) })),
        links: (sp.links ?? []).map(l => ({ traceId: l.traceId, spanId: l.spanId, traceState: l.traceState ?? '', attributes: jsonAttrs(l.attributes) })),
        status: { message: sp.status?.message ?? '', code: sp.status?.code ?? 0 },
        flags: Number(sp.flags ?? 0), droppedAttributesCount: Number(sp.droppedAttributesCount ?? 0), droppedEventsCount: Number(sp.droppedEventsCount ?? 0), droppedLinksCount: Number(sp.droppedLinksCount ?? 0),
      })),
    })),
  })),
}

// One export request read into [{ resource, schemaUrl, scopes: [{ scope, schemaUrl, scopeDropped,
// records | metrics | spans }] }]: a resource with its dropped count and entity refs, a log with its
// flags, observed time and dropped count, a metric with its description, unit and points' flags, a
// span with its flags and dropped counts, beside what each held before.
// `signal` is logs, metrics or traces; `body` the bytes as received, gzip already undone.
export function decode(signal, body, json = false) {
  if (!fromProtobuf[signal]) throw new Error(`no such signal: ${signal}`)
  if (json) return fromJson[signal](JSON.parse(Buffer.isBuffer(body) ? body.toString('utf8') : body))
  return fromProtobuf[signal](Buffer.isBuffer(body) ? body : Buffer.from(body))
}

// The signal a request's path is for: /v1/logs, /v1/metrics, /v1/traces, under any prefix.
export const signalOf = path => /\/v1\/(logs|metrics|traces)\/?$/.exec(String(path).split('?')[0])?.[1] ?? null

// Every attribute in a decoded request, one row each: { signal, service, record, where, key, value }.
// `record` names what it sits on (a log's event name, a metric's or a span's name), `where` the
// place in OTLP: resource, scope, log, datapoint, exemplar, span, event, link. Span status messages
// and log bodies come as the keys `status.message` (where `status`) and `body` (where `body`).
export function attributeRows(signal, decoded) {
  const rows = []
  for (const r of decoded) {
    const service = String(r.resource.attributes['service.name'] ?? '')
    const put = (record, where, attributes) => {
      for (const [key, value] of Object.entries(attributes)) rows.push({ signal, service, record, where, key, value })
    }
    put('', 'resource', r.resource.attributes)
    for (const s of r.scopes) {
      put('', 'scope', s.scope.attributes)
      for (const l of s.records ?? []) {
        const record = String(l.attributes['event.name'] ?? l.eventName ?? '')
        put(record, 'log', l.attributes)
        if (l.body !== null && l.body !== undefined) rows.push({ signal, service, record, where: 'body', key: 'body', value: l.body })
      }
      for (const m of s.metrics ?? []) {
        for (const p of m.points) {
          put(m.name, 'datapoint', p.attributes)
          for (const e of p.exemplars) {
            put(m.name, 'exemplar', e.attributes)
            rows.push({ signal, service, record: m.name, where: 'exemplar', key: '(exemplar)', value: `${e.traceId ? 'trace ' : ''}${e.spanId ? 'span' : ''}`.trim() })
          }
        }
      }
      for (const sp of s.spans ?? []) {
        put(sp.name, 'span', sp.attributes)
        for (const e of sp.events) {
          put(sp.name, 'event', e.attributes)
          rows.push({ signal, service, record: sp.name, where: 'event', key: '(event name)', value: e.name })
        }
        for (const l of sp.links) {
          put(sp.name, 'link', l.attributes)
          if (l.traceState) rows.push({ signal, service, record: sp.name, where: 'link', key: '(trace state)', value: l.traceState })
        }
        if (sp.traceState) rows.push({ signal, service, record: sp.name, where: 'span', key: '(trace state)', value: sp.traceState })
        if (sp.status.message) rows.push({ signal, service, record: sp.name, where: 'status', key: 'status.message', value: sp.status.message })
      }
    }
  }
  return rows
}

// Whether a key as sent is identity, as the collector holds it back (IDENTITY_KEYS).
export const isIdentity = key => IDENTITY_KEYS.test(key)
