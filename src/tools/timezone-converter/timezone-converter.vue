<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  DEFAULT_WORLD_TIMEZONES,
  convertAcrossTimeZones,
  dateToWallClockInput,
  getLocalTimeZone,
  getSupportedTimeZones,
  wallClockToDate,
} from './timezone-converter.service';

const allTimeZones = getSupportedTimeZones();
const timeZoneOptions = allTimeZones.map(tz => ({ label: tz, value: tz }));

const localTz = getLocalTimeZone();
const sourceTimeZone = ref(allTimeZones.includes(localTz) ? localTz : 'UTC');
const wallClock = ref(dateToWallClockInput(new Date(), sourceTimeZone.value));
const use24Hour = ref(true);

const selectedTargets = ref<string[]>(
  Array.from(new Set([sourceTimeZone.value, ...DEFAULT_WORLD_TIMEZONES])),
);
const zoneToAdd = ref<string | null>(null);

const currentDateState = computed(() => {
  try {
    return { date: wallClockToDate(wallClock.value, sourceTimeZone.value), error: null as string | null };
  }
  catch (e: any) {
    return { date: null, error: e?.message ?? 'Invalid date/time.' };
  }
});

const rows = computed(() => {
  if (!currentDateState.value.date) {
    return [];
  }
  return convertAcrossTimeZones(
    currentDateState.value.date,
    sourceTimeZone.value,
    selectedTargets.value,
    use24Hour.value,
  );
});

const isoUtc = computed(() => currentDateState.value.date?.toISOString() ?? '');
const unixSeconds = computed(() =>
  currentDateState.value.date ? String(Math.floor(currentDateState.value.date.getTime() / 1000)) : '',
);
const discordTag = computed(() => (unixSeconds.value ? `<t:${unixSeconds.value}:F>` : ''));

function setNow() {
  wallClock.value = dateToWallClockInput(new Date(), sourceTimeZone.value);
}

function shiftHours(delta: number) {
  if (!currentDateState.value.date) {
    return;
  }
  const shifted = new Date(currentDateState.value.date.getTime() + delta * 3600_000);
  wallClock.value = dateToWallClockInput(shifted, sourceTimeZone.value);
}

function addZone(tz: string | null) {
  if (tz && !selectedTargets.value.includes(tz)) {
    selectedTargets.value.push(tz);
  }
  zoneToAdd.value = null;
}

function removeZone(tz: string) {
  selectedTargets.value = selectedTargets.value.filter(z => z !== tz);
}

function periodTagType(period: 'business' | 'shoulder' | 'night'): 'success' | 'warning' | 'error' {
  if (period === 'business') {
    return 'success';
  }
  if (period === 'shoulder') {
    return 'warning';
  }
  return 'error';
}
</script>

<template>
  <div class="tool-root">
    <c-card mb-4 title="Source Date & Timezone">
      <div grid grid-cols-1 mb-3 gap-3 md:grid-cols-2>
        <div>
          <div mb-1 text-sm font-semibold>
            Source Timezone
          </div>
          <n-select
            v-model:value="sourceTimeZone"
            :options="timeZoneOptions"
            filterable
          />
        </div>

        <div>
          <div mb-1 text-sm font-semibold>
            Date & Time (YYYY-MM-DDTHH:mm)
          </div>
          <div flex gap-2>
            <input
              v-model="wallClock"
              type="datetime-local"
              class="native-dt-input"
              data-test-id="datetime-input"
            >
          </div>
        </div>
      </div>

      <div flex flex-wrap items-center justify-between gap-3>
        <div flex flex-wrap gap-2>
          <n-button size="small" type="primary" data-test-id="set-now-btn" @click="setNow">
            Now
          </n-button>
          <n-button size="small" secondary @click="shiftHours(-1)">
            -1h
          </n-button>
          <n-button size="small" secondary @click="shiftHours(1)">
            +1h
          </n-button>
          <n-button size="small" secondary @click="shiftHours(24)">
            +1 day
          </n-button>
        </div>

        <n-switch v-model:value="use24Hour">
          <template #checked>
            24-hour
          </template>
          <template #unchecked>
            12-hour
          </template>
        </n-switch>
      </div>
    </c-card>

    <n-alert v-if="currentDateState.error" type="error" mb-4>
      {{ currentDateState.error }}
    </n-alert>

    <template v-if="currentDateState.date">
      <c-card mb-4 title="Meeting Time Comparison">
        <div mb-3 flex flex-wrap items-center gap-2>
          <n-select
            v-model:value="zoneToAdd"
            :options="timeZoneOptions"
            filterable
            placeholder="Add IANA timezone (e.g. Asia/Kolkata, Europe/Paris)..."
            style="flex: 1; min-width: 240px;"
            @update:value="addZone"
          />
        </div>

        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <thead>
              <tr>
                <th>Timezone</th>
                <th>Local Date</th>
                <th>Local Time</th>
                <th>UTC Offset</th>
                <th>Diff</th>
                <th>Status</th>
                <th style="width: 60px;" />
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in rows" :key="row.timeZone">
                <td class="mono" font-semibold>
                  {{ row.timeZone }}
                </td>
                <td>{{ row.dateLabel }}</td>
                <td class="mono" font-semibold>
                  {{ row.timeLabel }}
                </td>
                <td class="mono">
                  {{ row.utcOffsetLabel }}
                </td>
                <td class="mono">
                  {{ row.relativeOffsetLabel }}
                </td>
                <td>
                  <n-tag :type="periodTagType(row.period)" size="small">
                    {{ row.periodLabel }}
                  </n-tag>
                </td>
                <td>
                  <n-button
                    v-if="rows.length > 1"
                    size="tiny"
                    quaternary
                    @click="removeZone(row.timeZone)"
                  >
                    ×
                  </n-button>
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>

      <c-card title="Shareable Timestamps">
        <div grid grid-cols-1 gap-3 md:grid-cols-3>
          <div>
            <div mb-1 text-xs op-70>
              ISO 8601 (UTC)
            </div>
            <InputCopyable :value="isoUtc" monospace readonly />
          </div>
          <div>
            <div mb-1 text-xs op-70>
              Unix Timestamp (seconds)
            </div>
            <InputCopyable :value="unixSeconds" monospace readonly />
          </div>
          <div>
            <div mb-1 text-xs op-70>
              Discord Dynamic Tag
            </div>
            <InputCopyable :value="discordTag" monospace readonly />
          </div>
        </div>
      </c-card>
    </template>
  </div>
</template>

<style lang="less" scoped>
.tool-root {
  flex: 1 1 920px !important;
  max-width: min(1040px, 100%);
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

.native-dt-input {
  width: 100%;
  height: 34px;
  padding: 0 10px;
  border-radius: 3px;
  border: 1px solid rgba(128, 128, 128, 0.35);
  background: transparent;
  color: inherit;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
</style>
