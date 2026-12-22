import { ShieldCheck } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.spf-dkim-dmarc-analyzer.title'),
  path: '/spf-dkim-dmarc-analyzer',
  description: translate('tools.spf-dkim-dmarc-analyzer.description'),
  keywords: ['spf', 'dkim', 'dmarc', 'email', 'dns', 'security', 'txt', 'auth', 'spoofing', 'analyzer', 'builder'],
  component: () => import('./spf-dkim-dmarc-analyzer.vue'),
  icon: ShieldCheck,
  createdAt: new Date('2026-12-22'),
});
