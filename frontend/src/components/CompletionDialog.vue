<template>
  <div class="modal-backdrop completion-backdrop" data-testid="completion-modal" @click.self="emit('close')">
    <form class="modal completion-modal" data-testid="completion-form" @submit.prevent="submit">
      <header class="completion-head">
        <h3>维修完工补报</h3>
        <p class="completion-sub">维修员补报实际完工结果与完工回执，提交后进入腐蚀评估复验可核对的完工凭据台账。</p>
      </header>

      <label class="create-field">
        <span>维修编号 <em>*</em></span>
        <input v-model="form.code" data-testid="completion-code" placeholder="例如 WX-C041" required />
      </label>

      <label class="create-field">
        <span>位置方位（同一编号可能有北侧/南侧多条记录）</span>
        <input
          v-model="form.side"
          data-testid="completion-side"
          list="completion-side-options"
          placeholder="例如 北侧 / 南侧"
        />
        <datalist id="completion-side-options">
          <option value="北侧"></option>
          <option value="南侧"></option>
          <option value="东侧"></option>
          <option value="西侧"></option>
        </datalist>
      </label>

      <label class="create-field">
        <span>完工回执编号 <em>*</em></span>
        <input v-model="form.receiptNo" data-testid="completion-receipt" placeholder="例如 HG-WX-C041-N-20261209-01" required />
      </label>

      <div class="completion-time-row">
        <label class="create-field">
          <span>实际完工时间（现场时间） <em>*</em></span>
          <input v-model="form.completionTime" data-testid="completion-time" placeholder="2026-12-09 09:30 或 09:30" required />
        </label>
        <label class="create-field">
          <span>补报时间</span>
          <input v-model="form.reportTime" data-testid="completion-report-time" placeholder="2026-12-09 10:15 或 10:15" />
        </label>
      </div>

      <label class="create-field">
        <span>补报人</span>
        <input v-model="form.reporter" data-testid="completion-reporter" placeholder="维修员姓名" />
      </label>

      <label class="create-field">
        <span>完工说明 / 附注</span>
        <textarea v-model="form.note" data-testid="completion-note" rows="2" placeholder="完工范围、复测与附件说明"></textarea>
      </label>

      <p v-if="errorMessage" class="error-text" data-testid="completion-error">{{ errorMessage }}</p>

      <div class="page-actions completion-actions">
        <button class="btn" type="button" data-testid="completion-cancel" @click="emit('close')">取消</button>
        <button class="btn primary" type="submit" data-testid="submit-completion" data-test="submit-completion" data-qa="submit-completion">提交完工补报</button>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue'
import { submitCompletionReport } from '@/api/recheck-service'

export interface CompletionPreset {
  code?: string
  side?: string
}

const props = defineProps<{ preset?: CompletionPreset | null }>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'saved', code: string): void
}>()

const form = reactive({
  code: props.preset?.code ?? '',
  side: props.preset?.side ?? '',
  receiptNo: '',
  completionTime: '',
  reportTime: '',
  reporter: '',
  note: '',
})
const errorMessage = ref('')

function submit() {
  errorMessage.value = ''
  const result = submitCompletionReport({ ...form })
  if (!result.ok) {
    errorMessage.value = result.message
    return
  }
  emit('saved', form.code.trim())
}
</script>

<style scoped>
.completion-modal { width: min(560px, 100%); }
.completion-head h3 { margin: 0 0 4px; font-size: 19px; }
.completion-sub { margin: 0 0 14px; color: var(--muted); font-size: 12.5px; line-height: 1.6; }
.create-field em { color: #dc2626; font-style: normal; }
.create-field select, .create-field textarea {
  width: 100%; box-sizing: border-box; border: 1px solid var(--border); border-radius: 6px; padding: 8px; font: inherit;
}
.completion-time-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.completion-actions { justify-content: flex-end; margin-top: 6px; }
@media (max-width: 560px) { .completion-time-row { grid-template-columns: 1fr; } }
</style>
