import { FileSearch } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.jsonpath-tester.title'),
  path: '/jsonpath-tester',
  description: translate('tools.jsonpath-tester.description'),
  keywords: ['jsonpath', 'json', 'query', 'filter', 'tester', 'jq', 'extract', 'path'],
  component: () => import('./jsonpath-tester.vue'),
  icon: FileSearch,
  createdAt: new Date('2026-12-23'),
});
