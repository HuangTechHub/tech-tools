<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SAMPLE_JSON_FOR_SCHEMA,
  type SchemaOutputTarget,
  convertJsonToSchema,
} from './json-to-schema.service';

const rawJson = ref(SAMPLE_JSON_FOR_SCHEMA);
const target = ref<SchemaOutputTarget>('typescript');
const rootName = ref('TechToolConfig');
const exportKeyword = ref(true);
const detectFormats = ref(true);

const targetOptions = [
  { label: 'TypeScript', value: 'typescript' },
  { label: 'Zod Schema', value: 'zod' },
  { label: 'JSON Schema', value: 'json-schema' },
];

const conversion = computed(() => {
  try {
    const output = convertJsonToSchema(rawJson.value, target.value, {
      rootName: rootName.value,
      exportKeyword: exportKeyword.value,
      detectFormats: detectFormats.value,
    });
    return { output, error: null as string | null };
  }
  catch (e: any) {
    return { output: '', error: e?.message ?? 'Invalid JSON input.' };
  }
});

const outputLanguage = computed(() => (target.value === 'json-schema' ? 'json' : 'txt'));
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-3 flex flex-wrap items-center gap-4>
        <div flex items-center gap-2>
          <span text-sm>Target:</span>
          <c-buttons-select v-model:value="target" :options="targetOptions" />
        </div>
        <div flex items-center gap-2>
          <span text-sm>Root name:</span>
          <c-input-text v-model:value="rootName" placeholder="Root" style="width: 170px;" />
        </div>
        <n-checkbox v-if="target !== 'json-schema'" v-model:checked="exportKeyword">
          Include <code>export</code>
        </n-checkbox>
        <n-checkbox v-if="target !== 'typescript'" v-model:checked="detectFormats">
          Detect formats (email/url/uuid/date-time)
        </n-checkbox>
      </div>

      <n-alert v-if="conversion.error" type="error" mb-3>
        {{ conversion.error }}
      </n-alert>

      <div grid grid-cols-1 gap-4 lg:grid-cols-2>
        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>JSON / JSON5 Input</span>
            <div flex gap-2>
              <n-button size="tiny" secondary @click="rawJson = SAMPLE_JSON_FOR_SCHEMA">
                Sample
              </n-button>
              <n-button size="tiny" secondary @click="rawJson = ''">
                Clear
              </n-button>
            </div>
          </div>
          <c-input-text
            v-model:value="rawJson"
            placeholder="Paste JSON payload here..."
            rows="16"
            multiline
            raw-text
            monospace
          />
        </div>

        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>Generated Output</span>
          </div>
          <TextareaCopyable :value="conversion.output" :language="outputLanguage" />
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
