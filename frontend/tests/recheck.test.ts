import { describe, it, expect, beforeEach } from 'vitest'
import { SEED_ROWS } from '@/data/seed'
import { resetRows, commitRows, allRows } from '@/data/local-store'
import {
  RECHECK_RESULT_KEY,
  RECHECK_TODO_KEY,
  resolveBundle,
  timeMinutes,
} from '@/domain/recheck'
import {
  loadRecheckView,
  submitRecheckConfirmation,
  submitCompletionReport,
} from '@/api/recheck-service'
import type { EntryRow } from '@/data/types'

function storeWith(overrides: Record<string, EntryRow[]>) {
  return { ...SEED_ROWS, ...overrides } as Record<string, EntryRow[]>
}

const northOrigin: EntryRow = {
  id: 101,
  status: '待确认',
  pending: true,
  abnormal: false,
  评估位置: '北岭北侧 WX-C041 补口',
  腐蚀等级: 'C3',
  检测方法: '超声测厚',
  登记编号: 'COR-R051',
  关联维修编号: 'WX-C041',
  位置方位: '北侧',
  复验时间: '2026-12-09 09:40',
  复验结论: '合格',
  复测读数: '7.8mm',
}

const northRepairDispatchedOnly: EntryRow = {
  id: 201,
  status: '已确认',
  pending: false,
  abnormal: false,
  维修编号: 'WX-C041',
  维修内容: '北侧补口',
  下达时刻: '2026-12-09 08:05',
  位置方位: '北侧',
}

