import { MailOpened } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.email-header-analyzer.title'),
  path: '/email-header-analyzer',
  description: translate('tools.email-header-analyzer.description'),
  keywords: ['email', 'header', 'smtp', 'received', 'hops', 'spf', 'dkim', 'dmarc', 'phishing', 'analyzer', 'delay'],
  component: () => import('./email-header-analyzer.vue'),
  icon: MailOpened,
  createdAt: new Date('2026-12-23'),
});
