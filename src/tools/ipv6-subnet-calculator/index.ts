import { Router } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.ipv6-subnet-calculator.title'),
  path: '/ipv6-subnet-calculator',
  description: translate('tools.ipv6-subnet-calculator.description'),
  keywords: ['ipv6', 'subnet', 'cidr', 'compress', 'expand', 'network', 'prefix', 'calculator', 'arpa', 'split'],
  component: () => import('./ipv6-subnet-calculator.vue'),
  icon: Router,
  createdAt: new Date('2026-12-23'),
});
