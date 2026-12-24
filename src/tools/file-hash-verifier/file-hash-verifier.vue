<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  type FileHashes,
  type HashAlgorithm,
  computeHashesFromBuffer,
  formatFileSize,
  verifyChecksum,
} from './file-hash-verifier.service';

const selectedFile = ref<File | null>(null);
const hashing = ref(false);
const hashError = ref<string | null>(null);
const hashes = ref<FileHashes | null>(null);
const uppercase = ref(false);
const expectedChecksum = ref('');
const durationMs = ref<number | null>(null);

const algorithms: HashAlgorithm[] = ['MD5', 'SHA-1', 'SHA-256', 'SHA-512'];

async function onFileUpload(file: File) {
  selectedFile.value = file;
  hashing.value = true;
  hashError.value = null;
  hashes.value = null;
  durationMs.value = null;
  const start = performance.now();
  try {
    const buffer = await file.arrayBuffer();
    hashes.value = await computeHashesFromBuffer(buffer);
    durationMs.value = Math.round(performance.now() - start);
  }
  catch (e: any) {
    hashError.value = e?.message ?? 'Failed to hash file.';
  }
  finally {
    hashing.value = false;
  }
}

function formatHash(value: string): string {
  return uppercase.value ? value.toUpperCase() : value.toLowerCase();
}

const verification = computed(() => verifyChecksum(hashes.value, expectedChecksum.value));

const checksumSummary = computed(() => {
  if (!hashes.value || !selectedFile.value) {
    return '';
  }
  return algorithms
    .map(algo => `${algo}: ${formatHash(hashes.value![algo])}`)
    .join('\n');
});
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <c-file-upload
        title="Drag and drop a file here to compute its checksums (100% local in your browser)"
        @file-upload="onFileUpload"
      />

      <div v-if="selectedFile" mt-4 flex flex-wrap items-center justify-between gap-2>
        <div flex flex-wrap items-center gap-2>
          <n-tag type="info" size="medium">
            {{ selectedFile.name }}
          </n-tag>
          <n-tag size="small">
            {{ formatFileSize(selectedFile.size) }}
          </n-tag>
          <n-tag v-if="selectedFile.type" size="small">
            {{ selectedFile.type }}
          </n-tag>
          <span v-if="durationMs !== null" text-xs op-70>
            Computed in {{ durationMs }} ms
          </span>
        </div>

        <n-switch v-model:value="uppercase">
          <template #checked>
            UPPERCASE
          </template>
          <template #unchecked>
            lowercase
          </template>
        </n-switch>
      </div>
    </c-card>

    <n-alert v-if="hashError" type="error" mb-4>
      {{ hashError }}
    </n-alert>

    <c-card v-if="hashing" mb-4>
      <div flex items-center justify-center gap-3 py-4>
        <n-spin size="small" />
        <span>Calculating MD5, SHA-1, SHA-256, and SHA-512...</span>
      </div>
    </c-card>

    <template v-if="hashes">
      <c-card mb-4 title="Computed Hashes">
        <div flex flex-col gap-3>
          <div v-for="algo in algorithms" :key="algo">
            <div mb-1 flex items-center gap-2>
              <span text-sm font-semibold>{{ algo }}</span>
              <n-tag
                v-if="verification.status === 'match' && verification.matchedAlgorithm === algo"
                type="success"
                size="tiny"
              >
                MATCH
              </n-tag>
            </div>
            <InputCopyable :value="formatHash(hashes[algo])" monospace readonly />
          </div>
        </div>
      </c-card>

      <c-card mb-4 title="Verify Against Expected Checksum">
        <c-input-text
          v-model:value="expectedChecksum"
          label="Expected hash (supports plain hex or sha256sum output)"
          placeholder="Paste expected MD5, SHA-1, SHA-256, or SHA-512 checksum..."
          monospace
          mb-3
        />

        <n-alert
          v-if="verification.status === 'match'"
          type="success"
          data-test-id="checksum-match"
        >
          Verified! File matches the expected <strong>{{ verification.matchedAlgorithm }}</strong> checksum.
        </n-alert>
        <n-alert
          v-else-if="verification.status === 'mismatch'"
          type="error"
          data-test-id="checksum-mismatch"
        >
          Mismatch! The expected checksum does not match any computed hash (MD5, SHA-1, SHA-256, or SHA-512).
        </n-alert>
      </c-card>

      <c-card title="All Checksums">
        <TextareaCopyable :value="checksumSummary" />
      </c-card>
    </template>
  </div>
</template>

<style lang="less" scoped>
.tool-root {
  flex: 1 1 760px !important;
  max-width: min(860px, 100%);
  width: 100%;
  min-width: 0;
  overflow-x: hidden;
}
</style>
