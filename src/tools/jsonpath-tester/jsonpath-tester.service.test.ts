import { describe, expect, it } from 'vitest';
import {
  SAMPLE_JSONPATH_DATA,
  evaluateJsonPath,
} from './jsonpath-tester.service';

describe('jsonpath-tester', () => {
  it('evaluates wildcards, recursive descent, slices, and negative indices', () => {
    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[*].author').values).toEqual([
      'Nigel Rees',
      'Evelyn Waugh',
      'Herman Melville',
      'J. R. R. Tolkien',
    ]);

    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$..price').values).toEqual([
      8.95,
      12.99,
      8.99,
      22.99,
      19.95,
    ]);

    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[-1].title').values).toEqual([
      'The Lord of the Rings',
    ]);

    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[0:2].title').values).toEqual([
      'Sayings of the Century',
      'Sword of Honour',
    ]);
  });

  it('evaluates filter expressions with comparisons and existence checks', () => {
    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[?(@.price < 10)].title').values).toEqual([
      'Sayings of the Century',
      'Moby Dick',
    ]);

    expect(evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[?(@.isbn)].title').values).toEqual([
      'Moby Dick',
      'The Lord of the Rings',
    ]);

    expect(
      evaluateJsonPath(SAMPLE_JSONPATH_DATA, '$.store.book[?(@.category == \'fiction\' && @.price > 10)].author').values,
    ).toEqual(['Evelyn Waugh', 'J. R. R. Tolkien']);
  });
});
