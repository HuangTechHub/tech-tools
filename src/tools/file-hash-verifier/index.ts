import { FileCheck } from '@vicons/tabler';
import { defineTool } from '../tool';
import { translate } from '@/plugins/i18n.plugin';

export const tool = defineTool({
  name: translate('tools.file-hash-verifier.title'),
  path: '/file-hash-verifier',
  description: translate('tools.file-hash-verifier.description'),
  keywords: ['file', 'hash', 'checksum', 'verify', 'md5', 'sha1', 'sha256', 'sha512', 'integrity', 'digest'],
  component: () => import('./file-hash-verifier.vue'),
  icon: FileCheck,
  createdAt: new Date('2026-12-23'),
});
