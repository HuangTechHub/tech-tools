<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import {
  type GeneratedCsrResult,
  decodeCsr,
  generateCsr,
} from './csr-generator-and-decoder.service';
import { useValidation } from '@/composable/validation';
import { isNotThrowing } from '@/utils/boolean';
import { withDefaultOnError } from '@/utils/defaults';

const activeTab = ref<'generate' | 'decode'>('generate');

// --- Generator State ---
const form = reactive({
  commonName: 'example.com',
  sansInput: 'example.com, www.example.com',
  organization: 'Example Inc.',
  organizationalUnit: 'Engineering',
  locality: 'San Francisco',
  state: 'California',
  country: 'US',
  email: '',
  keyBits: 2048 as 2048 | 4096,
});

const keyBitsOptions = [
  { label: 'RSA 2048-bit (Recommended)', value: 2048 },
  { label: 'RSA 4096-bit (Stronger, slower)', value: 4096 },
];

const generating = ref(false);
const genError = ref<string | null>(null);
const generated = ref<GeneratedCsrResult | null>(null);

async function handleGenerate() {
  generating.value = true;
  genError.value = null;
  try {
    const sans = form.sansInput
      .split(/[\n,]+/)
      .map(s => s.trim())
      .filter(Boolean);
    generated.value = await generateCsr({
      commonName: form.commonName,
      organization: form.organization,
      organizationalUnit: form.organizationalUnit,
      locality: form.locality,
      state: form.state,
      country: form.country,
      email: form.email,
      sans,
      keyBits: form.keyBits,
    });
  }
  catch (e: any) {
    genError.value = e?.message ?? 'Failed to generate CSR.';
  }
  finally {
    generating.value = false;
  }
}

// --- Decoder State ---
const rawCsr = ref('');

const csrValidation = useValidation({
  source: rawCsr,
  rules: [
    {
      validator: value => value.trim().length === 0 || isNotThrowing(() => decodeCsr(value)),
      message: 'Invalid PEM Certificate Signing Request (CSR).',
    },
  ],
});

const decodedCsr = computed(() =>
  rawCsr.value.trim().length > 0
    ? withDefaultOnError(() => decodeCsr(rawCsr.value), null)
    : null,
);

function inspectGenerated() {
  if (!generated.value) {
    return;
  }
  rawCsr.value = generated.value.csrPem;
  activeTab.value = 'decode';
}
</script>

