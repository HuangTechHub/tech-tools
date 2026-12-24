import { World } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.timezone-converter.title'),
  path: '/timezone-converter',
  description: translate('tools.timezone-converter.description'),
  keywords: ['timezone', 'time', 'world', 'clock', 'meeting', 'utc', 'iana', 'converter', 'dst', 'schedule'],
  component: () => import('./timezone-converter.vue'),
  icon: World,
  createdAt: new Date('2026-12-23'),
});
