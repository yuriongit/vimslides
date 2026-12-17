import { connect as netConnect } from "node:net"
import { connect as tlsConnect } from "node:tls"
import {
  isSafeSvg,
  RASTER_MAX_BYTES,
  SNIFF_WINDOW_BYTES,
  type SniffedImage,
  SVG_MAX_BYTES,
  sniffImage,
} from "./sniff"
import {
  InvalidUrlError,
  resolveValidatedTarget,
  validateUrlForFetch,
} from "./ssrf"

/**
 * SSRF-hardened external image fetch. Bytes are streamed to a cap and
 * stored verbatim; nothing is decoded, resized, or parsed beyond magic
 * bytes. Connections are pinned to a validated IP (Host/SNI keep the
 * original hostname), redirects are re-validated at every hop, no cookies
 * or auth are ever forwarded, and everything runs against hard timeouts.
 */

export const CONNECT_TIMEOUT_MS = 5_000
export const TOTAL_TIMEOUT_MS = 15_000
export const MAX_REDIRECTS = 3
const MAX_HEADER_BYTES = 64 * 1024

export class PermanentFetchError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = "PermanentFetchError"
  }
}

export class TransientFetchError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = "TransientFetchError"
  }
}

export function allowPrivateHosts(): boolean {
  return (
    process.env.MIRROR_ALLOW_PRIVATE_HOSTS === "1"
    || process.env.MIRROR_ALLOW_PRIVATE_HOSTS === "true"
  )
}

export interface MirroredImage {
  mime: SniffedImage["mime"]
  ext: SniffedImage["ext"]
  bytes: Uint8Array
}

interface HopOutcome {
  status: number
  location?: string
  sniffed: SniffedImage | null
  body: Uint8Array
}

function requestBytes(url: URL): Buffer {
  const target = `${url.pathname}${url.search}`
  // Host keeps the original hostname (and non-default port); the
  // connection itself goes to the validated IP.
  return Buffer.from(
    `GET ${target} HTTP/1.1\r\n`
      + `Host: ${url.host}\r\n`
      + `Accept: */*\r\n`
      + `User-Agent: VimSlides-Mirror/1\r\n`
      + `Connection: close\r\n`
      + `\r\n`,
    "latin1",
  )
}

