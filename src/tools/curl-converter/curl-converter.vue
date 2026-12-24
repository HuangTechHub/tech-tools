<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type CurlTarget,
  SAMPLE_CURL_COMMAND,
  convertCurlCommand,
} from './curl-converter.service';

const rawCurl = ref(SAMPLE_CURL_COMMAND);
const target = ref<CurlTarget>('fetch');

const targetOptions = [
  { label: 'JavaScript (fetch)', value: 'fetch' },
  { label: 'Axios', value: 'axios' },
  { label: 'Python (requests)', value: 'python' },
  { label: 'PowerShell', value: 'powershell' },
];

const state = computed(() => {
  if (!rawCurl.value.trim()) {
    return { result: null, error: null as string | null };
  }
  try {
    return { result: convertCurlCommand(rawCurl.value, target.value), error: null as string | null };
  }
  catch (e: any) {
    return { result: null, error: e?.message ?? 'Could not parse curl command.' };
  }
});
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-3 flex flex-wrap items-center justify-between gap-3>
        <div flex flex-wrap items-center gap-2>
          <span text-sm>Target:</span>
          <c-buttons-select v-model:value="target" :options="targetOptions" />
        </div>
        <div flex gap-2>
          <n-button size="tiny" secondary @click="rawCurl = SAMPLE_CURL_COMMAND">
            Sample
          </n-button>
          <n-button size="tiny" secondary @click="rawCurl = ''">
            Clear
          </n-button>
        </div>
      </div>

      <c-input-text
        v-model:value="rawCurl"
        label="cURL Command"
        placeholder="curl -X GET https://api.example.com/items -H 'Accept: application/json'"
        rows="6"
        multiline
        raw-text
        monospace
      />
    </c-card>

    <n-alert v-if="state.error" type="error" mb-4>
      {{ state.error }}
    </n-alert>

    <template v-if="state.result">
      <c-card mb-4 title="Generated Code">
        <div mb-3 flex flex-wrap gap-2>
          <n-tag type="info" size="small">
            {{ state.result.parsed.method }}
          </n-tag>
          <n-tag size="small">
            {{ state.result.parsed.url }}
          </n-tag>
          <n-tag v-if="Object.keys(state.result.parsed.headers).length > 0" size="small">
            {{ Object.keys(state.result.parsed.headers).length }} header(s)
          </n-tag>
        </div>
        <TextareaCopyable :value="state.result.code" />
      </c-card>
    </template>
  </div>
</template>

<style lang="less" scoped>
.tool-root {
  flex: 1 1 880px !important;
  max-width: min(980px, 100%);
  width: 100%;
  min-width: 0;
  overflow-x: hidden;
}
</style>
