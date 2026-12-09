import type { EntryRow } from '@/data/types'

/**
 * 维修完工补报 → 腐蚀复验续办 的领域核对逻辑（纯函数，可在 node 测试中直接运行）。
 *
 * 业务红线：
 * 1. 维修登记的「已确认」只代表维修已下达，不等于现场完工；完工必须有回执凭据。
 * 2. 腐蚀原单只能核对「同一笔维修（编号 + 方位）+ 实际完工时间 + 复验记录」后推进。
 * 3. 同编号但方位不同（北侧/南侧）的记录不能互相顶替。
 * 4. 复验（读数）时间早于实际完工时间时一律不能确认。
 * 5. 补报晚于现场完工属于「凭据迟报」，只要复验晚于实际完工，原单仍可办理。
 */

export const COMPLETION_MODULE = 'repairCompletion'
export const RECHECK_RECORD_MODULE = 'corrosionRecheck'
export const RECHECK_RESULT_KEY = 'corrosionRecheckResults'
export const RECHECK_TODO_KEY = 'corrosionRecheckTodos'

export type SideDirection = '北' | '南' | '东' | '西' | ''

export interface CompletionEvidence {
  source: string
  recordId: number | null
  code: string
  side: string
  sideDir: SideDirection
  receiptNo: string
  completionTime: string
  reportTime: string
  reporter: string
  note: string
  completionMinutes: number | null
  reportMinutes: number | null
}

export interface RecheckRecord {
  source: string
  recordId: number | null
  originCode: string
  code: string
  recheckTime: string
  conclusion: string
  reading: string
  inspector: string
  minutes: number | null
  passed: boolean
}

export interface LinkedRepair {
  row: EntryRow
  code: string
  side: string
  sideDir: SideDirection
  dispatchTime: string
  dispatched: boolean
}

export type GateCode =
  | 'PASS'
  | 'PASS_LATE_REPORT'
  | 'NO_LINK'
  | 'NO_REPAIR'
  | 'SIDE_MISMATCH'
  | 'NO_COMPLETION'
  | 'NO_RECHECK'
  | 'RECHECK_NOT_PASSED'
  | 'RECHECK_BEFORE_COMPLETION'

export type CheckState = 'ok' | 'warn' | 'block' | 'missing'

export interface CheckItem {
  key: 'dispatch' | 'side' | 'completion' | 'recheck' | 'timeline'
  label: string
  state: CheckState
  detail: string
}

export interface GateVerdict {
  code: GateCode
  ok: boolean
  title: string
  message: string
  warnings: string[]
}

export interface RecheckBundle {
  origin: EntryRow
  originCode: string
  originSide: string
  originSideDir: SideDirection
  repairCode: string
  repair?: LinkedRepair
  completion?: CompletionEvidence
  recheck?: RecheckRecord
  mismatchCompletion?: CompletionEvidence
  checks: CheckItem[]
  verdict: GateVerdict
}

export interface RecheckResultRecord {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  kind: 'corrosion-recheck-result'
  resultNo: string
  originCode: string
  originId: number
  repairCode: string
  side: string
  receiptNo: string
  completionTime: string
  reportTime: string
  recheckTime: string
  recheckConclusion: string
  recheckReading: string
  confirmedAt: string
  evidenceKey: string
}

export interface RecheckTodoRecord {
  id: number
  status: string
  pending: boolean
  abnormal: boolean
  kind: 'corrosion-recheck-todo'
  originCode: string
  originId: number
  repairCode: string
  side: string
  codes: GateCode[]
  reasons: string[]
  updatedAt: string
}

/* ---------------- 字段别名（兼容不同播种数据的键名） ---------------- */

