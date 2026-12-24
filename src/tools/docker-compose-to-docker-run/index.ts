import { BrandDocker } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.docker-compose-to-docker-run.title'),
  path: '/docker-compose-to-docker-run',
  description: translate('tools.docker-compose-to-docker-run.description'),
  keywords: ['docker', 'compose', 'docker-run', 'yaml', 'container', 'cli', 'converter', 'devops'],
  component: () => import('./docker-compose-to-docker-run.vue'),
  icon: BrandDocker,
  createdAt: new Date('2026-12-23'),
});
