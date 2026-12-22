<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  COMMON_DKIM_SELECTORS,
  type DiagnosticItem,
  type DiagnosticSeverity,
  type DomainEmailAuthReport,
  buildDmarcRecord,
  buildSpfRecord,
  detectRecordType,
  isValidDomain,
  lookupDomainEmailAuth,
  normalizeDomain,
  parseDkimRecord,
  parseDmarcRecord,
  parseSpfRecord,
} from './spf-dkim-dmarc-analyzer.service';
import { useValidation } from '@/composable/validation';

// --- Domain Lookup State ---
const domain = ref('google.com');
const dkimSelectorsInput = ref('20230601');
const probeCommonSelectors = ref(false);
const loading = ref(false);
const lookupError = ref<string | null>(null);
const report = ref<DomainEmailAuthReport | null>(null);

const domainValidation = useValidation({
  source: domain,
  rules: [
    {
      validator: value => isValidDomain(value),
      message: 'Please enter a valid domain name (e.g. example.com)',
    },
  ],
});

const parsedSelectors = computed(() => {
  const custom = dkimSelectorsInput.value
    .split(/[\s,]+/)
    .map(s => s.trim())
    .filter(Boolean);
  if (probeCommonSelectors.value) {
    return Array.from(new Set([...custom, ...COMMON_DKIM_SELECTORS]));
  }
  return custom.length > 0 ? custom : COMMON_DKIM_SELECTORS.slice(0, 4);
});

async function analyzeDomain() {
  if (!domainValidation.isValid) {
    return;
  }
  loading.value = true;
  lookupError.value = null;
  report.value = null;
  try {
    report.value = await lookupDomainEmailAuth(domain.value, parsedSelectors.value);
  }
  catch (e: any) {
    lookupError.value = e?.message ?? 'Failed to query DNS records.';
  }
  finally {
    loading.value = false;
  }
}

const foundDkimResults = computed(() => report.value?.dkimResults.filter(r => r.found && r.analysis) ?? []);
const missingDkimSelectors = computed(() => report.value?.dkimResults.filter(r => !r.found).map(r => r.selector) ?? []);

const spfOverallStatus = computed<DiagnosticSeverity>(() => {
  if (!report.value) {
    return 'info';
  }
  if (!report.value.spf || report.value.spfDiagnostics.some(d => d.severity === 'error')) {
    return 'error';
  }
  return report.value.spf.status;
});

const dmarcOverallStatus = computed<DiagnosticSeverity>(() => {
  if (!report.value) {
    return 'info';
  }
  if (!report.value.dmarc || report.value.dmarcDiagnostics.some(d => d.severity === 'error')) {
    return 'error';
  }
  return report.value.dmarc.status;
});

const dkimOverallStatus = computed<DiagnosticSeverity>(() => {
  if (!report.value) {
    return 'info';
  }
  if (foundDkimResults.value.length === 0) {
    return 'warning';
  }
  if (foundDkimResults.value.some(r => r.analysis?.status === 'error')) {
    return 'error';
  }
  if (foundDkimResults.value.some(r => r.analysis?.status === 'warning')) {
    return 'warning';
  }
  return 'pass';
});

// --- Manual Inspector State ---
const rawRecordInput = ref('v=spf1 include:_spf.google.com ip4:192.0.2.0/24 ~all');
const inspectTypeOverride = ref<'auto' | 'spf' | 'dmarc' | 'dkim'>('auto');

const inspectTypeOptions = [
  { label: 'Auto-detect', value: 'auto' },
  { label: 'SPF', value: 'spf' },
  { label: 'DMARC', value: 'dmarc' },
  { label: 'DKIM', value: 'dkim' },
];

const sampleRecords = {
  spf: 'v=spf1 include:_spf.google.com include:spf.protection.outlook.com ip4:203.0.113.10 -all',
  dmarc: 'v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s; pct=100; rua=mailto:dmarc@example.com',
  dkim: 'v=DKIM1; k=ed25519; p=11qYAYKxCrfVS/7TyWQHOg7hcvPapiMlrwIaaPcHURo=',
};