describe('腐蚀复验核对领域规则', () => {
  it('时间解析支持 HH:MM 与完整时间戳', () => {
    expect(timeMinutes('09:30')).toBe(570)
    expect(timeMinutes('2026-12-09 09:40:00')).toBe(580)
    expect(timeMinutes('10:15')).toBe(615)
    expect(timeMinutes('')).toBeNull()
  })

  it('主场景：完工 09:30、复验 09:40、补报 10:15 → 迟报提示但可办', () => {
    const store = storeWith({
      corrosion: [northOrigin],
      repair: [
        {
          ...northRepairDispatchedOnly,
          完工回执编号: 'HG-WX-C041-N-01',
          实际完工时间: '2026-12-09 09:30',
          完工补报时间: '2026-12-09 10:15',
        },
        {
          id: 202, status: '已确认', pending: false, abnormal: false,
          维修编号: 'WX-C041', 维修内容: '南侧补口', 下达时刻: '08:20', 位置方位: '南侧',
          完工回执编号: 'HG-WX-C041-S-02', 实际完工时间: '2026-12-09 08:50', 完工补报时间: '09:05',
        },
      ],
      repairCompletion: [
        {
          id: 1, status: '已确认', pending: false, abnormal: false,
          维修编号: 'WX-C041', 位置方位: '北侧', 完工回执编号: 'HG-WX-C041-N-01',
          实际完工时间: '2026-12-09 09:30', 补报时间: '2026-12-09 10:15',
        },
      ],
      corrosionRecheck: [
        {
          id: 1, status: '已确认', pending: false, abnormal: false,
          评估编号: 'COR-R051', 维修编号: 'WX-C041', 位置方位: '北侧',
          复验时间: '2026-12-09 09:40', 复验结论: '合格',
        },
      ],
    })
    const bundle = resolveBundle(northOrigin, store)
    expect(bundle.verdict.ok).toBe(true)
    expect(bundle.verdict.code).toBe('PASS_LATE_REPORT')
    expect(bundle.completion?.receiptNo).toBe('HG-WX-C041-N-01')
    expect(bundle.completion?.sideDir).toBe('北')
    expect(bundle.recheck?.minutes).toBe(580)
    expect(bundle.verdict.warnings.join(' ')).toContain('迟报')
    // 南侧同编号记录不得被采用
    expect(bundle.mismatchCompletion?.receiptNo).toBe('HG-WX-C041-S-02')
  })

  it('只有下达、没有完工记录 → NO_COMPLETION，下达不算完工', () => {
    const store = storeWith({
      corrosion: [northOrigin],
      repair: [northRepairDispatchedOnly],
      repairCompletion: [],
      corrosionRecheck: [],
    })
    const bundle = resolveBundle(northOrigin, store)
    expect(bundle.verdict.ok).toBe(false)
    expect(bundle.verdict.code).toBe('NO_COMPLETION')
    expect(bundle.checks.find((c) => c.key === 'completion')?.state).toBe('missing')
    expect(bundle.verdict.message).toContain('维修下达不能当作已经完工')
  })

  it('复验早于实际完工 → RECHECK_BEFORE_COMPLETION', () => {
    const origin = { ...northOrigin, 复验时间: '2026-12-09 09:20' }
    const store = storeWith({
      corrosion: [origin],
      repair: [{
        ...northRepairDispatchedOnly,
        完工回执编号: 'R-1', 实际完工时间: '2026-12-09 09:30', 完工补报时间: '09:35',
      }],
      repairCompletion: [],
      corrosionRecheck: [],
    })
    const bundle = resolveBundle(origin, store)
    expect(bundle.verdict.code).toBe('RECHECK_BEFORE_COMPLETION')
    expect(bundle.verdict.message).toContain('早于实际完工')
  })

  it('同编号南侧回执不能办北侧复验 → SIDE_MISMATCH', () => {
    const store = storeWith({
      corrosion: [northOrigin],
      repair: [
        { ...northRepairDispatchedOnly }, // 北侧维修已下达但无完工
        {
          id: 202, status: '已确认', pending: false, abnormal: false,
          维修编号: 'WX-C041', 维修内容: '南侧', 下达时刻: '08:20', 位置方位: '南侧',
        },
      ],
      repairCompletion: [
        {
          id: 9, status: '已确认', pending: false, abnormal: false,
          维修编号: 'WX-C041', 位置方位: '南侧', 完工回执编号: 'SOUTH-ONLY',
          实际完工时间: '2026-12-09 08:50', 补报时间: '09:05',
        },
      ],
      corrosionRecheck: [],
    })
    const bundle = resolveBundle(northOrigin, store)
    expect(bundle.verdict.code).toBe('SIDE_MISMATCH')
    expect(bundle.verdict.message).toContain('南侧')
    expect(bundle.verdict.message).toContain('SOUTH-ONLY')
  })

  it('缺少复验记录 → NO_RECHECK', () => {
    const origin: EntryRow = { ...northOrigin, 复验时间: '', 复验结论: '' }
    const store = storeWith({
      corrosion: [origin],
      repair: [{
        ...northRepairDispatchedOnly,
        完工回执编号: 'R-1', 实际完工时间: '09:30',
      }],
      repairCompletion: [],
      corrosionRecheck: [],
    })
    const bundle = resolveBundle(origin, store)
    expect(bundle.verdict.code).toBe('NO_RECHECK')
  })

  it('兼容别名键名的外部播种数据', () => {
    const aliasOrigin: EntryRow = {
      id: 301, status: '待确认', pending: true, abnormal: false,
      评估位置: 'North WX-C041', 腐蚀等级: 'B', 检测方法: 'UT',
      登记编号: 'COR-R051',
      repairCode: 'WX-C041',
      location: '北侧',
      recheckTime: '09:40',
      conclusion: '合格',
      reading: '7.8',
    } as EntryRow
    const store = storeWith({
      corrosion: [aliasOrigin],
      repair: [
        { id: 401, status: '已确认', pending: false, abnormal: false, 维修编号: 'WX-C041', 下达时刻: '08:05', location: '北侧' },
      ],
      repairCompletion: [
        {
          id: 1, status: '已确认', pending: false, abnormal: false,
          维修编号: 'WX-C041', side: '北侧', receiptNo: 'ALIAS-REC-1',
          completedAt: '09:30', reportedAt: '10:15',
        } as EntryRow,
      ],
      corrosionRecheck: [],
    })
    const bundle = resolveBundle(aliasOrigin, store)
    expect(bundle.verdict.ok).toBe(true)
    expect(bundle.completion?.receiptNo).toBe('ALIAS-REC-1')
    expect(bundle.completion?.completionTime).toBe('09:30')
  })
})

