import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "../../types/database.types"
import { getMirrorUrl, putMirrorObject } from "../s3"
import {
  fetchExternalImage,
  PermanentFetchError,
  TransientFetchError,
} from "./fetcher"
import {
  collectImageUrls,
  isOwnAssetUrl,
  mirrorKey,
  normalizeImageUrl,
  sha256Hex,
} from "./normalize"

/**
 * Mirror orchestration: the save-time trigger, in-process fetch tasks with
 * retry/cooldown policy and concurrency caps, and the resolution map used
 * by the presentation GET and the resolve endpoint. All table access goes
 * through a service-role client — the table has no RLS policies and is
 * never exposed through the per-request client.
 */

const MAX_PER_SAVE = 50
const MAX_GLOBAL_CONCURRENT = 8
const MAX_PER_USER_CONCURRENT = 4
const TRANSIENT_RETRIES = 3
const RETRY_BACKOFF_MS = [1_000, 2_000, 4_000]
/** A failed URL is left alone for a day before a save may retry it. */
const FAILED_COOLDOWN_MS = 24 * 60 * 60 * 1000
/** A pending row this old means a fetch died mid-flight; re-kick it. */
const STALE_PENDING_MS = 10 * 60 * 1000

let serviceClient: SupabaseClient<Database> | null = null
let warnedMissingKey = false

function db(): SupabaseClient<Database> | null {
  if (serviceClient) return serviceClient
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    if (!warnedMissingKey) {
      warnedMissingKey = true
      console.error(
        "SUPABASE_SERVICE_ROLE_KEY is not set: slide image mirroring is disabled",
      )
    }
    return null
  }
  serviceClient = createClient<Database>(
    // biome-ignore lint/style/noNonNullAssertion: SUPABASE_URL is required at startup
    process.env.SUPABASE_URL!,
    key,
    { auth: { persistSession: false, autoRefreshToken: false } },
  )
  return serviceClient
}

export function mirrorsEnabled(): boolean {
  return db() !== null
}

// --- concurrency ----------------------------------------------------------

let globalActive = 0
const userActive = new Map<string, number>()
const waiters: Array<() => void> = []

