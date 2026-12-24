import { FileCertificate } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.csr-generator-and-decoder.title'),
  path: '/csr-generator-and-decoder',
  description: translate('tools.csr-generator-and-decoder.description'),
  keywords: ['csr', 'certificate', 'signing', 'request', 'ssl', 'tls', 'x509', 'pem', 'rsa', 'san', 'decoder', 'generator'],
  component: () => import('./csr-generator-and-decoder.vue'),
  icon: FileCertificate,
  createdAt: new Date('2026-12-23'),
});