describe('复验确认服务：落账、幂等与补报续办', () => {
  beforeEach(() => {
    for (const key of ['corrosion', 'repair', 'repairCompletion', 'corrosionRecheck']) {
      resetRows(key)
    }
    commitRows({ [RECHECK_RESULT_KEY]: [], [RECHECK_TODO_KEY]: [] })
  })

  it('种子场景 COR-R051 首次确认办成并记录凭据，重复确认不新增结果', () => {
    const view0 = loadRecheckView(4)
    expect(view0.originCode).toBe('COR-R051')
    expect(view0.verdict.ok).toBe(true)

    const first = submitRecheckConfirmation(4)
    expect(first.ok).toBe(true)
    expect(first.already).toBe(false)
    expect(first.view.result?.receiptNo).toBe('HG-WX-C041-N-20261209-01')
    expect(first.view.result?.completionTime).toContain('09:30')
    expect(first.view.result?.recheckTime).toContain('09:40')

    const corrosionAfter = allRows()['corrosion'].find((r) => Number(r.id) === 4)!
    expect(corrosionAfter.status).toBe('已确认')
    expect(corrosionAfter['复验采用回执']).toBe('HG-WX-C041-N-20261209-01')

    const second = submitRecheckConfirmation(4)
    expect(second.ok).toBe(true)
    expect(second.already).toBe(true)
    const results = allRows()[RECHECK_RESULT_KEY] as unknown as Array<{ originCode: string }>
    expect(results.filter((r) => r.originCode === 'COR-R051')).toHaveLength(1)
    expect(second.message).toContain('未新增成功结果')
  })

  it('首次核对不通过落待办；补报完工后同一原单仍可确认', () => {
    // 新原单 + 只有下达的维修（使用独立编号，避免与种子 WX-C041 凭据混淆）
    const todoOrigin: EntryRow = { ...northOrigin, id: 501, 登记编号: 'COR-TODO-1', 评估位置: '北侧 WX-TODO-7 补口', 关联维修编号: 'WX-TODO-7' }
    const todoRepair: EntryRow = {
      id: 207, status: '已确认', pending: false, abnormal: false,
      维修编号: 'WX-TODO-7', 维修内容: '待补报北侧管段', 下达时刻: '2026-12-09 08:05', 位置方位: '北侧',
    }
    commitRows({
      corrosion: [...allRows()['corrosion'], todoOrigin],
      repair: [...allRows()['repair'], todoRepair],
      repairCompletion: allRows()['repairCompletion'] ?? [],
    })

    const blocked = submitRecheckConfirmation(501)
    expect(blocked.ok).toBe(false)
    expect(blocked.message).toContain('还没有完工记录')
    const todos = allRows()[RECHECK_TODO_KEY] as unknown as Array<{ originCode: string; reasons: string[] }>
    expect(todos.find((t) => t.originCode === 'COR-TODO-1')?.reasons.length).toBeGreaterThan(0)

    // 维修员通过补报服务提交有效凭据（09:30 完工 / 10:15 补报）
    const report = submitCompletionReport({
      code: 'WX-TODO-7',
      side: '北侧',
      receiptNo: 'NEW-RECEIPT-TODO-9',
      completionTime: '2026-12-09 09:30',
      reportTime: '2026-12-09 10:15',
      reporter: '周建国',
      note: '补报',
    })
    expect(report.ok).toBe(true)

    // 同一原编号重新核对后确认成功，且采用新回执
    const retry = submitRecheckConfirmation(501)
    expect(retry.ok).toBe(true)
    expect(retry.view.result?.receiptNo).toBe('NEW-RECEIPT-TODO-9')
    const todoAfter = allRows()[RECHECK_TODO_KEY] as unknown as Array<{ originCode: string }>
    expect(todoAfter.some((t) => t.originCode === 'COR-TODO-1')).toBe(false)

    // 再次重复确认仍只有一笔结果
    submitRecheckConfirmation(501)
    const results = allRows()[RECHECK_RESULT_KEY] as unknown as Array<{ originCode: string; receiptNo: string }>
    const mine = results.filter((r) => r.originCode === 'COR-TODO-1')
    expect(mine).toHaveLength(1)
    expect(mine[0].receiptNo).toBe('NEW-RECEIPT-TODO-9')
  })

  it('补报校验缺少回执时拒绝', () => {
    const result = submitCompletionReport({
      code: 'WX-X', side: '北侧', receiptNo: '', completionTime: '09:30',
      reportTime: '', reporter: '', note: '',
    })
    expect(result.ok).toBe(false)
  })
})
