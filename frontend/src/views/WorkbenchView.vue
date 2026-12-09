<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>
            {{ row.status }}
            <button
              v-if="meta.key === 'corrosion' && row['登记编号']"
              class="recheck-badge"
              type="button"
              :class="recheckStateOf(String(row['登记编号'])).cls"
              :data-testid="`recheck-open-${row.id}`"
              :data-origin="String(row['登记编号'])"
              @click="openRecheck(row)"
            >
              {{ recheckStateOf(String(row['登记编号'])).label }}
            </button>
          </td>
          <td class="row-actions">
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              :class="{ 'recheck-primary-action': meta.key === 'corrosion' && action === '复验确认' }"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="onRowAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <RecheckDialog
      v-if="recheckCorrId !== null"
      :corr-id="recheckCorrId"
      :tick="recheckTick"
      @close="recheckCorrId = null"
      @settled="onRecheckSettled"
      @request-completion="onRequestCompletion"
    />
    <CompletionDialog
      v-if="completionOpen"
      :preset="completionPreset"
      @close="completionOpen = false"
      @saved="onCompletionSaved"
    />

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { recheckIndex } from '@/api/recheck-service'
import CompletionDialog, { type CompletionPreset } from '@/components/CompletionDialog.vue'
import RecheckDialog from '@/components/RecheckDialog.vue'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ moduleKey: string }>()
const meta = moduleMeta(props.moduleKey)
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})

// 腐蚀复验续办 / 维修完工补报的弹窗状态
const recheckCorrId = ref<number | null>(null)
const recheckTick = ref(0)
const completionOpen = ref(false)
const completionPreset = ref<CompletionPreset | null>(null)
const recheckStateMap = ref<{
  results: Record<string, { receiptNo?: string; resultNo?: string }>
  todos: Record<string, { reasons?: string[] }>
}>({ results: {}, todos: {} })

function recheckStateOf(originCode: string): { label: string; cls: string } {
  if (recheckStateMap.value.results[originCode]) {
    return { label: '复验已办成', cls: 'is-done' }
  }
  if (recheckStateMap.value.todos[originCode]) {
    return { label: '复验待核对', cls: 'is-todo' }
  }
  return { label: '办理复验', cls: 'is-open' }
}

async function refreshRecheckIndex() {
  if (props.moduleKey !== 'corrosion') return
  try {
    recheckStateMap.value = recheckIndex()
  } catch {
    // 索引仅用于列表角标，失败不阻断主流程
  }
}

function openRecheck(row: EntryRow) {
  errorMessage.value = ''
  recheckCorrId.value = Number(row.id)
}

function onRowAction(action: string, row: EntryRow) {
  // 腐蚀评估的确认类动作统一进入「原单复验办理」，由领域核对决定能否推进；
  // 维修登记的「完工补报」打开补报表单，而不是走状态流转。
  if (props.moduleKey === 'corrosion' && (action === '复验确认' || action === '确认记录')) {
    openRecheck(row)
    return
  }
  if (props.moduleKey === 'repair' && action === '完工补报') {
    completionPreset.value = {
      code: String(row['维修编号'] ?? ''),
      side: String(row['位置方位'] ?? row['维修内容'] ?? ''),
    }
    completionOpen.value = true
    return
  }
  void runAction(action, row)
}

function onRecheckSettled() {
  void reload()
  void refreshRecheckIndex()
}

function onRequestCompletion(preset: { code: string; side: string }) {
  completionPreset.value = { code: preset.code, side: preset.side }
  completionOpen.value = true
}

async function onCompletionSaved(_code: string) {
  completionOpen.value = false
  recheckTick.value += 1
  await reload()
  await refreshRecheckIndex()
}
const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

onMounted(() => {
  void reload()
  void refreshRecheckIndex()
})
</script>
