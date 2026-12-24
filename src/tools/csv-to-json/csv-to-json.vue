<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type CsvDelimiter,
  SAMPLE_CSV,
  convertCsvToJson,
} from './csv-to-json.service';

const rawCsv = ref(SAMPLE_CSV);
const delimiter = ref<CsvDelimiter>('auto');
const hasHeader = ref(true);
const parseTypes = ref(true);
const trimValues = ref(true);
const prettyPrint = ref(true);

const delimiterOptions = [
  { label: 'Auto-detect', value: 'auto' },
  { label: 'Comma (,)', value: ',' },
  { label: 'Semicolon (;)', value: ';' },
  { label: 'Tab (\\t)', value: '\t' },
  { label: 'Pipe (|)', value: '|' },
];

const parsed = computed(() =>
  convertCsvToJson(rawCsv.value, {
    delimiter: delimiter.value,
    hasHeader: hasHeader.value,
    parseTypes: parseTypes.value,
    trimValues: trimValues.value,
  }),
);

const jsonOutput = computed(() => {
  if (!rawCsv.value.trim()) {
    return '';
  }
  return JSON.stringify(parsed.value.records, null, prettyPrint.value ? 2 : 0);
});

const previewRows = computed(() => parsed.value.rows.slice(0, 50));

function delimiterDisplay(d: string): string {
  if (d === '\t') {
    return 'Tab (\\t)';
  }
  if (d === ',') {
    return 'Comma (,)';
  }
  if (d === ';') {
    return 'Semicolon (;)';
  }
  return `Pipe (${d})`;
}

async function onFileUpload(file: File) {
  rawCsv.value = await file.text();
}
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-3 flex flex-wrap items-center gap-4>
        <div flex items-center gap-2>
          <span text-sm>Delimiter:</span>
          <n-select v-model:value="delimiter" :options="delimiterOptions" style="width: 155px;" size="small" />
        </div>
        <n-checkbox v-model:checked="hasHeader">
          First row as headers
        </n-checkbox>
        <n-checkbox v-model:checked="parseTypes">
          Auto-detect numbers & booleans
        </n-checkbox>
        <n-checkbox v-model:checked="trimValues">
          Trim whitespace
        </n-checkbox>
        <n-checkbox v-model:checked="prettyPrint">
          Pretty JSON
        </n-checkbox>
      </div>

      <div grid grid-cols-1 gap-4 lg:grid-cols-2>
        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>Raw CSV / TSV</span>
            <div flex items-center gap-2>
              <n-tag v-if="rawCsv.trim()" size="tiny" type="info">
                Detected: {{ delimiterDisplay(parsed.detectedDelimiter) }}
              </n-tag>
              <n-button size="tiny" secondary @click="rawCsv = SAMPLE_CSV">
                Sample
              </n-button>
              <n-button size="tiny" secondary @click="rawCsv = ''">
                Clear
              </n-button>
            </div>
          </div>
          <c-input-text
            v-model:value="rawCsv"
            placeholder="Paste CSV/TSV content here..."
            rows="12"
            multiline
            raw-text
            monospace
          />
        </div>

        <div min-w-0>
          <div mb-2 flex items-center justify-between>
            <span text-sm font-semibold>JSON Output</span>
            <span v-if="rawCsv.trim()" text-xs op-70>
              {{ parsed.rows.length }} row(s) × {{ parsed.headers.length }} col(s)
            </span>
          </div>
          <TextareaCopyable :value="jsonOutput" language="json" />
        </div>
      </div>

      <div mt-3>
        <c-file-upload
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
          title="Or drop a .csv / .tsv file here to load"
          @file-upload="onFileUpload"
        />
      </div>
    </c-card>

    <c-card v-if="parsed.headers.length > 0 && previewRows.length > 0" :title="`Table Preview (${previewRows.length} of ${parsed.rows.length} rows)`">
      <div class="table-scroll">
        <n-table :single-line="false" size="small">
          <thead>
            <tr>
              <th v-for="header in parsed.headers" :key="header" class="mono">
                {{ header }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIdx) in previewRows" :key="rowIdx">
              <td v-for="(header, colIdx) in parsed.headers" :key="header" class="mono break-all">
                {{ row[colIdx] ?? '' }}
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
