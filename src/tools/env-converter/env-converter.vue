<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type EnvInputFormat,
  type EnvOutputFormat,
  SAMPLE_DOTENV,
  formatEnvOutput,
  isSensitiveKey,
  parseEnvInput,
} from './env-converter.service';

const rawInput = ref(SAMPLE_DOTENV);
const inputFormat = ref<EnvInputFormat>('auto');
const outputFormat = ref<EnvOutputFormat>('compose-map');
const sortKeys = ref(false);
const maskSecrets = ref(false);
const stripValues = ref(false);

const inputFormatOptions = [
  { label: 'Auto-detect', value: 'auto' },
  { label: '.env', value: 'dotenv' },
  { label: 'JSON', value: 'json' },
  { label: 'YAML / Compose map', value: 'yaml' },
  { label: 'Docker Compose list', value: 'compose-list' },
];

const outputFormatOptions = [
  { label: 'Docker Compose (map)', value: 'compose-map' },
  { label: 'Docker Compose (list)', value: 'compose-list' },
  { label: '.env', value: 'dotenv' },
  { label: 'JSON', value: 'json' },
  { label: 'YAML', value: 'yaml' },
];

const parseState = computed(() => {
  try {
    const result = parseEnvInput(rawInput.value, inputFormat.value);
    return { result, error: null as string | null };
  }
  catch (e: any) {
    return { result: null, error: e?.message ?? 'Failed to parse input.' };
  }
});

const formattedOutput = computed(() => {
  if (!parseState.value.result) {
    return '';
  }
  return formatEnvOutput(parseState.value.result.entries, outputFormat.value, {
    sortKeys: sortKeys.value,
    maskSecrets: maskSecrets.value,
    stripValues: stripValues.value,
  });
});

const highlightLanguage = computed(() => {
  switch (outputFormat.value) {
    case 'json': return 'json';
    case 'yaml':
    case 'compose-map':
    case 'compose-list': return 'yaml';
    default: return 'ini';
  }
});

const secretCount = computed(() =>
  (parseState.value.result?.entries ?? []).filter(e => isSensitiveKey(e.key) && e.value !== '').length,
);
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-3 flex flex-wrap items-center gap-4>
        <div flex items-center gap-2>
          <span text-sm>Input:</span>
          <n-select v-model:value="inputFormat" :options="inputFormatOptions" style="width: 175px;" size="small" />
        </div>
        <div flex items-center gap-2>
          <span text-sm>Output:</span>
          <n-select v-model:value="outputFormat" :options="outputFormatOptions" style="width: 185px;" size="small" />
        </div>
        <n-checkbox v-model:checked="sortKeys">
          Sort keys
        </n-checkbox>
        <n-checkbox v-model:checked="maskSecrets" data-test-id="mask-secrets-checkbox">
          Mask secrets ({{ secretCount }})
        </n-checkbox>
        <n-checkbox v-model:checked="stripValues">
          Strip values (.env.example)
        </n-checkbox>
      </div>

      <n-alert v-if="parseState.error" type="error" mb-3>
        {{ parseState.error }}
      </n-alert>

      <div v-if="parseState.result && parseState.result.warnings.length > 0" mb-3 flex flex-col gap-2>
        <n-alert
          v-for="(warn, idx) in parseState.result.warnings"
          :key="idx"
          :type="warn.severity"
        >
          {{ warn.message }}
        </n-alert>
      </div>

      <div grid grid-cols-1 gap-4 lg:grid-cols-2>
        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>Source</span>
            <div flex items-center gap-2>
              <n-tag v-if="parseState.result && rawInput.trim()" size="tiny" type="info">
                Detected: {{ parseState.result.detectedFormat }}
              </n-tag>
              <n-button size="tiny" secondary @click="rawInput = SAMPLE_DOTENV">
                Sample
              </n-button>
              <n-button size="tiny" secondary @click="rawInput = ''">
                Clear
              </n-button>
            </div>
          </div>
          <c-input-text
            v-model:value="rawInput"
            placeholder="Paste .env, JSON, YAML, or docker-compose environment block..."
            rows="14"
            multiline
            raw-text
            monospace
          />
        </div>

        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>Converted Output</span>
            <span v-if="parseState.result" text-xs op-70>
              {{ parseState.result.entries.length }} variable(s)
            </span>
          </div>
          <TextareaCopyable :value="formattedOutput" :language="highlightLanguage" />
        </div>
      </div>
    </c-card>
  </div>
</template>

<style lang="less" scoped>
.tool-root {
  flex: 1 1 920px !important;
  max-width: min(1080px, 100%);
  width: 100%;
  min-width: 0;
  overflow-x: hidden;
}
</style>
