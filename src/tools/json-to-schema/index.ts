import { Braces } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.json-to-schema.title'),
  path: '/json-to-schema',
  description: translate('tools.json-to-schema.description'),
  keywords: ['json', 'typescript', 'interface', 'zod', 'json-schema', 'schema', 'types', 'generator', 'validation'],
  component: () => import('./json-to-schema.vue'),
  icon: Braces,
  createdAt: new Date('2026-12-23'),
});
