import { Key } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.jwt-generator-and-verifier.title'),
  path: '/jwt-generator-and-verifier',
  description: translate('tools.jwt-generator-and-verifier.description'),
  keywords: ['jwt', 'json', 'web', 'token', 'sign', 'verify', 'hs256', 'hs384', 'hs512', 'rs256', 'hmac', 'auth'],
  component: () => import('./jwt-generator-and-verifier.vue'),
  icon: Key,
  createdAt: new Date('2026-12-23'),
});
