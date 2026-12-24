<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import {
  type JwtAlgorithm,
  type VerifiedJwtResult,
  generateRsaPemPair,
  signJwt,
  verifyJwt,
} from './jwt-generator-and-verifier.service';

const activeTab = ref<'sign' | 'verify'>('sign');

// --- Sign State ---
const algorithm = ref<JwtAlgorithm>('HS256');
const nowSec = Math.floor(Date.now() / 1000);
const payloadInput = ref(JSON.stringify({
  sub: '1234567890',
  name: 'Jane Doe',
  role: 'admin',
  iat: nowSec,
  exp: nowSec + 3600,
}, null, 2));
const hmacSecret = ref('my-super-secret-signing-key');
const rsaPrivateKey = ref('');
const rsaPublicKey = ref('');
const generatingKeys = ref(false);
const signedToken = ref('');
const signError = ref<string | null>(null);

const algOptions = [
  { label: 'HS256 (HMAC-SHA256)', value: 'HS256' },
  { label: 'HS384 (HMAC-SHA384)', value: 'HS384' },
  { label: 'HS512 (HMAC-SHA512)', value: 'HS512' },
  { label: 'RS256 (RSA-SHA256)', value: 'RS256' },
];

function applyExpiryOffset(seconds: number) {
  try {
    const obj = JSON.parse(payloadInput.value) as Record<string, unknown>;
    const now = Math.floor(Date.now() / 1000);
    obj.iat = now;
    obj.exp = now + seconds;
    payloadInput.value = JSON.stringify(obj, null, 2);
  }
  catch {
    // Ignore if JSON is currently invalid
  }
}

async function handleGenerateRsaKeys() {
  generatingKeys.value = true;
  signError.value = null;
  try {
    const pair = await generateRsaPemPair();
    rsaPrivateKey.value = pair.privateKeyPem;
    rsaPublicKey.value = pair.publicKeyPem;
  }
  catch (e: any) {
    signError.value = e?.message ?? 'Failed to generate RSA key pair.';
  }
  finally {
    generatingKeys.value = false;
  }
}

async function recomputeSignature() {
  signError.value = null;
  try {
    const payload = JSON.parse(payloadInput.value) as Record<string, unknown>;
    const key = algorithm.value === 'RS256' ? rsaPrivateKey.value : hmacSecret.value;
    if (!key.trim()) {
      signedToken.value = '';
      return;
    }
    signedToken.value = await signJwt({
      algorithm: algorithm.value,
      payload,
      secretOrPrivateKey: key,
    });
  }
  catch (e: any) {
    signedToken.value = '';
    signError.value = e?.message ?? 'Failed to sign JWT.';
  }
}

watch([algorithm, payloadInput, hmacSecret, rsaPrivateKey], () => {
  recomputeSignature();
}, { immediate: true });

// --- Verify State ---
const verifyTokenInput = ref('');
const verifyKeyInput = ref('my-super-secret-signing-key');
const verifyResult = ref<VerifiedJwtResult | null>(null);
const verifyError = ref<string | null>(null);

async function runVerify() {
  verifyError.value = null;
  if (!verifyTokenInput.value.trim()) {
    verifyResult.value = null;
    return;
  }
  try {
    verifyResult.value = await verifyJwt({
      token: verifyTokenInput.value,
      secretOrPublicKey: verifyKeyInput.value,
    });
  }
  catch (e: any) {
    verifyResult.value = null;
    verifyError.value = e?.message ?? 'Invalid JWT.';
  }
}

watch([verifyTokenInput, verifyKeyInput], () => {
  runVerify();
});

function sendToVerifier() {
  if (!signedToken.value) {
    return;
  }
  verifyTokenInput.value = signedToken.value;
  verifyKeyInput.value = algorithm.value === 'RS256' ? (rsaPublicKey.value || rsaPrivateKey.value) : hmacSecret.value;
  activeTab.value = 'verify';
}

const decodedHeaderJson = computed(() =>
  verifyResult.value ? JSON.stringify(verifyResult.value.header, null, 2) : '',
);
const decodedPayloadJson = computed(() =>
  verifyResult.value ? JSON.stringify(verifyResult.value.payload, null, 2) : '',
);
</script>