async function acquire(user: string): Promise<() => void> {
  for (;;) {
    const perUser = userActive.get(user) ?? 0
    if (
      globalActive < MAX_GLOBAL_CONCURRENT
      && perUser < MAX_PER_USER_CONCURRENT
    ) {
      globalActive++
      userActive.set(user, perUser + 1)
      let released = false
      return () => {
        if (released) return
        released = true
        globalActive--
        userActive.set(user, Math.max(0, (userActive.get(user) ?? 1) - 1))
        const next = waiters.shift()
        if (next) next()
      }
    }
    await new Promise<void>((resolve) => {
      waiters.push(resolve)
    })
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// --- fetch tasks ----------------------------------------------------------

const inFlight = new Set<string>()

function scheduleTask(urlHash: string, url: string, user: string): void {
  if (inFlight.has(urlHash)) return
  inFlight.add(urlHash)
  void runTask(urlHash, url, user)
}

async function runTask(
  urlHash: string,
  url: string,
  user: string,
): Promise<void> {
  const client = db()
  if (!client) {
    inFlight.delete(urlHash)
    return
  }
  const release = await acquire(user)
  try {
    const { data: current } = await client
      .from("mirrors")
      .select("attempts")
      .eq("url_hash", urlHash)
      .single()
    const attempts = (current?.attempts ?? 0) + 1
    const updated_at = new Date().toISOString()

    for (let retry = 0; ; retry++) {
      try {
        const image = await fetchExternalImage(url)
        const key = mirrorKey(urlHash, image.ext)
        await putMirrorObject({
          key,
          contentType: image.mime,
          body: image.bytes,
        })
        await client.from("mirrors").upsert(
          {
            url_hash: urlHash,
            original_url: url,
            s3_key: key,
            content_type: image.mime,
            size_bytes: image.bytes.byteLength,
            status: "ready",
            failure_reason: null,
            attempts,
            updated_at,
          },
          { onConflict: "url_hash" },
        )
        return
      } catch (err) {
        if (err instanceof TransientFetchError && retry < TRANSIENT_RETRIES) {
          await delay(RETRY_BACKOFF_MS[retry] ?? 4_000)
          continue
        }
        const reason =
          err instanceof PermanentFetchError
            ? err.message
            : err instanceof TransientFetchError
              ? `transient: ${err.message}`
              : err instanceof Error
                ? `error: ${err.message}`
                : "fetch failed"
        await client.from("mirrors").upsert(
          {
            url_hash: urlHash,
            original_url: url,
            status: "failed",
            failure_reason: reason,
            attempts,
            updated_at,
          },
          { onConflict: "url_hash" },
        )
        return
      }
    }
  } finally {
    release()
    inFlight.delete(urlHash)
  }
}

// --- save-time trigger ----------------------------------------------------

/**
 * Fire-and-forget: called after a slides save succeeds. Never awaited by
 * the save. Enqueues fetches for URLs that are not already ours, skipping
 * ready mirrors, fresh pending rows, and failures inside their cooldown.
 */
export function enqueueMirrorFetches(
  slides: ReadonlyArray<{ boxes?: ReadonlyArray<Record<string, unknown>> }>,
  user: string,
): void {
  const client = db()
  if (!client) return
  const urls = collectImageUrls(slides)
  const external = [...urls.entries()]
    .filter(([raw]) => !isOwnAssetUrl(raw))
    .slice(0, MAX_PER_SAVE)
  if (external.length === 0) return

  void (async () => {
    const byHash = new Map<string, string>()
    for (const [, normalized] of external) {
      byHash.set(sha256Hex(normalized), normalized)
    }
    const { data: rows, error } = await client
      .from("mirrors")
      .select("url_hash, status, updated_at")
      .in("url_hash", [...byHash.keys()])
    if (error) {
      console.error("Mirror trigger failed to read rows:", error.message)
      return
    }
    const existing = new Map((rows ?? []).map((row) => [row.url_hash, row]))
    const now = Date.now()
    for (const [hash, normalized] of byHash) {
      const row = existing.get(hash)
      if (!row) {
        // Claim via insert; a concurrent claimant loses the race silently
        // (ignoreDuplicates) and an eventual double fetch is idempotent.
        const { error: insertError } = await client.from("mirrors").upsert(
          {
            url_hash: hash,
            original_url: normalized,
            status: "pending",
            attempts: 0,
          },
          { onConflict: "url_hash", ignoreDuplicates: true },
        )
        if (insertError) continue
        scheduleTask(hash, normalized, user)
        continue
      }
      if (row.status === "pending") {
        // A fetch in progress (ours or another instance's) is left alone;
        // a stale pending row means a fetch died mid-flight — re-kick.
        const stale = now - Date.parse(row.updated_at) > STALE_PENDING_MS
        if (!inFlight.has(hash) && stale) {
          scheduleTask(hash, normalized, user)
        }
      } else if (row.status === "failed") {
        if (now - Date.parse(row.updated_at) > FAILED_COOLDOWN_MS) {
          await client
            .from("mirrors")
            .update({
              status: "pending",
              failure_reason: null,
              updated_at: new Date().toISOString(),
            })
            .eq("url_hash", hash)
          scheduleTask(hash, normalized, user)
        }
      }
    }
  })()
}

// --- resolution -----------------------------------------------------------

export type MirrorStatus = "ready" | "pending" | "failed" | "none"

export interface MirrorResolution {
  /** Presigned GET URL for ready mirrors; null otherwise. */
  url: string | null
  status: MirrorStatus
}

/**
 * Mirror state for a list of RAW urls (the strings stored in slides).
 * Never triggers fetches; reads only. A missing row resolves "none" —
 * URLs that are already ours, were never saved, or failed to normalize.
 */
export async function resolveMirrorStatuses(
  urls: ReadonlyArray<string>,
): Promise<Record<string, MirrorResolution>> {
  const result: Record<string, MirrorResolution> = {}
  const entries: Array<{ input: string; hash: string }> = []
  for (const input of urls) {
    const normalized = normalizeImageUrl(input)
    if (!normalized) {
      result[input] = { url: null, status: "none" }
      continue
    }
    result[input] = { url: null, status: "none" }
    entries.push({ input, hash: sha256Hex(normalized) })
  }
  const client = db()
  if (!client || entries.length === 0) return result

  const uniqueHashes = [...new Set(entries.map((entry) => entry.hash))]
  const rows = new Map<
    string,
    { url_hash: string; s3_key: string | null; status: string }
  >()
  for (let i = 0; i < uniqueHashes.length; i += 100) {
    const chunk = uniqueHashes.slice(i, i + 100)
    const { data, error } = await client
      .from("mirrors")
      .select("url_hash, s3_key, status")
      .in("url_hash", chunk)
    if (error) {
      // Degrade to "none" — a broken mirror read must not fail the GET.
      console.error("Mirror resolve failed:", error.message)
      continue
    }
    for (const row of data ?? []) rows.set(row.url_hash, row)
  }

  for (const { input, hash } of entries) {
    const row = rows.get(hash)
    if (!row) continue
    if (row.status === "ready" && row.s3_key) {
      result[input] = { url: await getMirrorUrl(row.s3_key), status: "ready" }
    } else if (row.status === "pending") {
      result[input] = { url: null, status: "pending" }
    } else if (row.status === "failed") {
      result[input] = { url: null, status: "failed" }
    }
  }
  return result
}

/**
 * The presentation GET's `mirrors` map: RAW slide src -> presigned GET URL
 * for ready mirrors only. Renderers fall back to the original URL for
 * anything absent.
 */
export async function readyMirrorMap(
  slides: ReadonlyArray<{ boxes?: ReadonlyArray<Record<string, unknown>> }>,
): Promise<Record<string, string>> {
  const raws = [...collectImageUrls(slides).keys()]
  const statuses = await resolveMirrorStatuses(raws)
  const map: Record<string, string> = {}
  for (const [raw, resolution] of Object.entries(statuses)) {
    if (resolution.status === "ready" && resolution.url)
      map[raw] = resolution.url
  }
  return map
}