function readHop(
  url: URL,
  address: string,
  totalRemaining: number,
): Promise<HopOutcome> {
  return new Promise<HopOutcome>((resolve, reject) => {
    const isTls = url.protocol === "https:"
    const port =
      url.port === "" ? (isTls ? 443 : 80) : Number.parseInt(url.port, 10)
    const socket = isTls
      ? tlsConnect({
          host: address,
          port,
          // SNI + certificate identity stay on the original hostname; only
          // the TCP destination is pinned to the validated IP. IPv6
          // literals lose their brackets here (node wants the bare form,
          // and IP literals never carry SNI anyway).
          servername: url.hostname.startsWith("[")
            ? url.hostname.slice(1, -1)
            : url.hostname,
        })
      : netConnect({ host: address, port })

    let settled = false
    const finish = (err: unknown, outcome?: HopOutcome) => {
      if (settled) return
      settled = true
      clearTimeout(totalTimer)
      socket.setTimeout(0)
      socket.destroy()
      if (err) reject(err)
      else if (outcome) resolve(outcome)
    }
    const failTransient = (reason: string) =>
      finish(new TransientFetchError(reason))
    const failPermanent = (reason: string) =>
      finish(new PermanentFetchError(reason))

    // ~5s of silence before the first byte kills the connect phase; the
    // ~15s total deadline bounds everything, including a slow-loris body.
    const totalTimer = setTimeout(
      () => failTransient("total timeout"),
      Math.max(totalRemaining, 1),
    )
    socket.setTimeout(CONNECT_TIMEOUT_MS, () => {
      if (!headerDone) failTransient("connect/idle timeout")
    })

    socket.on("error", (err) => {
      if (!settled) failTransient(`socket: ${err.message}`)
    })

    let headerDone = false
    let raw = Buffer.alloc(0)
    let pending = Buffer.alloc(0)
    const bodyParts: Buffer[] = []
    let decoded = 0
    let sniffed: SniffedImage | null = null
    let svgMode = false
    let mode: "length" | "chunked" | "close" = "close"
    let lengthDeclared: number | null = null
    let parsedStatus = 0

    const cap = () => (svgMode ? SVG_MAX_BYTES : RASTER_MAX_BYTES)

    const sniffNow = (final: boolean) => {
      if (sniffed || settled) return
      const window = Buffer.concat(bodyParts, decoded).subarray(
        0,
        SNIFF_WINDOW_BYTES,
      )
      if (window.length >= SNIFF_WINDOW_BYTES || (final && window.length > 0)) {
        sniffed = sniffImage(window)
        if (!sniffed) {
          failPermanent("unsupported content type")
          return
        }
        if (!sniffed.raster) svgMode = true
      }
    }

    const checkCap = () => {
      if (decoded > cap()) {
        failPermanent(`body exceeds ${cap()} bytes`)
      }
    }

    const finishWithBody = () => {
      sniffNow(false)
      if (settled) return
      finish(null, {
        status: parsedStatus,
        sniffed,
        body: Buffer.concat(bodyParts, decoded),
      })
    }

    const takeChunkedFrame = (): "need" | "done" | "took" => {
      const lineEnd = pending.indexOf("\r\n")
      if (lineEnd === -1) return "need"
      const sizeText = pending.subarray(0, lineEnd).toString("latin1").trim()
      if (!/^[0-9a-fA-F]+$/.test(sizeText)) {
        failPermanent("malformed chunked response")
        return "done"
      }
      const size = Number.parseInt(sizeText, 16)
      const start = lineEnd + 2
      if (pending.length < start + size + 2) return "need"
      if (size === 0) {
        mode = "close" // trailers are ignored
        return "done"
      }
      bodyParts.push(pending.subarray(start, start + size))
      decoded += size
      pending = pending.subarray(start + size + 2)
      if (decoded > cap()) {
        failPermanent(`body exceeds ${cap()} bytes`)
        return "done"
      }
      return "took"
    }

    const consumeBody = () => {
      if (mode === "length") {
        // The declared length is a hint, never a terminator: reading past
        // it is a lie (reject immediately), stopping short of it is
        // truncation (checked at end).
        if (pending.length > 0) {
          bodyParts.push(pending)
          decoded += pending.length
          pending = Buffer.alloc(0)
          if (lengthDeclared !== null && decoded > lengthDeclared) {
            failPermanent("body exceeds declared content-length")
            return
          }
          checkCap()
          if (settled) return
          sniffNow(false)
        }
        return
      }
      if (mode === "chunked") {
        for (;;) {
          const state = takeChunkedFrame()
          if (state === "need") return
          if (state === "done") {
            finishWithBody()
            return
          }
          sniffNow(false)
          if (settled) return
        }
      }
      // until-close
      if (pending.length > 0) {
        bodyParts.push(pending)
        decoded += pending.length
        pending = Buffer.alloc(0)
        checkCap()
        if (settled) return
        sniffNow(false)
      }
    }

    const onRaw = (chunk: Buffer) => {
      if (settled) return
      if (!headerDone) {
        raw = Buffer.concat([raw, chunk])
        const headerEnd = raw.indexOf("\r\n\r\n")
        if (headerEnd === -1) {
          if (raw.length > MAX_HEADER_BYTES) {
            failPermanent("response headers too large")
          }
          return
        }
        const headerBlock = raw.subarray(0, headerEnd).toString("latin1")
        const statusLine = headerBlock.split("\r\n")[0] ?? ""
        const status = Number.parseInt(statusLine.split(" ")[1] ?? "", 10)
        if (!Number.isFinite(status) || status < 100) {
          failPermanent("malformed status line")
          return
        }
        const headers = new Map<string, string>()
        for (const line of headerBlock.split("\r\n").slice(1)) {
          const colon = line.indexOf(":")
          if (colon === -1) continue
          headers.set(
            line.slice(0, colon).trim().toLowerCase(),
            line.slice(colon + 1).trim(),
          )
        }
        headerDone = true
        parsedStatus = status
        socket.setTimeout(0)

        if (status >= 300 && status < 400) {
          const location = headers.get("location")
          if (location !== undefined) {
            finish(null, {
              status,
              location,
              sniffed: null,
              body: Buffer.alloc(0),
            })
          } else {
            failPermanent(`redirect without location (http ${status})`)
          }
          return
        }
        if (status < 200 || status >= 300) {
          // 4xx/5xx need no body; the caller classifies the status.
          finish(null, { status, sniffed: null, body: Buffer.alloc(0) })
          return
        }

        const transfer = headers.get("transfer-encoding")
        const contentLength = headers.get("content-length")
        if (transfer?.toLowerCase().includes("chunked")) {
          mode = "chunked"
        } else if (contentLength !== undefined && /^\d+$/.test(contentLength)) {
          const declared = Number.parseInt(contentLength, 10)
          if (declared > cap()) {
            // An honest, oversized declaration — no need to stream it.
            failPermanent(`content-length ${declared} exceeds cap`)
            return
          }
          mode = "length"
          lengthDeclared = declared
        } else {
          mode = "close"
        }
        pending = raw.subarray(headerEnd + 4)
        raw = Buffer.alloc(0)
        consumeBody()
        return
      }
      pending = Buffer.concat([pending, chunk])
      consumeBody()
    }

    socket.on("data", onRaw)
    socket.on("end", () => {
      if (settled) return
      if (!headerDone) {
        failTransient("connection closed before headers")
        return
      }
      if (
        mode === "length"
        && lengthDeclared !== null
        && decoded < lengthDeclared
      ) {
        // The server declared more than it sent: truncated payload.
        failTransient("truncated body")
        return
      }
      sniffNow(true)
      if (settled) return
      finish(null, {
        status: parsedStatus,
        sniffed,
        body: Buffer.concat(bodyParts, decoded),
      })
    })

    const sendRequest = () => {
      socket.write(requestBytes(url))
    }
    if (isTls) {
      socket.on("secureConnect", sendRequest)
    } else {
      socket.on("connect", sendRequest)
    }
  })
}