<template>
  <div class="tool-root">
    <n-tabs v-model:value="activeTab" type="segment" animated>
      <!-- SIGN TAB -->
      <n-tab-pane name="sign" tab="Generate & Sign JWT">
        <c-card mb-4>
          <div mb-3 flex flex-wrap items-center justify-between gap-3>
            <div flex items-center gap-2>
              <span text-sm>Algorithm:</span>
              <n-select v-model:value="algorithm" :options="algOptions" style="width: 210px;" size="small" />
            </div>
            <div flex flex-wrap items-center gap-2>
              <span text-xs op-70>Set exp:</span>
              <n-button size="tiny" secondary @click="applyExpiryOffset(3600)">
                +1h
              </n-button>
              <n-button size="tiny" secondary @click="applyExpiryOffset(86400)">
                +24h
              </n-button>
              <n-button size="tiny" secondary @click="applyExpiryOffset(604800)">
                +7d
              </n-button>
            </div>
          </div>

          <div grid grid-cols-1 gap-4 lg:grid-cols-2>
            <div min-w-0>
              <c-input-text
                v-model:value="payloadInput"
                label="Payload (JSON)"
                rows="10"

                monospace raw-text multiline
              />
            </div>

            <div min-w-0 flex flex-col gap-3>
              <template v-if="algorithm !== 'RS256'">
                <c-input-text
                  v-model:value="hmacSecret"
                  label="HMAC Secret"
                  placeholder="Enter shared secret..."
                  monospace
                />
              </template>
              <template v-else>
                <div flex items-center justify-between>
                  <span text-sm font-semibold>RSA Private Key (PEM)</span>
                  <n-button
                    size="tiny"
                    type="primary"
                    :loading="generatingKeys"
                    data-test-id="gen-rsa-btn"
                    @click="handleGenerateRsaKeys"
                  >
                    Generate 2048-bit Key Pair
                  </n-button>
                </div>
                <c-input-text
                  v-model:value="rsaPrivateKey"
                  placeholder="-----BEGIN RSA PRIVATE KEY-----..."
                  rows="6"
                  multiline
                  raw-text
                  monospace
                />
                <c-input-text
                  v-if="rsaPublicKey"
                  v-model:value="rsaPublicKey"
                  label="Generated Public Key (PEM)"
                  rows="4"
                  multiline
                  raw-text
                  monospace
                />
              </template>
            </div>
          </div>
        </c-card>

        <n-alert v-if="signError" type="error" mb-4>
          {{ signError }}
        </n-alert>

        <c-card v-if="signedToken" title="Signed JWT">
          <div mb-3>
            <TextareaCopyable :value="signedToken" data-test-id="signed-jwt" />
          </div>
          <n-button secondary size="small" data-test-id="verify-signed-btn" @click="sendToVerifier">
            Verify this JWT
          </n-button>
        </c-card>
      </n-tab-pane>

      <!-- VERIFY TAB -->
      <n-tab-pane name="verify" tab="Verify JWT">
        <c-card mb-4>
          <c-input-text
            v-model:value="verifyTokenInput"
            label="JWT Token"
            placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
            rows="4"
            multiline
            raw-text
            monospace
            mb-3
          />
          <c-input-text
            v-model:value="verifyKeyInput"
            label="Secret (for HS256/384/512) or RSA Public Key PEM (for RS256)"
            placeholder="Enter secret or -----BEGIN PUBLIC KEY-----..."
            rows="4"
            multiline
            raw-text
            monospace
          />
        </c-card>

        <n-alert v-if="verifyError" type="error" mb-4>
          {{ verifyError }}
        </n-alert>

        <template v-if="verifyResult">
          <c-card mb-4 title="Verification Status">
            <div mb-3 flex flex-wrap gap-2>
              <n-tag
                :type="verifyResult.signatureValid ? 'success' : 'error'"
                size="large"
                round
                data-test-id="jwt-sig-status"
              >
                Signature: {{ verifyResult.signatureValid ? 'Valid' : 'Invalid' }}
              </n-tag>
              <n-tag type="info" size="large" round>
                Alg: {{ verifyResult.algorithm }}
              </n-tag>
              <n-tag
                :type="verifyResult.timingStatus === 'expired' ? 'error' : verifyResult.timingStatus === 'active' ? 'success' : 'warning'"
                size="large"
                round
              >
                {{ verifyResult.timingStatus }}
              </n-tag>
            </div>
            <n-alert :type="verifyResult.timingStatus === 'expired' ? 'warning' : 'info'">
              {{ verifyResult.timingMessage }}
            </n-alert>
          </c-card>

          <div grid grid-cols-1 gap-4 lg:grid-cols-2>
            <c-card min-w-0 title="Header">
              <TextareaCopyable :value="decodedHeaderJson" language="json" />
            </c-card>
            <c-card min-w-0 title="Payload">
              <TextareaCopyable :value="decodedPayloadJson" language="json" />
            </c-card>
          </div>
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
</style>
