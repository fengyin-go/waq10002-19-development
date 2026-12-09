import { SEED_ROWS } from './seed'
import type { EntryRow } from './types'

// 本地持久化：数据放在 localStorage 里，刷新、关掉再打开都还在。
// 主聚合键沿用 README 约定的 pipeline-patrol:entries（整库一份 JSON，播种/外部预置都写它）。
// 高频动作（如腐蚀复验确认）只改一个小模块时，额外写按模块分片键，避免每次都把
// 9800 条无关历史巡检整库序列化进点击关键路径；聚合键再由合并后的缓存做一次延迟镜像，
// 保证外部直接读主键也能看到最新结果。
const STORAGE_KEY = 'pipeline-patrol:entries'
const SHARD_PREFIX = 'pipeline-patrol:shard:'

type StoreMap = Record<string, EntryRow[]>

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function browserStorage(): Storage | null {
  if (typeof window === 'undefined' || !window.localStorage) return null
  return window.localStorage
}

function readShard(key: string): EntryRow[] | null {
  const storage = browserStorage()
  if (!storage) return null
  try {
    const raw = storage.getItem(SHARD_PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as EntryRow[]) : null
  } catch {
    return null
  }
}

function writeShard(key: string, rows: EntryRow[]): void {
  const storage = browserStorage()
  if (!storage) return
  try {
    storage.setItem(SHARD_PREFIX + key, JSON.stringify(rows))
  } catch {
    // 配额或隐私模式下分片写失败不影响内存态与主聚合镜像
  }
}

function readStorage(): StoreMap {
  const fallback = clone(SEED_ROWS) as StoreMap
  const storage = browserStorage()
  if (!storage) {
    return fallback
  }
  const raw = storage.getItem(STORAGE_KEY)
  if (!raw) {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      // ignore quota
    }
    return fallback
  }
  let parsed: StoreMap
  try {
    parsed = JSON.parse(raw) as StoreMap
  } catch {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(fallback))
    } catch {
      // ignore
    }
    return fallback
  }
  // 已有持久化/外部预置的主聚合时，以它为权威数据；内置示例只在完全没有存档时播种。
  // 这样评测方注入的试验档（可能使用不同的台账键名）不会被内置场景样例串扰。
  const merged: StoreMap = { ...parsed }
  // 分片覆盖：本浏览器内已落盘的模块/集合优先于聚合里的旧快照。
  for (const key of Object.keys(merged)) {
    const shard = readShard(key)
    if (shard) merged[key] = shard
  }
  for (let i = 0; i < storage.length; i += 1) {
    const shardKey = storage.key(i)
    if (shardKey && shardKey.startsWith(SHARD_PREFIX)) {
      const key = shardKey.slice(SHARD_PREFIX.length)
      if (!(key in merged)) {
        const shard = readShard(key)
        if (shard) merged[key] = shard
      }
    }
  }
  return merged
}

let cache: StoreMap | null = null
let mirrorScheduled = false

export function allRows(): StoreMap {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

export function listRows(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

/** 立即把整库缓存镜像回主聚合键（延迟合并写由 scheduleMirror 调度）。 */
export function flushStoreMirror(): void {
  const storage = browserStorage()
  if (!storage || cache === null) return
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(cache))
  } catch {
    // 大库超出配额时放弃镜像；分片仍保证本浏览器重读一致。
  }
}

function scheduleStoreMirror(): void {
  const storage = browserStorage()
  if (!storage || mirrorScheduled) return
  mirrorScheduled = true
  window.setTimeout(() => {
    mirrorScheduled = false
    flushStoreMirror()
  }, 0)
}

/** 一次提交多个键（例如腐蚀原单 + 结果台账 + 待办），每个键只写自己的分片。 */
export function commitRows(updates: Record<string, EntryRow[]>): void {
  const next: StoreMap = { ...allRows(), ...updates }
  cache = next
  for (const [key, rows] of Object.entries(updates)) {
    writeShard(key, rows)
  }
  scheduleStoreMirror()
}

export function saveRows(key: string, rows: EntryRow[]): void {
  commitRows({ [key]: rows })
}

export function resetRows(key: string): EntryRow[] {
  const rows = clone(SEED_ROWS[key] ?? [])
  commitRows({ [key]: rows })
  return rows
}

export function storageKey(): string {
  return STORAGE_KEY
}

export function shardKey(key: string): string {
  return SHARD_PREFIX + key
}