/**
 * Fetch an external image end to end: validated hops (max 3 redirects,
 * each re-validated), pinned addresses, magic-byte allowlist, streaming
 * caps, and the SVG safety checks. Throws PermanentFetchError for
 * conditions that cannot succeed on retry and TransientFetchError for
 * those that might.
 */
export async function fetchExternalImage(
  rawUrl: string,
): Promise<MirroredImage> {
  const deadlineAt = Date.now() + TOTAL_TIMEOUT_MS
  let current = new URL(rawUrl)
  for (let hop = 0; ; hop++) {
    try {
      validateUrlForFetch(current, allowPrivateHosts())
    } catch (err) {
      if (err instanceof InvalidUrlError) {
        throw new PermanentFetchError(err.message)
      }
      throw err
    }
    const { address } = await resolveValidatedTarget(
      current.hostname,
      allowPrivateHosts(),
    )
    const outcome = await readHop(current, address, deadlineAt - Date.now())

    if (outcome.location !== undefined) {
      if (hop >= MAX_REDIRECTS) {
        throw new PermanentFetchError("too many redirects")
      }
      let next: URL
      try {
        next = new URL(outcome.location, current)
      } catch {
        throw new PermanentFetchError("invalid redirect location")
      }
      current = next
      continue
    }

    if (outcome.status >= 400 && outcome.status < 500) {
      throw new PermanentFetchError(`http ${outcome.status}`)
    }
    if (outcome.status < 200 || outcome.status >= 300) {
      throw new TransientFetchError(`http ${outcome.status}`)
    }

    const sniffed = outcome.sniffed ?? sniffImage(outcome.body)
    if (!sniffed) {
      throw new PermanentFetchError("unsupported content type")
    }
    if (!sniffed.raster) {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(
        outcome.body.subarray(0, SVG_MAX_BYTES + 1),
      )
      if (!isSafeSvg(text)) {
        throw new PermanentFetchError("svg rejected (root/doctype/entity)")
      }
    }
    return { mime: sniffed.mime, ext: sniffed.ext, bytes: outcome.body }
  }
}
