import { allRows, commitRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'
import {
  COMPLETION_MODULE,
  RECHECK_RESULT_KEY,
  RECHECK_TODO_KEY,
  resolveBundle,
  type RecheckBundle,
  type RecheckResultRecord,
  type RecheckTodoRecord,
} from '@/domain/recheck'

/** 腐蚀复验续办 / 维修完工补报的本地应用服务。 */

export interface CompletionInput {
  code: string
  side: string
  receiptNo: string
  completionTime: string
  reportTime: string
  reporter: string
  note: string
}

export interface RecheckView extends RecheckBundle {
  result?: RecheckResultRecord
  todo?: RecheckTodoRecord
}

export interface RecheckSubmitOutcome {
  ok: boolean
  already: boolean
  message: string
  view: RecheckView
}

function rowsOf(key: string): EntryRow[] {
  return allRows()[key] ?? []
}

function nextId(rows: Array<{ id?: number }>): number {
  return Math.max(0, ...rows.map((row) => Number(row.id) || 0)) + 1
}

function readResults(): RecheckResultRecord[] {
  return (rowsOf(RECHECK_RESULT_KEY) as unknown as RecheckResultRecord[])
}

function readTodos(): RecheckTodoRecord[] {
  return (rowsOf(RECHECK_TODO_KEY) as unknown as RecheckTodoRecord[])
}

/** 集合记录含数组字段，落盘前按 EntryRow[] 边界转换（local-store 只做 JSON 持久化）。 */
function asStoreRows(records: unknown[]): EntryRow[] {
  return records as unknown as EntryRow[]
}

export function loadRecheckView(corrId: number | string): RecheckView {
  const store = allRows()
  const origin = (store['corrosion'] ?? []).find((row) => Number(row.id) === Number(corrId))
  if (!origin) {
    throw new Error(`没有找到编号为 ${corrId} 的腐蚀评估原单`)
  }
  const bundle = resolveBundle(origin, store)
  const result = readResults().find((item) => item.originCode === bundle.originCode)
  const todo = readTodos().find((item) => item.originCode === bundle.originCode && item.status === '待核对')
  return { ...bundle, result, todo }
}

export function recheckIndex(): {
  results: Record<string, RecheckResultRecord>
  todos: Record<string, RecheckTodoRecord>
} {
  return {
    results: Object.fromEntries(readResults().map((item) => [item.originCode, item])),
    todos: Object.fromEntries(readTodos().filter((item) => item.status === '待核对').map((item) => [item.originCode, item])),
  }
}

/**
 * 从腐蚀原单发起复验确认。
 * - 核对不通过：落一条待办（含原因），不推进评估状态。
 * - 首次核对通过：把原评估推进为已确认，并写一笔成功结果（含实际采用的凭据快照）。
 * - 原单已办成：幂等返回既有结果，绝不新增第二笔成功结果、不替换凭据。
 */
export function submitRecheckConfirmation(corrId: number | string): RecheckSubmitOutcome {
  // 整个点击办理只做一次领域核对，避免在计时关键路径上重复扫描大库。
  const view = loadRecheckView(corrId)
  const { originCode, verdict } = view

  if (view.result) {
    const r = view.result
    return {
      ok: true,
      already: true,
      message:
        `原评估 ${originCode} 已办成复验确认，沿用本次采用的完工回执 ${r.receiptNo || '（无编号）'}` +
        `（现场时间 ${r.completionTime || '—'}、复验时间 ${r.recheckTime || '—'}），未新增成功结果。`,
      view,
    }
  }

  if (!verdict.ok) {
    const todos = readTodos()
    const existingIndex = todos.findIndex((item) => item.originCode === originCode)
    const now = new Date().toISOString()
    const todo: RecheckTodoRecord = {
      id: existingIndex >= 0 ? todos[existingIndex].id : nextId(todos),
      status: '待核对',
      pending: true,
      abnormal: false,
      kind: 'corrosion-recheck-todo',
      originCode,
      originId: Number(view.origin.id),
      repairCode: view.repairCode,
      side: view.originSide || view.completion?.side || '',
      codes: [verdict.code],
      reasons: [verdict.message, ...verdict.warnings],
      updatedAt: now,
    }
    const nextTodos = [...todos]
    if (existingIndex >= 0) nextTodos[existingIndex] = todo
    else nextTodos.push(todo)
    commitRows({ [RECHECK_TODO_KEY]: asStoreRows(nextTodos) })
    return { ok: false, already: false, message: verdict.message, view: { ...view, todo } }
  }

  const completion = view.completion!
  const recheck = view.recheck!
  const now = new Date().toISOString()
  const receiptSlug = completion.receiptNo.replace(/[^A-Za-z0-9]/g, '') || 'NORECEIPT'
  const resultNo = `FY-${originCode}-${receiptSlug}`
  const result: RecheckResultRecord = {
    id: nextId(readResults()),
    status: '已确认',
    pending: false,
    abnormal: false,
    kind: 'corrosion-recheck-result',
    resultNo,
    originCode,
    originId: Number(view.origin.id),
    repairCode: view.repairCode || completion.code,
    side: completion.side || view.originSide || view.repair?.side || '',
    receiptNo: completion.receiptNo,
    completionTime: completion.completionTime,
    reportTime: completion.reportTime,
    recheckTime: recheck.recheckTime,
    recheckConclusion: recheck.conclusion,
    recheckReading: recheck.reading,
    confirmedAt: now,
    evidenceKey: `${originCode}@${completion.receiptNo || completion.completionTime}`,
  }

  const corrosionRows = rowsOf('corrosion').map((row) =>
    Number(row.id) === Number(corrId)
      ? {
          ...row,
          status: '已确认',
          pending: false,
          abnormal: false,
          复验办理结果编号: result.resultNo,
          复验办理时间: now,
          复验采用回执: result.receiptNo,
        }
      : row,
  )
  const resultList = [...readResults(), result]
  const todoList = readTodos().filter((item) => item.originCode !== originCode)

  commitRows({
    corrosion: corrosionRows,
    [RECHECK_RESULT_KEY]: asStoreRows(resultList),
    [RECHECK_TODO_KEY]: asStoreRows(todoList),
  })

  return {
    ok: true,
    already: false,
    message: `复验确认已办成：${originCode} 已核对同一笔维修 ${result.repairCode}（${result.side || '方位一致'}），采用完工回执 ${result.receiptNo}，按现场完工 ${result.completionTime}、复验 ${result.recheckTime} 推进为已确认。`,
    view: { ...view, result },
  }
}

/** 维修员补报完工：落完工补报台账，并把凭据回写到同一笔（编号 + 方位）维修登记行。 */
export function submitCompletionReport(input: CompletionInput): ActionResult & { recordId?: number } {
  const code = input.code.trim()
  const receiptNo = input.receiptNo.trim()
  const completionTime = input.completionTime.trim()
  if (!code) return { ok: false, message: '请填写维修编号（如 WX-C041）' }
  if (!receiptNo) return { ok: false, message: '请填写完工回执编号' }
  if (!completionTime) return { ok: false, message: '请填写实际完工时间' }

  const store = allRows()
  const completions = store[COMPLETION_MODULE] ?? []
  const recordId = nextId(completions)
  const record: EntryRow = {
    id: recordId,
    status: '已确认',
    pending: false,
    abnormal: false,
    补报编号: `WB-${code.replace(/[^A-Za-z0-9]/g, '')}-${recordId}`,
    维修编号: code,
    位置方位: input.side.trim(),
    完工回执编号: receiptNo,
    实际完工时间: completionTime,
    补报时间: input.reportTime.trim(),
    补报人: input.reporter.trim(),
    附注: input.note.trim(),
  }

  const sideDir = (value: string) =>
    value.includes('北') ? '北' : value.includes('南') ? '南' : value.includes('东') ? '东' : value.includes('西') ? '西' : ''
  const wantDir = sideDir(input.side)
  const normalizeSideLabel = (value: string): string => {
    const dir = sideDir(value)
    return dir ? `${dir}侧` : ''
  }
  const repairRows = (store['repair'] ?? []).map((row) => {
    const rowCode = String(row['维修编号'] ?? row['维修单号'] ?? '').trim()
    const norm = (value: string) => value.toUpperCase().replace(/[\s_\-–—./]/g, '')
    if (norm(rowCode) !== norm(code)) return row
    const rowSideText = String(row['位置方位'] ?? row['维修位置'] ?? row['维修内容'] ?? row['附注'] ?? '')
    const rowDir = sideDir(rowSideText)
    if (wantDir && rowDir && rowDir !== wantDir) return row
    const stampedSide = normalizeSideLabel(input.side) || String(row['位置方位'] ?? '') || normalizeSideLabel(rowSideText)
    return {
      ...row,
      位置方位: stampedSide || (row['位置方位'] ?? ''),
      完工回执编号: receiptNo,
      实际完工时间: completionTime,
      完工补报时间: input.reportTime.trim() || row['完工补报时间'] || '',
      完工凭据: receiptNo,
    }
  })

  commitRows({
    [COMPLETION_MODULE]: [...completions, record],
    repair: repairRows,
  })

  return {
    ok: true,
    recordId,
    message: `完工补报已登记：${code}${input.side ? `（${input.side}）` : ''} 回执 ${receiptNo} 已进入腐蚀复验可核对的完工凭据台账。`,
  }
}