const ORIGIN_CODE_ALIASES = ['登记编号', '评估编号', '腐蚀评估编号', '原单编号', '评估单号', '编号']
const LINK_CODE_ALIASES = [
  '关联维修编号', '关联维修', '对应维修编号', '维修编号', '维修单号', '工单编号', '关联工单', '维修编码',
  'repairCode', 'linkedRepairCode',
]
const SIDE_ALIASES = [
  '位置方位', '维修方位', '复验方位', '方位', '位置', '维修位置', '安装位置', '所在位置', '部位',
  '所在部位', '区段位置', '桩号', '所在桩号', '地点', 'side', 'location',
]
const RECEIPT_ALIASES = [
  '完工回执编号', '完工回执号', '回执编号', '完工凭证编号', '完工凭据编号', '完工单号', '完工编号',
  '回执号', '验收回执编号', '完工回执', '完工凭证号', '凭证编号', '凭证号', '完工凭证', '验收单号',
  'receiptNo', 'completionReceipt',
]
const COMPLETION_TIME_ALIASES = [
  '实际完工时间', '现场完工时间', '完工时间', '实际完工时刻', '完工时刻', '现场时间', '实际完工日期',
  '完工日期', '完成时间', '竣工时间', 'completionTime', 'completedAt', 'finishTime',
]
const REPORT_TIME_ALIASES = [
  '完工补报时间', '补报时间', '完工补报时刻', '补报时刻', '上报时间', '提交时间', '回执时间', '补报日期',
  'reportTime', 'reportedAt',
]
const RECHECK_TIME_ALIASES = [
  '复验时间', '复测时间', '复查时间', '复检时间', '复验时刻', '复测时刻', '复查时刻', '复测日期',
  '检测时间', '检测时刻', 'recheckTime', 'inspectionTime',
]
const RECHECK_CONCLUSION_ALIASES = [
  '复验结论', '复测结论', '复验结果', '复测结果', '复查结论', '复检结论', '检验结论', '复验意见',
  '合格结论', '复验评定', '检测结论', 'recheckConclusion', 'conclusion',
]
const RECHECK_READING_ALIASES = [
  '复测读数', '复验读数', '检测读数', '复测值', '复验值', '壁厚读数', '剩余壁厚', '测厚值', '读数',
  'reading', 'thickness',
]
const INSPECTOR_ALIASES = ['复验员', '复测人', '复验人', '检测员', '复查人', 'inspector']
const REPORTER_ALIASES = ['补报人', '维修员', '上报人', '报告人', 'reporter']

/* ---------------- 基础解析工具 ---------------- */

export function textOf(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

export function pickField(row: EntryRow | undefined | null, aliases: string[]): string {
  if (!row) return ''
  for (const alias of aliases) {
    const value = textOf(row[alias])
    if (value) return value
  }
  // 兜底：大小写不敏感匹配英文键
  const keys = Object.keys(row)
  for (const alias of aliases) {
    const lower = alias.toLowerCase()
    const hit = keys.find((key) => key.toLowerCase() === lower)
    if (hit) {
      const value = textOf(row[hit])
      if (value) return value
    }
  }
  return ''
}

export function normalizeCode(value: unknown): string {
  return textOf(value).toUpperCase().replace(/[\s_\-–—./]/g, '')
}

export function codeRelated(a: string, b: string): boolean {
  const na = normalizeCode(a)
  const nb = normalizeCode(b)
  if (!na || !nb) return false
  if (na === nb) return true
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true
  return false
}

export function sideDirectionOf(value: unknown): SideDirection {
  const t = textOf(value)
  if (!t) return ''
  if (t.includes('北')) return '北'
  if (t.includes('南')) return '南'
  if (t.includes('东')) return '东'
  if (t.includes('西')) return '西'
  return ''
}

export function sideLabel(dir: SideDirection): string {
  return dir ? `${dir}侧` : ''
}

/** 从 "2026-12-09 09:30" / "09:30" / "09:30:05" / ISO 中取出当天分钟数，用于先后比较。 */
export function timeMinutes(value: unknown): number | null {
  const t = textOf(value)
  if (!t) return null
  const clock = t.match(/(\d{1,2}):(\d{2})(?::\d{2})?/)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])
  const parsed = Date.parse(t.replace(/(\d{4})-(\d{1,2})-(\d{1,2})/, '$1/$2/$3'))
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed)
    return d.getHours() * 60 + d.getMinutes()
  }
  return null
}