function loadSample(type: 'spf' | 'dmarc' | 'dkim') {
  rawRecordInput.value = sampleRecords[type];
  inspectTypeOverride.value = 'auto';
}

const detectedType = computed(() =>
  inspectTypeOverride.value === 'auto'
    ? detectRecordType(rawRecordInput.value)
    : inspectTypeOverride.value,
);

const manualSpf = computed(() => (detectedType.value === 'spf' ? parseSpfRecord(rawRecordInput.value) : null));
const manualDmarc = computed(() => (detectedType.value === 'dmarc' ? parseDmarcRecord(rawRecordInput.value) : null));
const manualDkim = computed(() => (detectedType.value === 'dkim' ? parseDkimRecord(rawRecordInput.value, 'custom') : null));

// --- Builder State ---
const spfProviderPresets = [
  { label: 'Google Workspace', include: '_spf.google.com' },
  { label: 'Microsoft 365', include: 'spf.protection.outlook.com' },
  { label: 'Amazon SES', include: 'amazonses.com' },
  { label: 'SendGrid', include: 'sendgrid.net' },
  { label: 'Mailgun', include: 'mailgun.org' },
  { label: 'Cloudflare', include: '_spf.mx.cloudflare.net' },
];

const spfBuilder = reactive({
  selectedProviders: ['_spf.google.com'] as string[],
  customIncludes: '',
  ip4: '',
  ip6: '',
  includeA: false,
  includeMx: false,
  allPolicy: '-all' as '-all' | '~all' | '?all' | '+all',
});

const spfAllOptions = [
  { label: '-all (Hard Fail — Recommended)', value: '-all' },
  { label: '~all (Soft Fail — Transitioning)', value: '~all' },
  { label: '?all (Neutral — Not Recommended)', value: '?all' },
  { label: '+all (Pass All — Insecure)', value: '+all' },
];

const generatedSpfRecord = computed(() => {
  const customIncludes = spfBuilder.customIncludes.split(/[\s,]+/).filter(Boolean);
  const includes = Array.from(new Set([...spfBuilder.selectedProviders, ...customIncludes]));
  return buildSpfRecord({
    includes,
    ip4: spfBuilder.ip4.split(/[\s,]+/).filter(Boolean),
    ip6: spfBuilder.ip6.split(/[\s,]+/).filter(Boolean),
    includeA: spfBuilder.includeA,
    includeMx: spfBuilder.includeMx,
    allPolicy: spfBuilder.allPolicy,
  });
});

const generatedSpfAnalysis = computed(() => parseSpfRecord(generatedSpfRecord.value));

const dmarcBuilder = reactive({
  domain: 'example.com',
  policy: 'quarantine' as 'none' | 'quarantine' | 'reject',
  subdomainPolicy: '' as '' | 'none' | 'quarantine' | 'reject',
  percentage: 100,
  adkim: 'r' as 'r' | 's',
  aspf: 'r' as 'r' | 's',
  rua: 'dmarc@example.com',
  ruf: '',
  fo: '0',
  ri: 86400,
});

const dmarcPolicyOptions = [
  { label: 'none (Monitor only)', value: 'none' },
  { label: 'quarantine (Send to spam)', value: 'quarantine' },
  { label: 'reject (Block failing mail)', value: 'reject' },
];

const dmarcSubdomainPolicyOptions = [
  { label: 'Inherit domain policy', value: '' },
  { label: 'none', value: 'none' },
  { label: 'quarantine', value: 'quarantine' },
  { label: 'reject', value: 'reject' },
];

const alignmentOptions = [
  { label: 'Relaxed (r)', value: 'r' },
  { label: 'Strict (s)', value: 's' },
];

const foOptions = [
  { label: '0 — Report if all fail (default)', value: '0' },
  { label: '1 — Report if SPF or DKIM fails', value: '1' },
  { label: 'd — Report if DKIM fails', value: 'd' },
  { label: 's — Report if SPF fails', value: 's' },
];

const generatedDmarcRecord = computed(() => buildDmarcRecord(dmarcBuilder));
const generatedDmarcAnalysis = computed(() => parseDmarcRecord(generatedDmarcRecord.value));
const generatedDmarcHost = computed(() => {
  const clean = normalizeDomain(dmarcBuilder.domain);
  return clean ? `_dmarc.${clean}` : '_dmarc.example.com';
});

