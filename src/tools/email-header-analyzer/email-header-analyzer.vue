<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type AuthVerdict,
  SAMPLE_EMAIL_HEADERS,
  analyzeEmailHeaders,
  formatDurationMs,
} from './email-header-analyzer.service';

const rawHeaders = ref(SAMPLE_EMAIL_HEADERS);
const headerFilter = ref('');

const analysis = computed(() => analyzeEmailHeaders(rawHeaders.value));

const filteredHeaders = computed(() => {
  const q = headerFilter.value.trim().toLowerCase();
  if (!q) {
    return analysis.value.headers;
  }
  return analysis.value.headers.filter(
    h => h.name.toLowerCase().includes(q) || h.value.toLowerCase().includes(q),
  );
});

const summaryRows = computed(() => {
  const s = analysis.value.summary;
  return [
    { label: 'From', value: s.from },
    { label: 'To', value: s.to },
    { label: 'Subject', value: s.subject },
    { label: 'Date', value: s.date },
    { label: 'Return-Path', value: s.returnPath },
    { label: 'Reply-To', value: s.replyTo },
    { label: 'Originating IP', value: s.originatingIp },
    { label: 'Message-ID', value: s.messageId },
  ].filter(row => row.value);
});

function authTagType(verdict: AuthVerdict): 'success' | 'error' | 'warning' | 'info' {
  switch (verdict) {
    case 'pass': return 'success';
    case 'fail':
    case 'permerror': return 'error';
    case 'softfail':
    case 'temperror': return 'warning';
    default: return 'info';
  }
}

function loadSample() {
  rawHeaders.value = SAMPLE_EMAIL_HEADERS;
}

function clearHeaders() {
  rawHeaders.value = '';
}
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-2 flex flex-wrap items-center justify-between gap-2>
        <span text-sm font-semibold>Raw SMTP Email Headers</span>
        <div flex gap-2>
          <n-button size="tiny" secondary data-test-id="load-sample-headers" @click="loadSample">
            Load Sample
          </n-button>
          <n-button size="tiny" secondary data-test-id="clear-headers" @click="clearHeaders">
            Clear
          </n-button>
        </div>
      </div>
      <c-input-text
        v-model:value="rawHeaders"
        placeholder="Paste raw email headers here (e.g. from 'Show original' or 'View message source')..."
        rows="8"

        raw-text multiline monospace
      />
    </c-card>

    <template v-if="analysis.headers.length > 0">
      <!-- Authentication Verdicts & Warnings -->
      <c-card mb-4 title="Authentication & Security Findings">
        <div v-if="analysis.authResults.length > 0" mb-3 flex flex-wrap gap-2>
          <n-tag
            v-for="(auth, idx) in analysis.authResults"
            :key="idx"
            :type="authTagType(auth.verdict)"
            size="large"
            round
          >
            {{ auth.mechanism }}: {{ auth.verdict.toUpperCase() }}
          </n-tag>
        </div>
        <n-alert v-else type="info" mb-3>
          No Authentication-Results or Received-SPF headers found.
        </n-alert>

        <div v-if="analysis.warnings.length > 0" flex flex-col gap-2>
          <n-alert
            v-for="(warn, idx) in analysis.warnings"
            :key="idx"
            :type="warn.severity"
          >
            {{ warn.message }}
          </n-alert>
        </div>
        <n-alert v-else type="success">
          No obvious header anomalies or authentication failures detected.
        </n-alert>
      </c-card>

      <!-- Key Message Summary -->
      <c-card v-if="summaryRows.length > 0" mb-4 title="Message Summary">
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <tbody>
              <tr v-for="row in summaryRows" :key="row.label">
                <td style="width: 150px; font-weight: 600;">
                  {{ row.label }}
                </td>
                <td class="mono break-all">
                  {{ row.value }}
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>

      <!-- Delivery Hops -->
      <c-card mb-4 :title="`Delivery Hops (${analysis.hops.length}) — Total Transit: ${formatDurationMs(analysis.totalDelayMs)}`">
        <div v-if="analysis.hops.length > 0" class="table-scroll">
          <n-table :single-line="false" size="small">
            <thead>
              <tr>
                <th>#</th>
                <th>Delay</th>
                <th>From</th>
                <th>By</th>
                <th>Protocol</th>
                <th>IP</th>
                <th>Timestamp</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="hop in analysis.hops" :key="hop.hop">
                <td>{{ hop.hop }}</td>
                <td>
                  <n-tag
                    :type="hop.delayMs !== null && hop.delayMs > 60000 ? 'warning' : 'default'"
                    size="small"
                  >
                    {{ formatDurationMs(hop.delayMs) }}
                  </n-tag>
                </td>
                <td class="mono break-all">
                  {{ hop.from }}
                </td>
                <td class="mono break-all">
                  {{ hop.by }}
                </td>
                <td class="mono">
                  {{ hop.withProtocol }}
                </td>
                <td class="mono">
                  {{ hop.ip ?? '—' }}
                </td>
                <td class="mono">
                  {{ hop.timestampRaw ?? '—' }}
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
        <n-alert v-else type="info">
          No <code>Received</code> headers found.
        </n-alert>
      </c-card>

      <!-- Auth Details Table -->
      <c-card v-if="analysis.authResults.length > 0" mb-4 title="Authentication Details">
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <thead>
              <tr>
                <th>Mechanism</th>
                <th>Verdict</th>
                <th>Source Header</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(auth, idx) in analysis.authResults" :key="idx">
                <td font-semibold>
                  {{ auth.mechanism }}
                </td>
                <td>
                  <n-tag :type="authTagType(auth.verdict)" size="small">
                    {{ auth.verdict }}
                  </n-tag>
                </td>
                <td class="mono">
                  {{ auth.sourceHeader }}
                </td>
                <td class="mono break-all">
                  {{ auth.details || '—' }}
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>

      <!-- All Parsed Headers -->
      <c-card :title="`All Headers (${filteredHeaders.length} / ${analysis.headers.length})`">
        <c-input-text
          v-model:value="headerFilter"
          placeholder="Filter headers by name or value..."
          mb-3
        />
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <thead>
              <tr>
                <th style="width: 200px;">
                  Header
                </th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(h, idx) in filteredHeaders" :key="idx">
                <td class="mono" font-semibold>
                  {{ h.name }}
                </td>
                <td class="mono break-all">
                  {{ h.value }}
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>
    </template>
  </div>
</template>

<style lang="less" scoped>
.tool-root {
  flex: 1 1 900px !important;
  max-width: min(1000px, 100%);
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