export function isPassConclusion(value: unknown): boolean {
  const t = textOf(value)
  if (!t) return false
  if (/不合格|未通过|不通过|异常|失败|超标/.test(t)) return false
  return /合格|通过|符合|达标|正常|验收/.test(t)
}

const CODE_TOKEN_RE = /[A-Za-z]{2,8}[-_]?[A-Za-z0-9]{2,}(?:[-_][A-Za-z0-9]{2,})*/g

/** 取出一行文本里出现的编号样式 token（如 WX-C041、COR-R051）。 */
export function codeTokensInText(value: unknown): string[] {
  const t = textOf(value)
  if (!t) return []
  const matches = t.match(CODE_TOKEN_RE) ?? []
  return [...new Set(matches)]
}

function rowSide(row: EntryRow): string {
  const explicit = pickField(row, SIDE_ALIASES)
  const dir = sideDirectionOf(explicit)
  if (dir) return sideLabel(dir)
  for (const key of ['维修内容', '评估位置', '附注', '备注', '说明', '施工位置', '位置描述']) {
    const fromText = sideDirectionOf(row[key])
    if (fromText) return sideLabel(fromText)
  }
  return ''
}

/** 全局兜底扫描时的键名集合：先用 Object.keys 做廉价预筛，避免对 9800 条巡检行逐个读别名。 */
const COMPLETION_KEY_SET = new Set<string>([
  ...RECEIPT_ALIASES, ...COMPLETION_TIME_ALIASES, ...REPORT_TIME_ALIASES, ...LINK_CODE_ALIASES, ...SIDE_ALIASES,
])
const RECHECK_KEY_SET = new Set<string>([
  ...RECHECK_TIME_ALIASES, ...RECHECK_CONCLUSION_ALIASES, ...RECHECK_READING_ALIASES,
  ...INSPECTOR_ALIASES, ...ORIGIN_CODE_ALIASES, ...LINK_CODE_ALIASES, ...SIDE_ALIASES,
])

function rowHasAnyKey(row: EntryRow, keySet: Set<string>): boolean {
  for (const key of Object.keys(row)) {
    if (keySet.has(key)) return true
  }
  return false
}

function buildCompletion(row: EntryRow, source: string, fallbackCode: string, fallbackSide: string): CompletionEvidence {
  const side = pickField(row, SIDE_ALIASES) || rowSide(row) || fallbackSide
  const completionTime = pickField(row, COMPLETION_TIME_ALIASES)
  const reportTime = pickField(row, REPORT_TIME_ALIASES)
  return {
    source,
    recordId: typeof row.id === 'number' ? row.id : Number(row.id) || null,
    code: pickField(row, LINK_CODE_ALIASES) || pickField(row, ['维修编号']) || fallbackCode,
    side,
    sideDir: sideDirectionOf(side),
    receiptNo: pickField(row, RECEIPT_ALIASES),
    completionTime,
    reportTime,
    reporter: pickField(row, REPORTER_ALIASES),
    note: pickField(row, ['附注', '备注', '说明']),
    completionMinutes: timeMinutes(completionTime),
    reportMinutes: timeMinutes(reportTime),
  }
}

function buildRecheck(row: EntryRow, source: string, originCode: string, fallbackCode: string): RecheckRecord {
  const conclusion = pickField(row, RECHECK_CONCLUSION_ALIASES)
  const recheckTime = pickField(row, RECHECK_TIME_ALIASES)
  return {
    source,
    recordId: typeof row.id === 'number' ? row.id : Number(row.id) || null,
    originCode: pickField(row, ORIGIN_CODE_ALIASES) || originCode,
    code: pickField(row, LINK_CODE_ALIASES) || fallbackCode,
    recheckTime,
    conclusion,
    reading: pickField(row, RECHECK_READING_ALIASES),
    inspector: pickField(row, INSPECTOR_ALIASES),
    minutes: timeMinutes(recheckTime),
    passed: isPassConclusion(conclusion),
  }
}

