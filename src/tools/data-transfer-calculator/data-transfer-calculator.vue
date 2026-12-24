<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type BandwidthUnit,
  COMMON_BANDWIDTH_PRESETS,
  type StorageUnit,
  calculateTransferSeconds,
  convertBytesToAllUnits,
  formatTransferDuration,
  toBytes,
} from './data-transfer-calculator.service';

const sizeValue = ref(50);
const sizeUnit = ref<StorageUnit>('GiB');
const speedValue = ref(1);
const speedUnit = ref<BandwidthUnit>('Gbps');
const overheadPercent = ref(10);

const storageUnitOptions = [
  { label: 'B (Bytes)', value: 'B' },
  { label: 'KB (10³)', value: 'KB' },
  { label: 'MB (10⁶)', value: 'MB' },
  { label: 'GB (10⁹)', value: 'GB' },
  { label: 'TB (10¹²)', value: 'TB' },
  { label: 'PB (10¹⁵)', value: 'PB' },
  { label: 'KiB (2¹⁰)', value: 'KiB' },
  { label: 'MiB (2²⁰)', value: 'MiB' },
  { label: 'GiB (2³⁰)', value: 'GiB' },
  { label: 'TiB (2⁴⁰)', value: 'TiB' },
  { label: 'PiB (2⁵⁰)', value: 'PiB' },
];

const bandwidthUnitOptions = [
  { label: 'Kbps', value: 'Kbps' },
  { label: 'Mbps', value: 'Mbps' },
  { label: 'Gbps', value: 'Gbps' },
  { label: 'KB/s', value: 'KB/s' },
  { label: 'MB/s', value: 'MB/s' },
  { label: 'GB/s', value: 'GB/s' },
];

const totalBytes = computed(() => toBytes(sizeValue.value ?? 0, sizeUnit.value));
const converted = computed(() => convertBytesToAllUnits(totalBytes.value));

const customEta = computed(() =>
  calculateTransferSeconds(totalBytes.value, speedValue.value ?? 0, speedUnit.value, overheadPercent.value),
);

const effectiveMBps = computed(() => (customEta.value.effectiveBytesPerSec / 1e6).toFixed(2));
const effectiveMbps = computed(() => ((customEta.value.effectiveBytesPerSec * 8) / 1e6).toFixed(2));

const presetComparisons = computed(() =>
  COMMON_BANDWIDTH_PRESETS.map((preset) => {
    const res = calculateTransferSeconds(totalBytes.value, preset.speed, preset.unit, overheadPercent.value);
    return {
      ...preset,
      duration: formatTransferDuration(res.seconds),
      effectiveMBps: (res.effectiveBytesPerSec / 1e6).toFixed(1),
    };
  }),
);
</script>

<template>
  <div class="tool-root">
    <c-card mb-4 title="Data Size & Bandwidth">
      <div grid grid-cols-1 gap-4 md:grid-cols-2>
        <div>
          <div mb-1 text-sm font-semibold>
            Data Size
          </div>
          <div flex gap-2>
            <n-input-number v-model:value="sizeValue" :min="0" :step="1" style="flex: 1;" />
            <n-select v-model:value="sizeUnit" :options="storageUnitOptions" style="width: 140px;" />
          </div>
        </div>

        <div>
          <div mb-1 text-sm font-semibold>
            Transfer Speed
          </div>
          <div flex gap-2>
            <n-input-number v-model:value="speedValue" :min="0" :step="1" style="flex: 1;" />
            <n-select v-model:value="speedUnit" :options="bandwidthUnitOptions" style="width: 120px;" />
          </div>
        </div>
      </div>

      <div mt-4>
        <div mb-1 flex items-center justify-between text-sm>
          <span>Protocol / TCP Overhead: <strong>{{ overheadPercent }}%</strong></span>
          <span text-xs op-70>Effective speed: {{ effectiveMBps }} MB/s ({{ effectiveMbps }} Mbps)</span>
        </div>
        <n-slider v-model:value="overheadPercent" :min="0" :max="30" :step="1" />
      </div>

      <n-alert mt-4 type="info" data-test-id="transfer-eta">
        Estimated Transfer Time: <strong>{{ formatTransferDuration(customEta.seconds) }}</strong>
      </n-alert>
    </c-card>

    <div grid grid-cols-1 mb-4 gap-4 lg:grid-cols-2>
      <c-card min-w-0 title="SI Decimal Units (Base 1000)">
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <tbody>
              <tr v-for="row in converted.decimal" :key="row.unit">
                <td style="width: 80px; font-weight: 600;">
                  {{ row.unit }}
                </td>
                <td class="mono break-all">
                  <SpanCopyable :value="`${row.formatted} ${row.unit}`" />
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>

      <c-card min-w-0 title="IEC Binary Units (Base 1024)">
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <tbody>
              <tr v-for="row in converted.binary" :key="row.unit">
                <td style="width: 80px; font-weight: 600;">
                  {{ row.unit }}
                </td>
                <td class="mono break-all">
                  <SpanCopyable :value="`${row.formatted} ${row.unit}`" />
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>
    </div>

    <c-card title="Transfer Time Across Common Connections">
      <div class="table-scroll">
        <n-table :single-line="false" size="small">
          <thead>
            <tr>
              <th>Connection</th>
              <th>Effective Throughput</th>
              <th>Estimated Time</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in presetComparisons" :key="row.label">
              <td>{{ row.label }}</td>
              <td class="mono">
                {{ row.effectiveMBps }} MB/s
              </td>
              <td class="mono" font-semibold>
                {{ row.duration }}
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
  flex: 1 1 880px !important;
  max-width: min(980px, 100%);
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
  word-break: break-all;
  overflow-wrap: anywhere;
}
</style>
