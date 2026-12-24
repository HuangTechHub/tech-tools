<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  SAMPLE_DOCKER_COMPOSE,
  convertComposeToDockerRun,
} from './docker-compose-to-docker-run.service';

const rawCompose = ref(SAMPLE_DOCKER_COMPOSE);
const multiline = ref(true);
const detached = ref(true);

const state = computed(() => {
  if (!rawCompose.value.trim()) {
    return { services: [], error: null as string | null };
  }
  try {
    return {
      services: convertComposeToDockerRun(rawCompose.value, {
        multiline: multiline.value,
        detached: detached.value,
      }),
      error: null as string | null,
    };
  }
  catch (e: any) {
    return { services: [], error: e?.message ?? 'Invalid Docker Compose YAML.' };
  }
});
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-3 flex flex-wrap items-center justify-between gap-3>
        <div flex flex-wrap items-center gap-4>
          <n-checkbox v-model:checked="multiline">
            Multi-line format (<code>\</code>)
          </n-checkbox>
          <n-checkbox v-model:checked="detached">
            Detached mode (<code>-d</code>)
          </n-checkbox>
        </div>
        <div flex gap-2>
          <n-button size="tiny" secondary @click="rawCompose = SAMPLE_DOCKER_COMPOSE">
            Sample
          </n-button>
          <n-button size="tiny" secondary @click="rawCompose = ''">
            Clear
          </n-button>
        </div>
      </div>

      <c-input-text
        v-model:value="rawCompose"
        label="docker-compose.yml"
        placeholder="Paste your docker-compose.yml here..."
        rows="12"
        multiline
        raw-text
        monospace
      />
    </c-card>

    <n-alert v-if="state.error" type="error" mb-4>
      {{ state.error }}
    </n-alert>

    <div flex flex-col gap-4>
      <c-card
        v-for="svc in state.services"
        :key="svc.serviceName"
        :title="`Service: ${svc.serviceName}`"
      >
        <TextareaCopyable :value="svc.command" mb-2 />
        <div v-if="svc.notes.length > 0" flex flex-col gap-2>
          <n-alert v-for="(note, idx) in svc.notes" :key="idx" type="info">
            {{ note }}
          </n-alert>
        </div>
      </c-card>
    </div>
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
