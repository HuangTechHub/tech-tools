import { Database } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.data-transfer-calculator.title'),
  path: '/data-transfer-calculator',
  description: translate('tools.data-transfer-calculator.description'),
  keywords: ['data', 'storage', 'bytes', 'kb', 'kib', 'mb', 'mib', 'gb', 'gib', 'tb', 'bandwidth', 'transfer', 'eta', 'download'],
  component: () => import('./data-transfer-calculator.vue'),
  icon: Database,
  createdAt: new Date('2026-12-23'),
});
