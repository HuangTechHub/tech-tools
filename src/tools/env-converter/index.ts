import { FileCode } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.env-converter.title'),
  path: '/env-converter',
  description: translate('tools.env-converter.description'),
  keywords: ['env', 'dotenv', 'json', 'yaml', 'docker', 'compose', 'environment', 'variables', 'secrets', 'converter'],
  component: () => import('./env-converter.vue'),
  icon: FileCode,
  createdAt: new Date('2026-12-23'),
});
