import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

/**
 * SSRF guard for the mirror fetcher. Every hostname is resolved in-process
 * and every resolved address is validated against the blocklist; the
 * connection is then pinned to a validated IP (see fetcher.ts), so a
 * rebinding DNS answer can never swap the target mid-flight.
 */

export class BlockedAddressError extends Error {
  constructor(address: string) {
    super(`blocked address: ${address}`)
    this.name = "BlockedAddressError"
  }
}

export class DnsNotFoundError extends Error {
  constructor(hostname: string) {
    super(`host not found: ${hostname}`)
    this.name = "DnsNotFoundError"
  }
}

function parseIpv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".")
  if (parts.length !== 4) return null
  const octets: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const value = Number.parseInt(part, 10)
    if (value > 255) return null
    octets.push(value)
  }
  return [octets[0] ?? 0, octets[1] ?? 0, octets[2] ?? 0, octets[3] ?? 0]
}

function isBlockedIpv4(a: number, b: number, _c: number): boolean {
  return (
    a === 0 // "this network" / unspecified
    || a === 10 // private
    || (a === 100 && b >= 64 && b <= 127) // CGNAT shared space
    || a === 127 // loopback
    || (a === 169 && b === 254) // link-local, incl. 169.254.169.254
    || (a === 172 && b >= 16 && b <= 31) // private
    || (a === 192 && b === 168) // private
    || (a >= 224 && a <= 239) // multicast
    || a >= 240 // reserved, incl. broadcast
  )
}

/** Expand an IPv6 literal into its 8 groups; null when malformed. */
function parseIpv6(ip: string): number[] | null {
  // An embedded IPv4 tail becomes its two hex groups up front, so the rest
  // parses as a plain hex address.
  let text = ip
  const lastColon = ip.lastIndexOf(":")
  if (ip.includes(".")) {
    const quad = parseIpv4(ip.slice(lastColon + 1))
    if (!quad) return null
    const hi = ((quad[0] << 8) | quad[1]).toString(16)
    const lo = ((quad[2] << 8) | quad[3]).toString(16)
    text = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`
  }

  const halves = text.split("::")
  if (halves.length > 2) return null
  const parsePart = (part: string) =>
    part === ""
      ? []
      : part.split(":").map((group) => {
          if (!/^[0-9a-fA-F]{1,4}$/.test(group)) throw new Error("bad group")
          return Number.parseInt(group, 16)
        })
  let left: number[] = []
  let right: number[] = []
  try {
    left = parsePart(halves[0] ?? "")
    if (halves.length === 2) right = parsePart(halves[1] ?? "")
  } catch {
    return null
  }
  if (halves.length === 2) {
    if (left.length + right.length > 8) return null
    const fill = 8 - left.length - right.length
    return [...left, ...new Array<number>(fill).fill(0), ...right]
  }
  return left.length === 8 ? [...left] : null
}

function isBlockedIpv6(groups: number[]): boolean {
  const first = groups[0] ?? 0
  const allZero = groups.every((group) => group === 0)
  if (allZero) return true // ::
  const loopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1 // ::1
  if (loopback) return true
  // IPv4-mapped ::ffff:0:0/96 — validate the embedded address.
  if (groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff) {
    return true // any mapped address: the embedded v4 is reachable as v4
  }
  // NAT64 64:ff9b::/96 — same idea, embeds a public v4.
  if (
    first === 0x64
    && groups[1] === 0xff9b
    && groups.slice(2, 6).every((g) => g === 0)
  ) {
    return true
  }
  // Unique local fc00::/7, link-local fe80::/10, multicast ff00::/8,
  // documentation 2001:db8::/32.
  if ((first & 0xfe00) === 0xfc00) return true
  if ((first & 0xffc0) === 0xfe80) return true
  if ((first & 0xff00) === 0xff00) return true
  if (first === 0x2001 && groups[1] === 0x0db8) return true
  return false
}

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address)
  if (family === 4) {
    const octets = parseIpv4(address)
    if (!octets) return true
    const [a, b, c] = octets
    return isBlockedIpv4(a, b, c ?? 0)
  }
  if (family === 6) {
    const groups = parseIpv6(address)
    if (!groups) return true
    return isBlockedIpv6(groups)
  }
  // Not an IP literal at all — callers must not reach here with hostnames.
  return true
}

export interface ResolvedTarget {
  /** The validated IP to connect to (pinned); hostname stays in Host/SNI. */
  address: string
}

/**
 * Resolve a hostname to a connectable address, rejecting the whole lookup
 * when ANY resolved address is blocked — a partial allow-list would leave
 * the connection target to OS resolver ordering. IP literals are validated
 * directly without DNS (no rebinding surface). With `allowPrivate` (the
 * dev-only flag) validation is skipped but resolution still happens so the
 * connection can be pinned.
 */
/**
 * WHATWG URLs keep IPv6 literals bracketed in `hostname`; node's isIP and
 * DNS want the bare form.
 */
function bareHostname(hostname: string): string {
  return hostname.startsWith("[") && hostname.endsWith("]")
    ? hostname.slice(1, -1)
    : hostname
}

export async function resolveValidatedTarget(
  hostname: string,
  allowPrivate: boolean,
): Promise<ResolvedTarget> {
  const bare = bareHostname(hostname)
  if (isIP(bare) !== 0) {
    if (!allowPrivate && isBlockedAddress(bare)) {
      throw new BlockedAddressError(bare)
    }
    return { address: bare }
  }

  let results: Array<{ address: string }>
  try {
    results = await lookup(bare, { all: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === "ENOTFOUND" || code === "EAI_NODATA" || code === "ENODATA") {
      throw new DnsNotFoundError(bare)
    }
    throw err
  }
  if (results.length === 0) throw new DnsNotFoundError(bare)
  if (!allowPrivate) {
    for (const { address } of results) {
      if (isBlockedAddress(address)) throw new BlockedAddressError(address)
    }
  }
  const address = results[0]?.address
  if (!address) throw new DnsNotFoundError(bare)
  return { address }
}

export class InvalidUrlError extends Error {
  constructor(reason: string) {
    super(reason)
    this.name = "InvalidUrlError"
  }
}

/**
 * Fetch-level URL policy: http/https only, no credentials, and ports
 * 80/443 only unless the dev-only private-hosts flag relaxes it for local
 * fixture servers.
 */
export function validateUrlForFetch(url: URL, allowAnyPort: boolean): void {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new InvalidUrlError("scheme must be http or https")
  }
  if (url.username !== "" || url.password !== "") {
    throw new InvalidUrlError("credentials in URL are not allowed")
  }
  if (!allowAnyPort) {
    const port =
      url.port === ""
        ? url.protocol === "https:"
          ? 443
          : 80
        : Number.parseInt(url.port, 10)
    if (port !== 80 && port !== 443) {
      throw new InvalidUrlError(`port ${port} is not allowed (80/443 only)`)
    }
  }
}
