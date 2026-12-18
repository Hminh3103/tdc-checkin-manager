// Unit test quy tac danh hieu & bo tieu chi
import { describe, expect, it } from '@jest/globals';
import { assertCriterionFlags, assertPermutation, assertTitleDates, criterionKind } from './honor-title-rules';

const code = (fn: () => void) => {
  try {
    fn();
    return null;
  } catch (e: any) {
    return e.getResponse().code;
  }
};

describe('honor-title-rules', () => {
  it('phan loai tieu chi', () => {
    expect(criterionKind({ isRequired: true, isHard: true })).toBe('HARD');
    expect(criterionKind({ isRequired: true, isHard: false })).toBe('REQUIRED');
    expect(criterionKind({ isRequired: false, isHard: false })).toBe('ENCOURAGED');
  });

  it('tieu chi cung phai bat buoc', () => {
    expect(code(() => assertCriterionFlags({ isRequired: false, isHard: true }))).toBe('INVALID_CRITERION');
    expect(code(() => assertCriterionFlags({ isRequired: true, isHard: true }))).toBeNull();
    expect(code(() => assertCriterionFlags({ isRequired: false, isHard: false }))).toBeNull();
  });

  it('thu tu moc thoi gian', () => {
    const d = (s: string) => new Date(s);
    const none = { submissionOpenAt: null, submissionCloseAt: null, reviewCloseAt: null };
    expect(code(() => assertTitleDates(none))).toBeNull();
    expect(code(() => assertTitleDates({ ...none, submissionOpenAt: d('2026-03-02'), submissionCloseAt: d('2026-03-01') }))).toBe('INVALID_DATES');
    expect(code(() => assertTitleDates({ ...none, submissionCloseAt: d('2026-03-05'), reviewCloseAt: d('2026-03-04') }))).toBe('INVALID_DATES');
    expect(code(() => assertTitleDates({ ...none, submissionOpenAt: d('2026-03-05'), reviewCloseAt: d('2026-03-04') }))).toBe('INVALID_DATES');
    expect(
      code(() => assertTitleDates({ submissionOpenAt: d('2026-03-01'), submissionCloseAt: d('2026-03-10'), reviewCloseAt: d('2026-03-20') })),
    ).toBeNull();
  });

  it('hoan vi day du', () => {
    expect(code(() => assertPermutation(['a', 'b', 'c'], ['c', 'a', 'b']))).toBeNull();
    expect(code(() => assertPermutation(['a', 'b', 'c'], ['a', 'b']))).toBe('INVALID_ORDER');
    expect(code(() => assertPermutation(['a', 'b'], ['a', 'a']))).toBe('INVALID_ORDER');
    expect(code(() => assertPermutation(['a', 'b'], ['a', 'b', 'x']))).toBe('INVALID_ORDER');
    expect(code(() => assertPermutation([], []))).toBeNull();
  });
});