/** 找腐蚀原单引用的那一笔维修（编号匹配；同一编号可能有南/北多条）。 */
function findLinkedRepairs(origin: EntryRow, originCode: string, store: Record<string, EntryRow[]>): LinkedRepair[] {
  const repairRows = store['repair'] ?? []
  // 结构化关联字段优先且权威；没有显式关联时，才从原单文本里提取编号 token。
  const explicitLink = pickField(origin, LINK_CODE_ALIASES)
  const refs = explicitLink
    ? [explicitLink]
    : codeTokensInText(Object.values(origin).filter((v) => typeof v === 'string').join(' '))
  const linked: LinkedRepair[] = []
  for (const row of repairRows) {
    const code = pickField(row, ['维修编号', '维修单号', '工单编号']) || textOf(row['登记编号']) || `repair#${row.id}`
    const referenced = refs.some((ref) => codeRelated(ref, code))
    if (!referenced) continue
    const side = rowSide(row)
    linked.push({
      row,
      code,
      side,
      sideDir: sideDirectionOf(side),
      dispatchTime: pickField(row, ['下达时刻', '下达时间', '派发时间']),
      dispatched: row.status === '已确认' || Boolean(pickField(row, ['下达时刻', '下达时间'])),
    })
  }
  return linked
}

/** 收集同一维修编号下的全部完工凭据（独立补报台账 + 维修行内字段 + 任意台账扫描）。 */
function findCompletionEvidence(
  code: string,
  originDir: SideDirection,
  repairs: LinkedRepair[],
  store: Record<string, EntryRow[]>,
): { matched: CompletionEvidence[]; opposite: CompletionEvidence[] } {
  const candidates: CompletionEvidence[] = []
  const seen = new Set<string>()
  const pushRow = (row: EntryRow, source: string, fallbackSide: string) => {
    const ev = buildCompletion(row, source, code, fallbackSide)
    const codeOk = codeRelated(ev.code, code) || codeRelated(pickField(row, ['维修编号']), code)
    const hasEvidence = Boolean(ev.receiptNo || ev.completionTime)
    if (!codeOk || !hasEvidence) return
    const dedupeKey = `${ev.receiptNo}|${ev.completionTime}|${source}|${ev.recordId}`
    if (seen.has(dedupeKey)) return
    seen.add(dedupeKey)
    candidates.push(ev)
  }

  // 1) 专门的完工补报台账
  for (const row of store[COMPLETION_MODULE] ?? []) pushRow(row, COMPLETION_MODULE, '')
  // 2) 维修登记行自身携带的完工字段（补报结果回写）
  for (const repair of repairs) pushRow(repair.row, 'repair-fields', repair.side)
  // 3) 任意台账里长得像完工凭据、且编号对得上的行（patrol 是题面明确的无关历史巡检，不参与）
  for (const [key, rows] of Object.entries(store)) {
    if (key === COMPLETION_MODULE || key === 'repair' || key === 'patrol') continue
    for (const row of rows) {
      if (!rowHasAnyKey(row, COMPLETION_KEY_SET)) continue
      const looksLikeCompletion = RECEIPT_ALIASES.some((a) => textOf(row[a])) ||
        COMPLETION_TIME_ALIASES.some((a) => textOf(row[a]))
      if (looksLikeCompletion) pushRow(row, key, '')
    }
  }

  const matched = candidates.filter((ev) => !originDir || !ev.sideDir || ev.sideDir === originDir)
  const opposite = originDir
    ? candidates.filter((ev) => ev.sideDir && ev.sideDir !== originDir)
    : []
  // 优先：有回执 + 有完工时间 + 与原单同方位；其次台账来源
  const rank = (ev: CompletionEvidence) =>
    (ev.receiptNo ? 2 : 0) + (ev.completionMinutes !== null ? 1 : 0) + (ev.source === COMPLETION_MODULE ? 1 : 0)
  matched.sort((a, b) => rank(b) - rank(a))
  opposite.sort((a, b) => rank(b) - rank(a))
  return { matched, opposite }
}

