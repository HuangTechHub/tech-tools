<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  analyzeIpv6Subnet,
  splitIpv6Subnet,
} from './ipv6-subnet-calculator.service';
import { useValidation } from '@/composable/validation';
import { isNotThrowing } from '@/utils/boolean';
import { withDefaultOnError } from '@/utils/defaults';

const ipv6Input = ref('2001:0db8:0000:0042:0000:8a2e:0370:7334/64');
const splitPrefix = ref(68);

const presets = [
  { label: 'Documentation /64', value: '2001:0db8:0000:0042:0000:8a2e:0370:7334/64' },
  { label: 'ULA /48', value: 'fd12:3456:789a::1/48' },
  { label: 'Link-Local /64', value: 'fe80::1/64' },
  { label: 'IPv4-Mapped /96', value: '::ffff:192.0.2.128/96' },
];

const validation = useValidation({
  source: ipv6Input,
  rules: [
    {
      validator: value => value.trim().length > 0 && isNotThrowing(() => analyzeIpv6Subnet(value)),
      message: 'Invalid IPv6 address or CIDR notation (e.g. 2001:db8::1/64).',
    },
  ],
});

const subnetInfo = computed(() =>
  withDefaultOnError(() => analyzeIpv6Subnet(ipv6Input.value), null),
);

const detailRows = computed(() => {
  const s = subnetInfo.value;
  if (!s) {
    return [];
  }
  const rows = [
    { label: 'Compressed (RFC 5952)', value: s.compressed },
    { label: 'Expanded (Full)', value: s.expanded },
    { label: 'Network Prefix', value: s.networkCompressed },
    { label: 'Network (Expanded)', value: s.networkExpanded },
    { label: 'First Address', value: s.firstAddress },
    { label: 'Last Address', value: s.lastAddress },
    { label: 'Subnet Mask', value: s.subnetMask },
    { label: 'Total Addresses', value: `${s.totalAddresses} (${s.totalAddressesPower})` },
    { label: 'Address Type / Scope', value: s.addressType },
    { label: 'Reverse DNS (PTR)', value: s.reverseDns },
    { label: 'Decimal (128-bit)', value: s.decimalValue },
  ];
  if (s.ipv4Mapped) {
    rows.splice(2, 0, { label: 'Embedded IPv4', value: s.ipv4Mapped });
  }
  return rows;
});

const canSplit = computed(() => subnetInfo.value !== null && subnetInfo.value.prefixLength < 128);

const splitResult = computed(() => {
  if (!subnetInfo.value || !canSplit.value) {
    return null;
  }
  const target = Math.max(subnetInfo.value.prefixLength + 1, Math.min(128, splitPrefix.value));
  return withDefaultOnError(() => splitIpv6Subnet(ipv6Input.value, target, 16), null);
});
</script>

<template>
  <div class="tool-root">
    <c-card mb-4>
      <div mb-2 flex flex-wrap items-center justify-between gap-2>
        <span text-sm font-semibold>IPv6 Address or CIDR</span>
        <div flex flex-wrap gap-2>
          <n-button
            v-for="preset in presets"
            :key="preset.label"
            size="tiny"
            secondary
            @click="ipv6Input = preset.value"
          >
            {{ preset.label }}
          </n-button>
        </div>
      </div>

      <c-input-text
        v-model:value="ipv6Input"
        placeholder="2001:db8::1/64"
        :validation="validation"
        monospace
      />
    </c-card>

    <template v-if="subnetInfo">
      <c-card mb-4 title="IPv6 Breakdown & Compression">
        <div class="table-scroll">
          <n-table :single-line="false" size="small">
            <tbody>
              <tr v-for="row in detailRows" :key="row.label">
                <td style="width: 210px; font-weight: 600;">
                  {{ row.label }}
                </td>
                <td class="mono break-all">
                  <SpanCopyable :value="row.value" />
                </td>
              </tr>
            </tbody>
          </n-table>
        </div>
      </c-card>

      <c-card v-if="canSplit" title="Subnet Splitter">
        <div mb-3 flex flex-wrap items-center gap-3>
          <span text-sm>Split <code>/{{ subnetInfo.prefixLength }}</code> into prefix:</span>
          <n-input-number
            v-model:value="splitPrefix"
            :min="subnetInfo.prefixLength + 1"
            :max="128"
            size="small"
            style="width: 110px;"
          />
          <n-tag v-if="splitResult" type="info" size="small">
            Total child subnets: {{ splitResult.totalSubnets }} (showing first {{ splitResult.subnets.length }})
          </n-tag>
        </div>

        <div v-if="splitResult" class="table-scroll">
          <n-table :single-line="false" size="small">
            <thead>
              <tr>
                <th style="width: 60px;">
                  #
                </th>
                <th>Subnet CIDR</th>
                <th>Address Range</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="sub in splitResult.subnets" :key="sub.index">
                <td>{{ sub.index }}</td>
                <td class="mono">
                  <SpanCopyable :value="sub.cidr" />
                </td>
                <td class="mono break-all">
                  {{ sub.range }}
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
  flex: 1 1 860px !important;
  max-width: min(960px, 100%);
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
