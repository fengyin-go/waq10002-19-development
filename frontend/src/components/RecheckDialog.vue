<template>
  <div class="modal-backdrop recheck-backdrop" data-testid="recheck-modal" @click.self="emit('close')">
    <div class="modal recheck-modal" role="dialog" aria-modal="true" aria-label="腐蚀复验办理">
      <header class="recheck-head">
        <div>
          <h3>腐蚀复验办理 · {{ view?.originCode ?? '…' }}</h3>
          <p class="recheck-sub">从腐蚀评估原单发起确认：逐项核对同一笔维修、实际完工时间与复验记录。</p>
        </div>
        <button class="btn ghost" type="button" data-testid="recheck-close" @click="emit('close')">返回列表</button>
      </header>

      <div v-if="loadError" class="recheck-banner block" data-testid="recheck-load-error">{{ loadError }}</div>

      <template v-else-if="view">
        <section class="origin-card" data-testid="recheck-origin">
          <div><span class="rc-label">评估位置</span><strong>{{ view.origin['评估位置'] || '—' }}</strong></div>
          <div><span class="rc-label">腐蚀等级</span><strong>{{ view.origin['腐蚀等级'] || '—' }}</strong></div>
          <div><span class="rc-label">检测方法</span><strong>{{ view.origin['检测方法'] || '—' }}</strong></div>
          <div><span class="rc-label">关联维修</span><strong>{{ view.repairCode || '—' }}{{ view.originSide ? `（${view.originSide}）` : '' }}</strong></div>
        </section>

        <ul class="check-list" data-testid="recheck-checks">
          <li
            v-for="check in view.checks"
            :key="check.key"
            class="check-item"
            :class="`state-${check.state}`"
            :data-testid="`recheck-check-${check.key}`"
            :data-state="check.state"
          >
            <span class="check-dot" aria-hidden="true">{{ stateIcon(check.state) }}</span>
            <div class="check-body">
              <div class="check-title">
                <span class="check-label">{{ check.label }}</span>
                <span class="check-state-text">{{ stateText(check.state) }}</span>
              </div>
              <p class="check-detail">{{ check.detail }}</p>
            </div>
          </li>
        </ul>

        <div
          class="recheck-banner"
          :class="view.verdict.ok ? (view.verdict.code === 'PASS_LATE_REPORT' ? 'warn' : 'ok') : 'block'"
          data-testid="recheck-verdict"
          :data-code="view.verdict.code"
        >
          <strong data-testid="recheck-verdict-title">{{ view.verdict.title }}</strong>
          <p data-testid="recheck-verdict-message">{{ view.verdict.message }}</p>
          <ul v-if="view.verdict.warnings.length" class="recheck-warnings" data-testid="recheck-warnings">
            <li v-for="(warning, index) in view.verdict.warnings" :key="index">{{ warning }}</li>
          </ul>
        </div>

        <section v-if="view.result" class="result-card" data-testid="recheck-result">
          <h4>本次实际办成的评估结果</h4>
          <dl class="result-grid">
            <div><dt>结果单号</dt><dd data-testid="recheck-result-no">{{ view.result.resultNo }}</dd></div>
            <div><dt>原评估编号</dt><dd data-testid="recheck-result-origin">{{ view.result.originCode }}</dd></div>
            <div><dt>维修编号 / 方位</dt><dd>{{ view.result.repairCode }} / {{ view.result.side || '—' }}</dd></div>
            <div><dt>完工回执编号</dt><dd data-testid="recheck-result-receipt">{{ view.result.receiptNo || '—' }}</dd></div>
            <div><dt>现场实际完工时间</dt><dd data-testid="recheck-result-completion-time">{{ view.result.completionTime || '—' }}</dd></div>
            <div><dt>完工补报时间</dt><dd>{{ view.result.reportTime || '—' }}</dd></div>
            <div><dt>复验时间</dt><dd data-testid="recheck-result-recheck-time">{{ view.result.recheckTime || '—' }}</dd></div>
            <div><dt>复验结论 / 读数</dt><dd>{{ view.result.recheckConclusion || '—' }}{{ view.result.recheckReading ? ` / ${view.result.recheckReading}` : '' }}</dd></div>
            <div><dt>办成时间</dt><dd>{{ formatAt(view.result.confirmedAt) }}</dd></div>
          </dl>
          <p class="result-note">重复确认已办成的原评估时，继续保留本次采用的完工回执与时间，不会新增另一笔成功结果。</p>
        </section>

        <section v-else-if="view.todo" class="todo-card" data-testid="recheck-todo">
          <h4>核对待办</h4>
          <ul>
            <li v-for="(reason, index) in view.todo.reasons" :key="index" data-testid="recheck-todo-reason">{{ reason }}</li>
          </ul>
          <button
            v-if="view.verdict.code === 'NO_COMPLETION' || view.verdict.code === 'SIDE_MISMATCH' || view.verdict.code === 'NO_REPAIR'"
            class="btn"
            type="button"
            data-testid="goto-completion"
            @click="emit('request-completion', { code: view.repairCode || view.originCode, side: view.originSide })"
          >
            去补报完工凭据
          </button>
        </section>

        <p v-if="message" class="recheck-message" :class="lastOk ? 'ok-text' : 'error-text'" data-testid="recheck-message">{{ message }}</p>

        <footer class="recheck-actions">
          <button class="btn" type="button" data-testid="recheck-cancel" @click="emit('close')">取消</button>
          <button
            class="btn primary recheck-confirm-btn"
            type="button"
            data-testid="recheck-confirm"
            data-test="recheck-confirm"
            data-qa="recheck-confirm"
            :data-already="view.result ? 'true' : 'false'"
            @click="onConfirm"
          >
            {{ view.result ? '再次确认（沿用已办凭据）' : '确认复验' }}
          </button>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { loadRecheckView, submitRecheckConfirmation, type RecheckView } from '@/api/recheck-service'