function findRecheckRecords(origin: EntryRow, originCode: string, code: string, store: Record<string, EntryRow[]>): RecheckRecord[] {
  const records: RecheckRecord[] = []
  const seen = new Set<string>()
  const push = (row: EntryRow, source: string) => {
    const rc = buildRecheck(row, source, originCode, code)
    const linkedToOrigin = codeRelated(rc.originCode, originCode) ||
      codeTokensInText(Object.values(row).filter((v) => typeof v === 'string').join(' ')).some((t) => codeRelated(t, originCode))
    const hasRecheck = Boolean(rc.recheckTime || rc.conclusion)
    if (!hasRecheck) return
    // 原单自身字段无条件采纳；外部记录必须能关联到本评估原单
    if (source !== 'origin-fields' && !linkedToOrigin) return
    const key = `${rc.recheckTime}|${rc.conclusion}|${source}|${rc.recordId}`
    if (seen.has(key)) return
    seen.add(key)
    records.push(rc)
  }
  push(origin, 'origin-fields')
  for (const row of store[RECHECK_RECORD_MODULE] ?? []) push(row, RECHECK_RECORD_MODULE)
  for (const [key, rows] of Object.entries(store)) {
    if (key === RECHECK_RECORD_MODULE || key === 'corrosion' || key === 'patrol') continue
    for (const row of rows) {
      if (!rowHasAnyKey(row, RECHECK_KEY_SET)) continue
      const looksLikeRecheck = RECHECK_TIME_ALIASES.some((a) => textOf(row[a])) ||
        RECHECK_CONCLUSION_ALIASES.some((a) => textOf(row[a]))
      if (looksLikeRecheck) push(row, key)
    }
  }
  records.sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1))
  return records
}

