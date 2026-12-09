// The guard every spec run loads (node --import, through NODE_OPTIONS, which every node child
// inherits): an outbound connection whose host is not this computer's own is refused before
// anything is sent. This computer's own is 127.0.0.0/8, ::1, localhost, or a Unix socket's path.
// It covers the global fetch, http's and https's request and get, net.Socket's connect (which
// net.connect, net.createConnection and tls.connect reach), dgram's send and connect, dns.lookup and
// dns.promises.lookup of a name that is not localhost, and the dns module's other questions, which
// go to a name server. Each throws, or rejects, with `no-network: <host> refused: spec runs stay on
// this computer`, and prints nothing of an address but its host. A program that is not node (curl,
// docker) is not covered: a case that could reach one runs in a namespace with no network. Nor are,
// within node, a worker thread (the guard is not loaded there), a connect given its own `lookup`
// (the guard reads the name, not the address that lookup gives), and `process.binding`'s sockets:
// no file of the tree uses any of them.
import dgram from 'node:dgram'
import dns from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import { syncBuiltinESMExports } from 'node:module'

export const refusal = host => `no-network: ${host} refused: spec runs stay on this computer`
class Refused extends Error {
  constructor(host) {
    super(refusal(host))
    this.name = 'NoNetwork'
    this.code = 'ERR_NO_NETWORK'
  }
}

// Whether a host is this computer's own: an IPv4 address in 127.0.0.0/8 (as itself or mapped into
// IPv6), ::1, or localhost. A host left out is node's default, localhost. Any other name is not,
// since asking for it would go to a name server: `localhost.` among them, which a resolver may
// send there.
export function isLoopback(host) {
  if (host === undefined || host === null || host === '') return true
  let h = String(host).trim().toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1)
  if (h === 'localhost') return true
  if (net.isIPv4(h)) return h.startsWith('127.')
  if (net.isIPv6(h)) {
    // the URL parser writes an IPv6 address in its shortest form
    let v6
    try { v6 = new URL(`http://[${h}]/`).hostname.slice(1, -1) } catch { return false }
    if (v6 === '::1') return true
    const mapped = /^::ffff:(?:(\d+\.\d+\.\d+\.\d+)|([0-9a-f]{1,4}):([0-9a-f]{1,4}))$/.exec(v6)
    if (!mapped) return false
    if (mapped[1]) return net.isIPv4(mapped[1]) && mapped[1].startsWith('127.')
    return (parseInt(mapped[2], 16) >> 8) === 127
  }
  return false
}
const guard = host => { if (!isLoopback(host)) throw new Refused(host) }

// --- fetch ---

const realFetch = globalThis.fetch
if (typeof realFetch === 'function') {
  globalThis.fetch = function fetch(input, init) {
    let url
    try {
      url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : typeof input?.url === 'string' ? input.url : String(input))
    } catch {
      // not an address fetch can take: its own refusal
      return realFetch.call(this, input, init)
    }
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !isLoopback(url.hostname)) return Promise.reject(new Refused(url.hostname))
    return realFetch.call(this, input, init)
  }
}

// --- http and https ---

// The host a request goes to: the URL's, then the options' hostname or host over it; none (a Unix
// socket) where the options name a socketPath.
function requestHost(args) {
  let host
  let i = 0
  if (typeof args[0] === 'string' || args[0] instanceof URL) {
    try { host = new URL(args[0]).hostname } catch { return undefined }
    i = 1
  }
  const o = args[i] && typeof args[i] === 'object' ? args[i] : undefined
  if (o?.socketPath) return null
  if (o?.hostname !== undefined && o.hostname !== null) host = o.hostname
  else if (o?.host !== undefined && o.host !== null) host = o.host
  return host
}
for (const mod of [http, https]) {
  for (const name of ['request', 'get']) {
    const real = mod[name]
    mod[name] = function (...args) {
      const host = requestHost(args)
      if (host !== null) guard(host)
      return real.apply(this, args)
    }
  }
}

// --- net and tls ---

// The host of a socket's connect: `(options)`, `(port, host)`, `(path)`, or node's own normalized
// `[options, callback]`; none where it is a Unix socket's path.
function socketHost(args) {
  let a = args
  if (Array.isArray(a[0])) a = a[0]
  if (a[0] && typeof a[0] === 'object') return a[0].path ? null : a[0].host
  if (typeof a[0] === 'string' && !/^\d+$/.test(a[0])) return null
  return typeof a[1] === 'string' ? a[1] : undefined
}
const realConnect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  const host = socketHost(args)
  if (host !== null) guard(host)
  return realConnect.apply(this, args)
}

// --- dgram ---

const realSend = dgram.Socket.prototype.send
dgram.Socket.prototype.send = function (...args) {
  let connected = false
  try { this.remoteAddress(); connected = true } catch {}
  if (!connected) {
    // (msg, offset, length, port, address) or (msg, port, address), as node reads them
    const address = args[4] || (args[3] && typeof args[3] !== 'function') ? args[4] : args[2]
    if (typeof address === 'string') guard(address)
  }
  return realSend.apply(this, args)
}
const realUdpConnect = dgram.Socket.prototype.connect
dgram.Socket.prototype.connect = function (...args) {
  if (typeof args[1] === 'string') guard(args[1])
  return realUdpConnect.apply(this, args)
}

// --- dns ---

// A lookup of an address is no question to a name server; of a name, only localhost is let through.
const lookupGuard = name => { if (typeof name === 'string' && !net.isIP(name)) guard(name) }
const realLookup = dns.lookup
dns.lookup = function (name, ...rest) { lookupGuard(name); return realLookup.call(this, name, ...rest) }
const realPromisesLookup = dns.promises.lookup
dns.promises.lookup = function (name, ...rest) {
  try { lookupGuard(name) } catch (err) { return Promise.reject(err) }
  return realPromisesLookup.call(this, name, ...rest)
}
// every other question goes to a name server, whatever it names: refused with the name or address
// it asks of (lookupService of this computer's own address is let through)
const ASKS = /^(?:resolve\w*|reverse|lookupService)$/
for (const [target, promised] of [[dns, false], [dns.Resolver.prototype, false], [dns.promises, true], [dns.promises.Resolver.prototype, true]]) {
  for (const name of Object.getOwnPropertyNames(target)) {
    if (!ASKS.test(name) || typeof target[name] !== 'function') continue
    const real = target[name]
    target[name] = function (...args) {
      if (name === 'lookupService' && net.isIP(String(args[0])) && isLoopback(args[0])) return real.apply(this, args)
      const err = new Refused(String(args[0]))
      if (promised) return Promise.reject(err)
      throw err
    }
  }
}

syncBuiltinESMExports()
