import { describe, expect, it } from 'vitest';
import {
  SAMPLE_JSON_FOR_SCHEMA,
  convertJsonToSchema,
} from './json-to-schema.service';

describe('json-to-schema', () => {
  it('generates TypeScript interfaces with merged optional array properties', () => {
    const ts = convertJsonToSchema(SAMPLE_JSON_FOR_SCHEMA, 'typescript', { rootName: 'AppConfig' });
    expect(ts).toContain('export interface AppConfig');
    expect(ts).toContain('authRequired?: boolean;');
    expect(ts).toContain('nickname: null;');
    expect(ts).toContain('tags: string[];');
  });

  it('generates Zod schemas with format validators and optional fields', () => {
    const zod = convertJsonToSchema(SAMPLE_JSON_FOR_SCHEMA, 'zod', { rootName: 'AppConfig' });
    expect(zod).toContain('z.string().uuid()');
    expect(zod).toContain('z.string().url()');
    expect(zod).toContain('z.string().email()');
    expect(zod).toContain('z.boolean().optional()');
    expect(zod).toContain('export type AppConfig = z.infer<typeof AppConfigSchema>;');
  });

  it('generates valid Draft 2020-12 JSON Schema', () => {
    const raw = convertJsonToSchema(SAMPLE_JSON_FOR_SCHEMA, 'json-schema', { rootName: 'AppConfig' });
    const schema = JSON.parse(raw);
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.title).toBe('AppConfig');
    expect(schema.properties.id).toEqual({ type: 'string', format: 'uuid' });
    expect(schema.properties.endpoints.items.required).toEqual(['path', 'status']);
  });
});