/** 汇总核对并给出判定。 */
export function resolveBundle(origin: EntryRow, store: Record<string, EntryRow[]>): RecheckBundle {
  const originCode = pickField(origin, ORIGIN_CODE_ALIASES) || textOf(origin['编号']) || `corrosion#${origin.id}`
  const originSide = rowSide(origin)
  const originSideDir = sideDirectionOf(originSide)

  const checks: CheckItem[] = []
  const repairs = findLinkedRepairs(origin, originCode, store)
  const repair = repairs.find((r) => (!originSideDir || !r.sideDir || r.sideDir === originSideDir)) ?? repairs[0]

  const repairCode = repair?.code ?? pickField(origin, LINK_CODE_ALIASES) ??
    codeTokensInText(JSON.stringify(origin)).find((t) => /WX/i.test(t)) ?? ''

  // 1) 维修下达核对
  checks.push({
    key: 'dispatch',
    label: '维修下达',
    state: repair ? (repair.dispatched ? 'ok' : 'warn') : 'block',
    detail: repair
      ? `同一笔维修 ${repair.code}${repair.side ? `（${repair.side}）` : ''} 登记状态「${textOf(repair.row.status) || '未知'}」${repair.dispatchTime ? `，下达时刻 ${repair.dispatchTime}` : ''}。下达只代表已派工，不能当作完工。`
      : repairCode
        ? `试验档维修登记中查不到编号为 ${repairCode} 的维修记录。`
        : '腐蚀原单未填写关联维修编号，无法核对同一笔维修。',
  })

  // 2) 方位核对
  let sideState: CheckState = 'missing'
  let sideDetail = '原单未标明北侧/南侧方位。'
  if (originSideDir) {
    if (repair && repair.sideDir === originSideDir) {
      sideState = 'ok'
      sideDetail = `原单与维修均为${sideLabel(originSideDir)}，编号 ${repairCode} 方位一致。`
    } else if (repair && repair.sideDir && repair.sideDir !== originSideDir) {
      sideState = 'block'
      sideDetail = `原单为${sideLabel(originSideDir)}，但匹配到的同编号维修为${repair.side}，方位不一致。`
    } else {
      sideState = 'warn'
      sideDetail = `原单标明${sideLabel(originSideDir)}，维修记录未标明方位，按编号继续核对。`
    }
  }
  checks.push({ key: 'side', label: '方位同一', state: sideState, detail: sideDetail })

  // 3) 完工凭据核对
  const { matched: completionList, opposite } = findCompletionEvidence(
    repairCode,
    originSideDir,
    repairs.length ? repairs : repair ? [repair] : [],
    store,
  )
  const completion = completionList[0]
  const mismatchCompletion = opposite[0]
  let completionState: CheckState = 'missing'
  let completionDetail = '尚未查询到该维修的完工记录或完工回执；维修下达不能当作已经完工。'
  if (completion) {
    const late = completion.reportMinutes !== null && completion.completionMinutes !== null &&
      completion.reportMinutes > completion.completionMinutes
    completionState = late ? 'warn' : 'ok'
    completionDetail = `完工回执编号 ${completion.receiptNo || '（未填编号）'}；现场实际完工时间 ${completion.completionTime || '（未填）'}${completion.reportTime ? `；补报时间 ${completion.reportTime}` : ''}${late ? '；完工凭据为迟报。' : '。'}`
  } else if (mismatchCompletion) {
    completionState = 'block'
    completionDetail = `只查到同编号 ${repairCode} 的${mismatchCompletion.side || '其他方位'}完工回执 ${mismatchCompletion.receiptNo || '（无编号）'}（完工 ${mismatchCompletion.completionTime || '时间未填'}），不能用于${sideLabel(originSideDir) || '本方位'}复验。`
  }
  checks.push({ key: 'completion', label: '完工凭据', state: completionState, detail: completionDetail })

  // 4) 复验记录核对
  const recheckList = findRecheckRecords(origin, originCode, repairCode, store)
  const recheck = recheckList[0]
  let recheckState: CheckState = 'missing'
  let recheckDetail = '尚未查询到复验时间与合格结论记录。'
  if (recheck) {
    if (!recheck.passed) {
      recheckState = 'block'
      recheckDetail = `复验时间 ${recheck.recheckTime || '（未填）'}，结论「${recheck.conclusion || '未填'}」不是合格结论，不能确认。`
    } else {
      recheckState = 'ok'
      recheckDetail = `复验时间 ${recheck.recheckTime || '（未填）'}，结论「${recheck.conclusion}」${recheck.reading ? `，复测读数 ${recheck.reading}` : ''}${recheck.inspector ? `，复验员 ${recheck.inspector}` : ''}。`
    }
  }
  checks.push({ key: 'recheck', label: '复验记录', state: recheckState, detail: recheckDetail })

  // 5) 时间顺序核对
  const warnings: string[] = []
  let timelineState: CheckState = 'missing'
  let timelineDetail = '缺少完工时间或复验时间，无法核对先后。'
  if (completion && recheck && completion.completionMinutes !== null && recheck.minutes !== null) {
    if (recheck.minutes < completion.completionMinutes) {
      timelineState = 'block'
      timelineDetail = `复验时间 ${recheck.recheckTime} 早于实际完工时间 ${completion.completionTime}，早于实际完工的读数不能确认复验。`
    } else {
      timelineState = 'ok'
      const lateReport = completion.reportMinutes !== null && completion.completionMinutes !== null &&
        completion.reportMinutes > completion.completionMinutes
      if (lateReport) {
        warnings.push(
          `完工凭据迟报：补报时间 ${completion.reportTime} 晚于现场实际完工时间 ${completion.completionTime}；` +
          `复验 ${recheck.recheckTime} 晚于实际完工 ${completion.completionTime}${completion.reportMinutes !== null && recheck.minutes < completion.reportMinutes ? '、早于补报时间' : ''}，时间顺序成立，原单可继续办理。`,
        )
        timelineDetail = `顺序成立：实际完工 ${completion.completionTime} → 复验 ${recheck.recheckTime}${completion.reportTime ? ` → 补报 ${completion.reportTime}` : ''}；补报晚于完工属凭据迟报，不阻断办理。`
        timelineState = 'warn'
      } else {
        timelineDetail = `顺序成立：实际完工 ${completion.completionTime} 不晚于复验 ${recheck.recheckTime}。`
      }
    }
  }
  checks.push({ key: 'timeline', label: '时间顺序', state: timelineState, detail: timelineDetail })

  const verdict = evaluateVerdict({
    originCode, originSideDir, repairCode, repairs, repair, completion, mismatchCompletion, recheck, checks, warnings,
  })

  return {
    origin, originCode, originSide: sideLabel(originSideDir) || originSide, originSideDir,
    repairCode, repair, completion, recheck, mismatchCompletion, checks, verdict,
  }
}