<template>
  <div class="tool-root">
    <n-tabs v-model:value="activeTab" type="segment" animated>
      <!-- GENERATE CSR -->
      <n-tab-pane name="generate" tab="Generate CSR">
        <c-card mb-4 title="CSR Subject & Key Settings">
          <div grid grid-cols-1 mb-3 gap-3 md:grid-cols-2>
            <c-input-text
              v-model:value="form.commonName"
              label="Common Name (CN) *"
              placeholder="example.com or *.example.com"
            />
            <div>
              <div mb-1 text-sm>
                Key Size
              </div>
              <n-select v-model:value="form.keyBits" :options="keyBitsOptions" />
            </div>
          </div>

          <c-input-text
            v-model:value="form.sansInput"
            label="Subject Alternative Names (SANs — comma or newline separated DNS names / IPv4)"
            placeholder="example.com, www.example.com, 192.0.2.10"
            mb-3
          />

          <div grid grid-cols-1 mb-3 gap-3 md:grid-cols-2>
            <c-input-text v-model:value="form.organization" label="Organization (O)" placeholder="Example Inc." />
            <c-input-text v-model:value="form.organizationalUnit" label="Organizational Unit (OU)" placeholder="IT / Security" />
          </div>

          <div grid grid-cols-1 mb-3 gap-3 md:grid-cols-3>
            <c-input-text v-model:value="form.locality" label="City / Locality (L)" placeholder="San Francisco" />
            <c-input-text v-model:value="form.state" label="State / Province (ST)" placeholder="California" />
            <c-input-text v-model:value="form.country" label="Country (2-letter ISO)" placeholder="US" />
          </div>

          <c-input-text v-model:value="form.email" label="Email Address (optional)" placeholder="admin@example.com" mb-4 />

          <div flex flex-wrap items-center gap-3>
            <n-button
              type="primary"
              :loading="generating"
              :disabled="!form.commonName.trim()"
              data-test-id="generate-csr-btn"
              @click="handleGenerate"
            >
              Generate CSR & Private Key
            </n-button>
            <n-button
              v-if="generated"
              secondary
              data-test-id="inspect-generated-csr-btn"
              @click="inspectGenerated"
            >
              Inspect in Decoder
            </n-button>
            <span text-xs op-70>Keys are generated 100% locally in your browser and never leave your device.</span>
          </div>
        </c-card>

        <n-alert v-if="genError" type="error" mb-4>
          {{ genError }}
        </n-alert>

        <div v-if="generated" grid grid-cols-1 gap-4 lg:grid-cols-2>
          <c-card min-w-0 title="Certificate Signing Request (PEM)">
            <TextareaCopyable :value="generated.csrPem" />
          </c-card>
          <c-card min-w-0 title="Private Key (PEM — Keep Secret!)">
            <TextareaCopyable :value="generated.privateKeyPem" />
          </c-card>
        </div>
      </n-tab-pane>

      <!-- DECODE CSR -->
      <n-tab-pane name="decode" tab="Decode CSR">
        <c-card mb-4>
          <c-input-text
            v-model:value="rawCsr"
            label="PEM Certificate Signing Request"
            placeholder="-----BEGIN CERTIFICATE REQUEST-----&#10;...&#10;-----END CERTIFICATE REQUEST-----"
            :validation="csrValidation"
            rows="8"
            multiline
            raw-text
            monospace
          />
        </c-card>

        <template v-if="decodedCsr">
          <c-card mb-4 title="Decoded CSR Details">
            <div mb-3 flex flex-wrap gap-2>
              <n-tag :type="decodedCsr.signatureValid ? 'success' : 'error'" size="medium" round>
                Signature: {{ decodedCsr.signatureValid ? 'Valid' : 'Invalid' }}
              </n-tag>
              <n-tag type="info" size="medium" round>
                {{ decodedCsr.keyAlgorithm }}{{ decodedCsr.keyBits ? ` ${decodedCsr.keyBits}-bit` : '' }}
              </n-tag>
              <n-tag size="medium" round>
                {{ decodedCsr.signatureAlgorithm }}
              </n-tag>
            </div>

            <div class="table-scroll">
              <n-table :single-line="false" size="small">
                <tbody>
                  <tr>
                    <td style="width: 190px; font-weight: 600;">
                      Subject
                    </td>
                    <td class="mono break-all">
                      {{ decodedCsr.subject || '—' }}
                    </td>
                  </tr>
                  <tr v-for="field in decodedCsr.subjectFields" :key="field.shortName + field.value">
                    <td style="padding-left: 24px;" op-80>
                      {{ field.shortName }} ({{ field.name }})
                    </td>
                    <td class="mono break-all">
                      {{ field.value }}
                    </td>
                  </tr>
                  <tr>
                    <td font-semibold>
                      Subject Alternative Names
                    </td>
                    <td class="mono break-all">
                      {{ decodedCsr.sans.length > 0 ? decodedCsr.sans.join(', ') : 'None' }}
                    </td>
                  </tr>
                  <tr>
                    <td font-semibold>
                      SHA-256 Fingerprint
                    </td>
                    <td class="mono break-all">
                      {{ decodedCsr.sha256Fingerprint }}
                    </td>
                  </tr>
                </tbody>
              </n-table>
            </div>
          </c-card>

          <c-card title="Public Key (PEM)">
            <TextareaCopyable :value="decodedCsr.publicKeyPem" />
          </c-card>
        </template>
      </n-tab-pane>
    </n-tabs>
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
