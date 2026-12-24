import { Terminal2 } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.curl-converter.title'),
  path: '/curl-converter',
  description: translate('tools.curl-converter.description'),
  keywords: ['curl', 'fetch', 'axios', 'python', 'requests', 'powershell', 'invoke-restmethod', 'http', 'api', 'converter'],
  component: () => import('./curl-converter.vue'),
  icon: Terminal2,
  createdAt: new Date('2026-12-23'),
});