interface VerdictInput {
  originCode: string
  originSideDir: SideDirection
  repairCode: string
  repairs: LinkedRepair[]
  repair?: LinkedRepair
  completion?: CompletionEvidence
  mismatchCompletion?: CompletionEvidence
  recheck?: RecheckRecord
  checks: CheckItem[]
  warnings: string[]
}

function evaluateVerdict(input: VerdictInput): GateVerdict {
  const { originCode, originSideDir, repairCode, repairs, repair, completion, mismatchCompletion, recheck, warnings } = input
  const block = (code: GateCode, title: string, message: string): GateVerdict => ({ code, ok: false, title, message, warnings })

  if (!repairCode) {
    return block('NO_LINK', '无法核对关联维修', `腐蚀原单 ${originCode} 没有可识别的关联维修编号，无法核对同一笔维修，暂不能确认复验。`)
  }
  if (repairs.length === 0 || !repair) {
    return block('NO_REPAIR', '维修登记缺失', `腐蚀原单 ${originCode} 关联的维修 ${repairCode} 在维修登记中查不到；维修下达记录不存在，不能办理复验确认。`)
  }
  if (input.checks.find((c) => c.key === 'side')?.state === 'block' || (!completion && mismatchCompletion)) {
    const other = mismatchCompletion
    return block(
      'SIDE_MISMATCH',
      '同编号记录方位不一致',
      `同编号 ${repairCode} 的${other?.side || '其他方位'}完工回执${other?.receiptNo ? `（${other.receiptNo}）` : ''}不能用于${sideLabel(originSideDir) || '本方位'} ${originCode} 的复验；必须核对同一笔维修与现场方位。`,
    )
  }
  if (!completion) {
    return block(
      'NO_COMPLETION',
      '还没有完工记录',
      `还没有完工记录：维修 ${repairCode}${repair.side ? `（${repair.side}）` : ''} 目前只有下达记录，没有完工回执与实际完工时间；维修下达不能当作已经完工。请维修员补报完工结果后再办理 ${originCode}。`,
    )
  }
  if (!recheck) {
    return block('NO_RECHECK', '缺少复验记录', `已查到完工凭据 ${completion.receiptNo || '（无编号）'}，但 ${originCode} 还没有复验时间与合格结论，不能确认复验。`)
  }
  if (!recheck.passed) {
    return block('RECHECK_NOT_PASSED', '复验结论不合格', `复验结论为「${recheck.conclusion || '未记录'}」，不满足合格条件，不能推进 ${originCode} 为已确认。`)
  }
  if (completion.completionMinutes !== null && recheck.minutes !== null && recheck.minutes < completion.completionMinutes) {
    return block(
      'RECHECK_BEFORE_COMPLETION',
      '复验早于实际完工',
      `复验时间 ${recheck.recheckTime} 早于实际完工时间 ${completion.completionTime}：早于实际完工的读数不能确认复验，请以完工后的复测记录办理。`,
    )
  }
  const late = warnings.length > 0
  return {
    code: late ? 'PASS_LATE_REPORT' : 'PASS',
    ok: true,
    title: late ? '核对通过（完工凭据迟报）' : '核对通过',
    message: late
      ? `同一笔维修 ${repairCode}（${completion.side || repair.side || '方位一致'}）核对通过：现场完工 ${completion.completionTime}，复验 ${recheck.recheckTime} 且结论合格，完工回执 ${completion.receiptNo || '（无编号）'} 于 ${completion.reportTime || '稍后'} 补报。复验晚于现场完工，原单 ${originCode} 可继续办理确认。`
      : `同一笔维修 ${repairCode}（${completion.side || repair.side || '方位一致'}）的完工回执 ${completion.receiptNo || '（无编号）'}、实际完工时间 ${completion.completionTime} 与复验记录 ${recheck.recheckTime}（${recheck.conclusion}）核对一致，${originCode} 可推进为已确认。`,
    warnings,
  }
}

