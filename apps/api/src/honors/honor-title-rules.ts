// Quy tac thuan cho danh hieu & bo tieu chi (CN 2.1): de doi, co unit test rieng
import { Err } from '../common/errors';

export type HonorCriterionKind = 'HARD' | 'REQUIRED' | 'ENCOURAGED';

// [NV] tieu chi cung (truot la khong dat) luon la tieu chi bat buoc; khuyen khich = khong bat buoc
export function criterionKind(c: { isRequired: boolean; isHard: boolean }): HonorCriterionKind {
  if (c.isHard) return 'HARD';
  return c.isRequired ? 'REQUIRED' : 'ENCOURAGED';
}

export function assertCriterionFlags(c: { isRequired: boolean; isHard: boolean }): void {
  if (c.isHard && !c.isRequired) {
    throw Err.bad('INVALID_CRITERION', 'Tiêu chí cứng phải là tiêu chí bắt buộc.');
  }
}

// [NV] mo nhan ho so <= dong nhan ho so <= het han xet duyet (bo qua moc chua dat)
export function assertTitleDates(d: {
  submissionOpenAt: Date | null;
  submissionCloseAt: Date | null;
  reviewCloseAt: Date | null;
}): void {
  const { submissionOpenAt: open, submissionCloseAt: close, reviewCloseAt: review } = d;
  if (open && close && open.getTime() > close.getTime()) {
    throw Err.bad('INVALID_DATES', 'Thời gian mở nhận hồ sơ phải trước thời gian đóng.');
  }
  const last = close ?? open;
  if (last && review && last.getTime() > review.getTime()) {
    throw Err.bad('INVALID_DATES', 'Hạn xét duyệt phải sau thời gian nhận hồ sơ.');
  }
}

// [NV] doi thu tu: danh sach gui len phai la hoan vi day du cua tieu chi hien co (khong thieu, khong trung, khong la)
export function assertPermutation(current: string[], wanted: string[]): void {
  const cur = new Set(current);
  const seen = new Set<string>();
  for (const id of wanted) {
    if (!cur.has(id) || seen.has(id)) {
      throw Err.bad('INVALID_ORDER', 'Danh sách thứ tự phải gồm đúng và đủ các tiêu chí của danh hiệu.');
    }
    seen.add(id);
  }
  if (seen.size !== cur.size) {
    throw Err.bad('INVALID_ORDER', 'Danh sách thứ tự phải gồm đúng và đủ các tiêu chí của danh hiệu.');
  }
}