const props = defineProps<{ corrId: number; tick?: number }>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'settled'): void
  (event: 'request-completion', preset: { code: string; side: string }): void
}>()

const view = ref<RecheckView | null>(null)
const message = ref('')
const lastOk = ref(false)
const loadError = ref('')

function load() {
  try {
    view.value = loadRecheckView(props.corrId)
    loadError.value = ''
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '原评估读取失败'
  }
}

function onConfirm() {
  // 关键路径保持同步：核对、落盘、生成结果在同一个点击任务内完成，不做人为延时。
  const outcome = submitRecheckConfirmation(props.corrId)
  view.value = outcome.view
  message.value = outcome.message
  lastOk.value = outcome.ok
  emit('settled')
}

function stateIcon(state: string): string {
  if (state === 'ok') return '✓'
  if (state === 'warn') return '!'
  if (state === 'block') return '✕'
  return '·'
}

function stateText(state: string): string {
  return { ok: '核对通过', warn: '迟报提示', block: '不能办理', missing: '缺少记录' }[state] ?? state
}

function formatAt(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

load()
watch(() => props.tick, () => load())
</script>

<style scoped>
.recheck-modal { width: min(720px, 100%); }
.recheck-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 14px; }
.recheck-head h3 { margin: 0 0 4px; font-size: 19px; }
.recheck-sub { margin: 0; color: var(--muted); font-size: 12.5px; line-height: 1.6; }
.origin-card { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 16px; background: #f6f8fb; border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; }
.origin-card > div { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rc-label { font-size: 12px; color: var(--muted); }
.origin-card strong { font-size: 13.5px; font-weight: 600; word-break: break-all; }
.check-list { list-style: none; margin: 0 0 12px; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.check-item { display: flex; gap: 10px; border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; background: #fff; }
.check-dot { flex: 0 0 22px; width: 22px; height: 22px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 700; color: #fff; background: #94a3b8; margin-top: 1px; }
.check-item.state-ok .check-dot { background: #16a34a; }
.check-item.state-warn .check-dot { background: #d97706; }
.check-item.state-block .check-dot { background: #dc2626; }
.check-item.state-missing .check-dot { background: #94a3b8; }
.check-body { min-width: 0; }
.check-title { display: flex; align-items: center; gap: 8px; }
.check-label { font-weight: 700; font-size: 13.5px; }
.check-state-text { font-size: 11.5px; padding: 1px 8px; border-radius: 999px; background: #eef2f7; color: var(--muted); }
.state-ok .check-state-text { background: #dcfce7; color: #166534; }
.state-warn .check-state-text { background: #fef3c7; color: #92400e; }
.state-block .check-state-text { background: #fee2e2; color: #991b1b; }
.state-missing .check-state-text { background: #e2e8f0; color: #475569; }
.check-detail { margin: 3px 0 0; font-size: 12.5px; line-height: 1.65; color: #334155; }
.recheck-banner { border-radius: 8px; padding: 10px 14px; margin-bottom: 12px; border: 1px solid; }
.recheck-banner strong { font-size: 14px; }
.recheck-banner p { margin: 4px 0 0; font-size: 12.5px; line-height: 1.7; }
.recheck-banner.ok { background: #f0fdf4; border-color: #86efac; color: #14532d; }
.recheck-banner.warn { background: #fffbeb; border-color: #fcd34d; color: #78350f; }
.recheck-banner.block { background: #fef2f2; border-color: #fca5a5; color: #7f1d1d; }
.recheck-warnings { margin: 6px 0 0; padding-left: 18px; font-size: 12.5px; line-height: 1.7; }
.result-card, .todo-card { border: 1px solid var(--border); border-radius: 8px; padding: 12px 14px; margin-bottom: 12px; background: #fbfdfc; }
.result-card h4, .todo-card h4 { margin: 0 0 8px; font-size: 14px; }
.result-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; margin: 0; }
.result-grid > div { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.result-grid dt { font-size: 11.5px; color: var(--muted); }
.result-grid dd { margin: 0; font-size: 12.5px; font-weight: 600; word-break: break-all; }
.result-note { margin: 8px 0 0; font-size: 12px; color: var(--muted); line-height: 1.6; }
.todo-card ul { margin: 0 0 10px; padding-left: 18px; font-size: 12.5px; line-height: 1.7; color: #7f1d1d; }
.recheck-message { font-size: 13px; margin: 0 0 10px; line-height: 1.6; }
.ok-text { color: #166534; }
.recheck-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 6px; }
.recheck-confirm-btn { min-width: 168px; }
@media (max-width: 640px) {
  .origin-card, .result-grid { grid-template-columns: 1fr; }
  .recheck-head { flex-direction: column; }
}
</style>
