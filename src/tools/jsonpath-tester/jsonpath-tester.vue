<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SAMPLE_JSONPATH_DATA,
  SAMPLE_JSONPATH_QUERIES,
  evaluateJsonPath,
} from './jsonpath-tester.service';

const rawJson = ref(SAMPLE_JSONPATH_DATA);
const query = ref('$.store.book[?(@.price < 10)].title');

const evalState = computed(() => {
  if (!rawJson.value.trim() || !query.value.trim()) {
    return { result: null, error: null as string | null };
  }
  try {
    return { result: evaluateJsonPath(rawJson.value, query.value), error: null as string | null };
  }
  catch (e: any) {
    return { result: null, error: e?.message ?? 'Evaluation failed.' };
  }
});

const valuesJson = computed(() =>
  evalState.value.result ? JSON.stringify(evalState.value.result.values, null, 2) : '',
);
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <c-input-text
        v-model:value="query"
        label="JSONPath Expression"
        placeholder="$.store.book[*].author"
        monospace
        mb-3
      />

      <div flex flex-wrap items-center gap-2>
        <span text-xs op-70>Examples:</span>
        <n-button
          v-for="example in SAMPLE_JSONPATH_QUERIES"
          :key="example.query"
          size="tiny"
          secondary
          @click="query = example.query"
        >
          {{ example.label }}
        </n-button>
      </div>
    </c-card>

    <n-alert v-if="evalState.error" type="error" mb-4>
      {{ evalState.error }}
    </n-alert>

    <div grid grid-cols-1 mb-4 gap-4 lg:grid-cols-2>
      <c-card min-w-0 title="JSON Input">
        <c-input-text
          v-model:value="rawJson"
          placeholder="Paste JSON here..."
          rows="16"
          multiline
          raw-text
          monospace
        />
      </c-card>

      <c-card min-w-0 :title="`Matched Values (${evalState.result?.matches.length ?? 0})`">
        <TextareaCopyable :value="valuesJson" language="json" />
      </c-card>
    </div>

    <c-card v-if="evalState.result && evalState.result.matches.length > 0" title="Matched Paths">
      <div class="table-scroll">
        <n-table :single-line="false" size="small">
          <thead>
            <tr>
              <th style="width: 280px;">
                Path
              </th>
              <th>Value</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(match, idx) in evalState.result.matches" :key="idx">
              <td class="mono break-all">
                <SpanCopyable :value="match.path" />
              </td>
              <td class="mono break-all">
                {{ JSON.stringify(match.value) }}
              </td>
            </tr>
          </tbody>
        </n-table>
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

.table-scroll {
  width: 100%;
  overflow-x: auto;
}

.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

.break-all {
  word-break: break-word;
  overflow-wrap: anywhere;
}
</style>