function tagType(severity: DiagnosticSeverity): 'success' | 'info' | 'warning' | 'error' {
  switch (severity) {
    case 'pass': return 'success';
    case 'warning': return 'warning';
    case 'error': return 'error';
    default: return 'info';
  }
}

function statusLabel(severity: DiagnosticSeverity): string {
  switch (severity) {
    case 'pass': return 'Pass';
    case 'warning': return 'Warning';
    case 'error': return 'Error';
    default: return 'Info';
  }
}

function allSpfDiagnostics(current: DomainEmailAuthReport): DiagnosticItem[] {
  return [...current.spfDiagnostics, ...(current.spf?.diagnostics ?? [])];
}

function allDmarcDiagnostics(current: DomainEmailAuthReport): DiagnosticItem[] {
  return [...current.dmarcDiagnostics, ...(current.dmarc?.diagnostics ?? [])];
}
</script>

<template>
  <div class="analyzer-root">
    <n-tabs type="segment" animated>
      <!-- TAB 1: LIVE DOMAIN LOOKUP -->
      <n-tab-pane name="lookup" tab="Domain Lookup">
        <c-card mb-4>
          <div flex flex-wrap items-start gap-3>
            <c-input-text
              v-model:value="domain"
              label="Domain"
              placeholder="example.com"
              :validation="domainValidation"
              style="flex: 2; min-width: 220px;"
              @keydown.enter="analyzeDomain"
            />
            <c-input-text
              v-model:value="dkimSelectorsInput"
              label="DKIM Selector(s) (optional, comma-separated)"
              placeholder="e.g. google, selector1, default"
              style="flex: 2; min-width: 220px;"
              @keydown.enter="analyzeDomain"
            />
            <div style="align-self: flex-end; padding-bottom: 2px;">
              <n-button type="primary" :loading="loading" :disabled="!domainValidation.isValid" @click="analyzeDomain">
                Analyze
              </n-button>
            </div>
          </div>

          <div mt-3 flex flex-wrap items-center justify-between gap-2>
            <n-checkbox v-model:checked="probeCommonSelectors">
              Also probe common DKIM selectors (google, selector1, selector2, default, k1, s1, s2, ...)
            </n-checkbox>
            <span text-xs op-70>Queries public DNS via Cloudflare DNS-over-HTTPS</span>
          </div>
        </c-card>

        <n-alert v-if="lookupError" type="error" mb-4>
          {{ lookupError }}
        </n-alert>

        <template v-if="report">
          <!-- Summary Bar -->
          <c-card mb-4 title="Email Authentication Summary">
            <div flex flex-wrap gap-3>
              <n-tag :type="tagType(spfOverallStatus)" size="large" round>
                SPF: {{ report.spf ? statusLabel(spfOverallStatus) : 'Missing' }}
                <template v-if="report.spf && report.spf.totalDnsLookups !== null">
                  ({{ report.spf.totalDnsLookups }}/10 lookups)
                </template>
              </n-tag>
              <n-tag :type="tagType(dmarcOverallStatus)" size="large" round>
                DMARC: {{ report.dmarc ? `${statusLabel(dmarcOverallStatus)} (p=${report.dmarc.policy ?? '?'})` : 'Missing' }}
              </n-tag>
              <n-tag :type="tagType(dkimOverallStatus)" size="large" round>
                DKIM: {{ foundDkimResults.length > 0 ? `${foundDkimResults.length} selector(s) found` : 'Not found for checked selectors' }}
              </n-tag>
            </div>
          </c-card>

          <!-- SPF Section -->
          <c-card mb-4 :title="`SPF Record (${report.domain})`">
            <div v-if="report.spf" mb-3>
              <TextareaCopyable :value="report.spf.raw" />
            </div>

            <div mb-3 flex flex-col gap-2>
              <n-alert
                v-for="(item, idx) in allSpfDiagnostics(report)"
                :key="idx"
                :type="tagType(item.severity)"
                :show-icon="true"
              >
                {{ item.message }}
              </n-alert>
            </div>

            <div v-if="report.spf && report.spf.mechanisms.length > 0" class="table-scroll" mb-3>
              <n-table :single-line="false" size="small">
                <thead>
                  <tr>
                    <th>Term</th>
                    <th>Qualifier</th>
                    <th>DNS Lookup</th>
                    <th>Description</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(mech, idx) in report.spf.mechanisms" :key="idx">
                    <td class="mono break-all">
                      {{ mech.raw }}
                    </td>
                    <td>{{ mech.qualifierLabel }}</td>
                    <td>
                      <n-tag :type="mech.countsTowardLookupLimit ? 'warning' : 'default'" size="small">
                        {{ mech.countsTowardLookupLimit ? '+1 lookup' : '0' }}
                      </n-tag>
                    </td>
                    <td>{{ mech.description }}</td>
                  </tr>
                </tbody>
              </n-table>
            </div>

            <div v-if="report.spf && report.spf.includedRecords.length > 0">
              <div mb-2 text-sm font-semibold>
                Resolved Includes / Redirects (Total DNS lookups: {{ report.spf.totalDnsLookups }}/10)
              </div>
              <div class="table-scroll">
                <n-table :single-line="false" size="small">
                  <thead>
                    <tr>
                      <th>Included Domain</th>
                      <th>Lookups</th>
                      <th>Record</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(inc, idx) in report.spf.includedRecords" :key="idx">
                      <td class="mono">
                        {{ inc.domain }}
                      </td>
                      <td>{{ inc.lookups }}</td>
                      <td class="mono break-all">
                        {{ inc.record ?? inc.error }}
                      </td>
                    </tr>
                  </tbody>
                </n-table>
              </div>
            </div>
          </c-card>

          <!-- DMARC Section -->
          <c-card mb-4 :title="`DMARC Record (_dmarc.${report.domain})`">
            <div v-if="report.dmarc" mb-3>
              <TextareaCopyable :value="report.dmarc.raw" />
            </div>

            <div mb-3 flex flex-col gap-2>
              <n-alert
                v-for="(item, idx) in allDmarcDiagnostics(report)"
                :key="idx"
                :type="tagType(item.severity)"
                :show-icon="true"
              >
                {{ item.message }}
              </n-alert>
            </div>

            <div v-if="report.dmarc && report.dmarc.tags.length > 0" class="table-scroll">
              <n-table :single-line="false" size="small">
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th>Value</th>
                    <th>Meaning</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(tag, idx) in report.dmarc.tags" :key="idx">
                    <td class="mono">
                      {{ tag.tag }}
                    </td>
                    <td class="mono break-all">
                      {{ tag.value }}
                    </td>
                    <td>{{ tag.description }}</td>
                  </tr>
                </tbody>
              </n-table>
            </div>
          </c-card>

          <!-- DKIM Section -->
          <c-card title="DKIM Records">
            <template v-if="foundDkimResults.length > 0">
              <div v-for="entry in foundDkimResults" :key="entry.selector" mb-4>
                <div mb-2 flex items-center gap-2>
                  <strong class="mono">{{ entry.selector }}._domainkey.{{ report.domain }}</strong>
                  <n-tag v-if="entry.analysis?.keyBits" :type="tagType(entry.analysis.status)" size="small">
                    {{ entry.analysis.keyType.toUpperCase() }} {{ entry.analysis.keyBits }}-bit
                  </n-tag>
                  <n-tag v-else-if="entry.analysis?.isRevoked" type="warning" size="small">
                    Revoked
                  </n-tag>
                </div>

                <div v-if="entry.analysis" mb-2>
                  <TextareaCopyable :value="entry.analysis.raw" />
                </div>

                <div v-if="entry.analysis" mb-2 flex flex-col gap-2>
                  <n-alert
                    v-for="(item, idx) in entry.analysis.diagnostics"
                    :key="idx"
                    :type="tagType(item.severity)"
                    :show-icon="true"
                  >
                    {{ item.message }}
                  </n-alert>
                </div>

                <div v-if="entry.analysis && entry.analysis.tags.length > 0" class="table-scroll">
                  <n-table :single-line="false" size="small">
                    <thead>
                      <tr>
                        <th>Tag</th>
                        <th>Value</th>
                        <th>Meaning</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(tag, idx) in entry.analysis.tags" :key="idx">
                        <td class="mono">
                          {{ tag.tag }}
                        </td>
                        <td class="mono break-all">
                          {{ tag.value.length > 100 ? `${tag.value.slice(0, 100)}…` : tag.value }}
                        </td>
                        <td>{{ tag.description }}</td>
                      </tr>
                    </tbody>
                  </n-table>
                </div>
              </div>
            </template>

            <n-alert v-else type="warning" mb-3>
              No DKIM TXT records found for the checked selector(s). DKIM selectors are provider-specific — check an email's <code>DKIM-Signature</code> header (<code>s=...</code>) and enter that selector above.
            </n-alert>

            <div v-if="missingDkimSelectors.length > 0" text-xs op-70>
              Selectors without records: {{ missingDkimSelectors.join(', ') }}
            </div>
          </c-card>
        </template>
      </n-tab-pane>

      <!-- TAB 2: OFFLINE MANUAL INSPECTOR -->
      <n-tab-pane name="inspect" tab="Inspect Record">
        <c-card mb-4>
          <div mb-3 flex flex-wrap items-center justify-between gap-2>
            <div flex items-center gap-2>
              <span text-sm>Record type:</span>
              <c-buttons-select v-model:value="inspectTypeOverride" :options="inspectTypeOptions" />
            </div>
            <div flex items-center gap-2>
              <span text-xs op-70>Samples:</span>
              <n-button size="tiny" secondary data-test-id="sample-spf" @click="loadSample('spf')">
                SPF
              </n-button>
              <n-button size="tiny" secondary data-test-id="sample-dmarc" @click="loadSample('dmarc')">
                DMARC
              </n-button>
              <n-button size="tiny" secondary data-test-id="sample-dkim" @click="loadSample('dkim')">
                DKIM
              </n-button>
            </div>
          </div>

          <c-input-text
            v-model:value="rawRecordInput"
            label="Paste raw SPF, DMARC, or DKIM TXT record"
            placeholder="v=spf1 include:_spf.google.com ~all"
            rows="4"

            raw-text multiline monospace
          />
        </c-card>

        <c-card v-if="detectedType === 'unknown'">
          <n-alert type="warning">
            Could not auto-detect record type. Paste a record starting with <code>v=spf1</code>, <code>v=DMARC1</code>, or <code>v=DKIM1</code> (or select the type manually above).
          </n-alert>
        </c-card>

        <!-- Manual SPF Result -->
        <c-card v-if="manualSpf" title="SPF Inspection">
          <div mb-3 flex gap-2>
            <n-tag :type="tagType(manualSpf.status)">
              {{ statusLabel(manualSpf.status) }}
            </n-tag>
            <n-tag :type="manualSpf.directDnsLookups > 10 ? 'error' : 'info'">
              Direct DNS lookups: {{ manualSpf.directDnsLookups }}/10
            </n-tag>
          </div>
          <div mb-3 flex flex-col gap-2>
            <n-alert v-for="(item, idx) in manualSpf.diagnostics" :key="idx" :type="tagType(item.severity)">
              {{ item.message }}
            </n-alert>
          </div>
          <div v-if="manualSpf.mechanisms.length > 0" class="table-scroll">
            <n-table :single-line="false" size="small">
              <thead>
                <tr>
                  <th>Term</th>
                  <th>Qualifier</th>
                  <th>DNS Lookup</th>
                  <th>Description</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(mech, idx) in manualSpf.mechanisms" :key="idx">
                  <td class="mono break-all">
                    {{ mech.raw }}
                  </td>
                  <td>{{ mech.qualifierLabel }}</td>
                  <td>{{ mech.countsTowardLookupLimit ? '+1' : '0' }}</td>
                  <td>{{ mech.description }}</td>
                </tr>
              </tbody>
            </n-table>
          </div>
        </c-card>

        <!-- Manual DMARC Result -->
        <c-card v-if="manualDmarc" title="DMARC Inspection">
          <div mb-3 flex gap-2>
            <n-tag :type="tagType(manualDmarc.status)">
              {{ statusLabel(manualDmarc.status) }}
            </n-tag>
            <n-tag v-if="manualDmarc.policy" type="info">
              Policy: {{ manualDmarc.policy }}
            </n-tag>
          </div>
          <div mb-3 flex flex-col gap-2>
            <n-alert v-for="(item, idx) in manualDmarc.diagnostics" :key="idx" :type="tagType(item.severity)">
              {{ item.message }}
            </n-alert>
          </div>
          <div v-if="manualDmarc.tags.length > 0" class="table-scroll">
            <n-table :single-line="false" size="small">
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Value</th>
                  <th>Meaning</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(tag, idx) in manualDmarc.tags" :key="idx">
                  <td class="mono">
                    {{ tag.tag }}
                  </td>
                  <td class="mono break-all">
                    {{ tag.value }}
                  </td>
                  <td>{{ tag.description }}</td>
                </tr>
              </tbody>
            </n-table>
          </div>
        </c-card>

        <!-- Manual DKIM Result -->
        <c-card v-if="manualDkim" title="DKIM Inspection">
          <div mb-3 flex gap-2>
            <n-tag :type="tagType(manualDkim.status)">
              {{ statusLabel(manualDkim.status) }}
            </n-tag>
            <n-tag v-if="manualDkim.keyBits" type="info">
              {{ manualDkim.keyType.toUpperCase() }} {{ manualDkim.keyBits }}-bit
            </n-tag>
          </div>
          <div mb-3 flex flex-col gap-2>
            <n-alert v-for="(item, idx) in manualDkim.diagnostics" :key="idx" :type="tagType(item.severity)">
              {{ item.message }}
            </n-alert>
          </div>
          <div v-if="manualDkim.tags.length > 0" class="table-scroll">
            <n-table :single-line="false" size="small">
              <thead>
                <tr>
                  <th>Tag</th>
                  <th>Value</th>
                  <th>Meaning</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(tag, idx) in manualDkim.tags" :key="idx">
                  <td class="mono">
                    {{ tag.tag }}
                  </td>
                  <td class="mono break-all">
                    {{ tag.value.length > 100 ? `${tag.value.slice(0, 100)}…` : tag.value }}
                  </td>
                  <td>{{ tag.description }}</td>
                </tr>
              </tbody>
            </n-table>
          </div>
        </c-card>
      </n-tab-pane>

      <!-- TAB 3: RECORD BUILDER -->
      <n-tab-pane name="builder" tab="Record Builder">
        <div grid grid-cols-1 gap-4 lg:grid-cols-2>
          <!-- SPF Builder -->
          <c-card min-w-0 title="SPF Record Builder">
            <div mb-3>
              <div mb-1 text-sm>
                Email Providers
              </div>
              <n-checkbox-group v-model:value="spfBuilder.selectedProviders">
                <div flex flex-wrap gap-2>
                  <n-checkbox
                    v-for="provider in spfProviderPresets"
                    :key="provider.include"
                    :value="provider.include"
                    :label="provider.label"
                  />
                </div>
              </n-checkbox-group>
            </div>

            <c-input-text
              v-model:value="spfBuilder.customIncludes"
              label="Additional include domains (comma or space separated)"
              placeholder="mail.vendor.com"
              mb-3
            />

            <div grid grid-cols-2 mb-3 gap-3>
              <c-input-text
                v-model:value="spfBuilder.ip4"
                label="IPv4 addresses / CIDRs"
                placeholder="203.0.113.10, 198.51.100.0/24"
              />
              <c-input-text
                v-model:value="spfBuilder.ip6"
                label="IPv6 addresses / CIDRs"
                placeholder="2001:db8::/32"
              />
            </div>

            <div mb-3 flex gap-4>
              <n-checkbox v-model:checked="spfBuilder.includeA">
                Allow domain's A/AAAA (<code>a</code>)
              </n-checkbox>
              <n-checkbox v-model:checked="spfBuilder.includeMx">
                Allow domain's MX servers (<code>mx</code>)
              </n-checkbox>
            </div>

            <div mb-4>
              <div mb-1 text-sm>
                Failure Policy (<code>all</code>)
              </div>
              <n-select v-model:value="spfBuilder.allPolicy" :options="spfAllOptions" />
            </div>

            <div mb-2 flex items-center justify-between>
              <span text-sm font-semibold>Generated TXT Record (Host: <code>@</code>)</span>
              <n-tag :type="generatedSpfAnalysis.directDnsLookups > 10 ? 'error' : 'info'" size="small">
                {{ generatedSpfAnalysis.directDnsLookups }}/10 direct lookups
              </n-tag>
            </div>
            <TextareaCopyable :value="generatedSpfRecord" mb-3 />

            <div flex flex-col gap-2>
              <n-alert
                v-for="(item, idx) in generatedSpfAnalysis.diagnostics"
                :key="idx"
                :type="tagType(item.severity)"
              >
                {{ item.message }}
              </n-alert>
            </div>
          </c-card>

          <!-- DMARC Builder -->
          <c-card min-w-0 title="DMARC Record Builder">
            <div grid grid-cols-2 mb-3 gap-3>
              <c-input-text v-model:value="dmarcBuilder.domain" label="Domain" placeholder="example.com" />
              <div>
                <div mb-1 text-sm>
                  Policy (<code>p</code>)
                </div>
                <n-select v-model:value="dmarcBuilder.policy" :options="dmarcPolicyOptions" />
              </div>
            </div>

            <div grid grid-cols-2 mb-3 gap-3>
              <div>
                <div mb-1 text-sm>
                  Subdomain Policy (<code>sp</code>)
                </div>
                <n-select v-model:value="dmarcBuilder.subdomainPolicy" :options="dmarcSubdomainPolicyOptions" />
              </div>
              <div>
                <div mb-1 text-sm>
                  Percentage (<code>pct</code>: {{ dmarcBuilder.percentage }}%)
                </div>
                <n-slider v-model:value="dmarcBuilder.percentage" :min="0" :max="100" :step="5" />
              </div>
            </div>

            <div grid grid-cols-2 mb-3 gap-3>
              <div>
                <div mb-1 text-sm>
                  DKIM Alignment (<code>adkim</code>)
                </div>
                <n-select v-model:value="dmarcBuilder.adkim" :options="alignmentOptions" />
              </div>
              <div>
                <div mb-1 text-sm>
                  SPF Alignment (<code>aspf</code>)
                </div>
                <n-select v-model:value="dmarcBuilder.aspf" :options="alignmentOptions" />
              </div>
            </div>

            <c-input-text
              v-model:value="dmarcBuilder.rua"
              label="Aggregate Report Email(s) (rua)"
              placeholder="dmarc@example.com"
              mb-3
            />

            <div grid grid-cols-2 mb-4 gap-3>
              <c-input-text
                v-model:value="dmarcBuilder.ruf"
                label="Forensic Report Email(s) (ruf, optional)"
                placeholder="forensic@example.com"
              />
              <div>
                <div mb-1 text-sm>
                  Failure Reporting (<code>fo</code>)
                </div>
                <n-select v-model:value="dmarcBuilder.fo" :options="foOptions" />
              </div>
            </div>

            <div mb-2 flex items-center justify-between>
              <span text-sm font-semibold>Generated TXT Record (Host: <code>{{ generatedDmarcHost }}</code>)</span>
              <n-tag :type="tagType(generatedDmarcAnalysis.status)" size="small">
                {{ statusLabel(generatedDmarcAnalysis.status) }}
              </n-tag>
            </div>
            <TextareaCopyable :value="generatedDmarcRecord" mb-3 />

            <div flex flex-col gap-2>
              <n-alert
                v-for="(item, idx) in generatedDmarcAnalysis.diagnostics"
                :key="idx"
                :type="tagType(item.severity)"
              >
                {{ item.message }}
              </n-alert>
            </div>
          </c-card>
        </div>
      </n-tab-pane>
    </n-tabs>
  </div>
</template>

<style lang="less" scoped>
.analyzer-root {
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
