import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HonorCriterion, HonorTitleDetail } from './api';

const Y1 = { id: 'y1', name: '2025–2026', startDate: '2025-09-01', endDate: '2026-08-31', planDeadline: null, reportDeadline: null, locked: true, lockedAt: '2026-09-01T00:00:00Z' };
const Y2 = { id: 'y2', name: '2026–2027', startDate: '2026-09-01', endDate: '2027-08-31', planDeadline: null, reportDeadline: null, locked: false, lockedAt: null };

const crit = (id: string, name: string, o: Partial<HonorCriterion> = {}): HonorCriterion => ({
  id, sortOrder: 1, name, description: null, isRequired: true, isHard: false, kind: 'REQUIRED', maxFiles: 1, ...o,
});
let title: HonorTitleDetail;
const calls: unknown[][] = [];
let fail: { method: string; error: Error } | null = null;

vi.mock('./api', async (orig) => {
  const real = await orig<typeof import('./api')>();
  return {
    ...real,
    api: async (method: string, path: string, body?: unknown) => {
      calls.push(body === undefined ? [method, path] : [method, path, body]);
      if (fail && fail.method === method) throw fail.error;
      if (path === '/admin/academic-years') return [Y2, Y1];
      if (method === 'GET' && path.startsWith('/admin/honors/titles?')) {
        return path.includes('y2') ? [{ ...title, open: false }] : [];
      }
      if (method === 'GET' && path === `/admin/honors/titles/${title.id}`) return title;
      if (method === 'PUT' && path.endsWith('/criteria/order')) {
        const ids = (body as { criterionIds: string[] }).criterionIds;
        title = { ...title, criteria: ids.map((id) => title.criteria.find((c) => c.id === id)!) };
        return title;
      }
      if (method === 'POST' && path.endsWith('/criteria')) {
        const b = body as Partial<HonorCriterion> & { name: string };
        const kind = b.isHard ? 'HARD' : b.isRequired ? 'REQUIRED' : 'ENCOURAGED';
        title = { ...title, criteria: [...title.criteria, crit('c-new', b.name, { ...b, kind })] };
        return title;
      }
      if (method === 'POST' && /\/(lock|unlock)$/.test(path)) {
        title = { ...title, locked: path.endsWith('/lock'), lockedAt: path.endsWith('/lock') ? '2026-12-18T03:00:00Z' : null };
        return title;
      }
      if (method === 'POST' && path === '/admin/honors/titles') return { ...title, id: 't-new', ...(body as object), criteria: [] };
      if (method === 'POST' && path === '/admin/honors/titles/copy') {
        return { created: [title], skipped: [{ sourceTitleId: 'old', code: 'SV5T', reason: 'Mã đã có ở năm học đích.' }] };
      }
      if (method === 'DELETE') return path.includes('/criteria/') ? title : undefined;
      throw new Error(`khong mock ${method} ${path}`);
    },
  };
});
const { HonorTitles, moveItem } = await import('./pages/HonorTitles');
const { ApiError } = await import('./api');

async function openTitle(user: ReturnType<typeof userEvent.setup>) {
  render(<HonorTitles />);
  await user.click(await screen.findByRole('button', { name: 'Thiết lập Sinh viên 5 tốt' }));
  return screen.findByRole('region', { name: 'Danh hiệu Sinh viên 5 tốt' });
}

describe('moveItem', () => {
  it('doi cho voi phan tu ke ben, ra ngoai bien thi giu nguyen', () => {
    expect(moveItem(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveItem(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b']);
    const l = ['a', 'b'];
    expect(moveItem(l, 0, -1)).toBe(l);
    expect(moveItem(l, 1, 1)).toBe(l);
  });
});

describe('Trang danh hieu & bo tieu chi', () => {
  beforeEach(() => {
    calls.length = 0;
    fail = null;
    title = {
      id: 't1', code: 'SV5T', name: 'Sinh viên 5 tốt', description: null,
      academicYear: { id: 'y2', name: '2026–2027', locked: false },
      submissionOpenAt: null, submissionCloseAt: null, reviewCloseAt: null,
      locked: false, lockedAt: null, lockedBy: null, applicationCount: 0,
      criteria: [crit('c1', 'Đạo đức tốt', { isHard: true, kind: 'HARD' }), crit('c2', 'Học tập tốt'), crit('c3', 'Tình nguyện', { isRequired: false, kind: 'ENCOURAGED' })],
    };
  });

  it('mac dinh chon nam hoc dang mo, hien danh hieu va loai tieu chi', async () => {
    const user = userEvent.setup();
    const box = await openTitle(user);
    expect(screen.getByRole('combobox', { name: 'Năm học' })).toHaveValue('y2');
    expect(calls).toContainEqual(['GET', '/admin/honors/titles?academicYearId=y2']);
    const rows = within(box).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringContaining('Đạo đức tốtTiêu chí cứng'),
      expect.stringContaining('Học tập tốtBắt buộc'),
      expect.stringContaining('Tình nguyệnKhuyến khích'),
    ]);
  });

  it('doi thu tu: gui hoan vi day du va cap nhat bang', async () => {
    const user = userEvent.setup();
    const box = await openTitle(user);
    expect(within(box).getByRole('button', { name: 'Đưa “Đạo đức tốt” lên' })).toBeDisabled();
    await user.click(within(box).getByRole('button', { name: 'Đưa “Học tập tốt” xuống' }));
    expect(calls).toContainEqual(['PUT', '/admin/honors/titles/t1/criteria/order', { criterionIds: ['c1', 'c3', 'c2'] }]);
    await waitFor(() => expect(within(box).getAllByRole('row')[2]).toHaveTextContent('Tình nguyện'));
    expect(screen.getByRole('status')).toHaveTextContent('Đã đổi thứ tự tiêu chí.');
  });

  it('them tieu chi cung: gui co bat buoc + cung', async () => {
    const user = userEvent.setup();
    const box = await openTitle(user);
    await user.click(within(box).getByRole('button', { name: '+ Thêm tiêu chí' }));
    const dlg = screen.getByRole('dialog', { name: 'Thêm tiêu chí' });
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên tiêu chí *' }), '  Hội nhập tốt ');
    await user.selectOptions(within(dlg).getByRole('combobox', { name: 'Loại tiêu chí' }), 'HARD');
    await user.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(calls).toContainEqual(['POST', '/admin/honors/titles/t1/criteria', {
      name: 'Hội nhập tốt', description: null, isRequired: true, isHard: true, maxFiles: 0,
    }]);
    expect(await within(box).findByText('Hội nhập tốt')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('khoa so qua ReasonDialog: bat buoc ly do, xong thi khoa moi nut sua', async () => {
    const user = userEvent.setup();
    const box = await openTitle(user);
    await user.click(within(box).getByRole('button', { name: 'Khóa sổ' }));
    const dlg = screen.getByRole('dialog', { name: 'Khóa sổ đợt xét Sinh viên 5 tốt' });
    const ok = within(dlg).getByRole('button', { name: 'Khóa sổ' });
    expect(ok).toBeDisabled();
    await user.type(within(dlg).getByRole('textbox'), 'Chốt đợt xét');
    await user.click(ok);
    expect(calls).toContainEqual(['POST', '/admin/honors/titles/t1/lock', { reason: 'Chốt đợt xét' }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(within(box).getByRole('button', { name: 'Mở khóa' })).toBeEnabled();
    expect(within(box).getByRole('button', { name: 'Sửa' })).toBeDisabled();
    expect(within(box).getByRole('button', { name: '+ Thêm tiêu chí' })).toBeDisabled();
    expect(within(box).getByRole('button', { name: 'Xóa tiêu chí Học tập tốt' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Đã khóa sổ đợt xét.');
  });

  it('mo khoa: loi API hien trong hop thoai, khong dong', async () => {
    const user = userEvent.setup();
    title = { ...title, locked: true, lockedAt: '2026-12-18T03:00:00Z' };
    const box = await openTitle(user);
    fail = { method: 'POST', error: new ApiError(409, 'INVALID_STATE', 'Đợt xét danh hiệu đang mở.') };
    await user.click(within(box).getByRole('button', { name: 'Mở khóa' }));
    const dlg = screen.getByRole('dialog', { name: 'Mở khóa đợt xét Sinh viên 5 tốt' });
    await user.type(within(dlg).getByRole('textbox'), 'Sửa sai tiêu chí');
    await user.click(within(dlg).getByRole('button', { name: 'Mở khóa' }));
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('Đợt xét danh hiệu đang mở.');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('sao chep tu nam cu: chon nam nguon khac nam dang xem va bao danh hieu bi bo qua', async () => {
    const user = userEvent.setup();
    render(<HonorTitles />);
    await screen.findByRole('button', { name: 'Thiết lập Sinh viên 5 tốt' });
    await user.click(screen.getByRole('button', { name: 'Sao chép từ năm cũ' }));
    const dlg = screen.getByRole('dialog', { name: 'Sao chép danh hiệu sang năm học 2026–2027' });
    const from = within(dlg).getByRole('combobox', { name: 'Sao chép từ năm học' });
    expect(within(from).getAllByRole('option').map((o) => o.textContent)).toEqual(['2025–2026']);
    await user.click(within(dlg).getByRole('button', { name: 'Sao chép' }));
    expect(calls).toContainEqual(['POST', '/admin/honors/titles/copy', { fromAcademicYearId: 'y1', toAcademicYearId: 'y2' }]);
    expect(await within(dlg).findByRole('status')).toHaveTextContent('Đã sao chép 1 danh hiệu');
    expect(within(dlg).getByText(/Mã đã có ở năm học đích/)).toBeInTheDocument();
  });

  it('them danh hieu: gui nam hoc dang chon, moc trong la null', async () => {
    const user = userEvent.setup();
    render(<HonorTitles />);
    await screen.findByRole('button', { name: 'Thiết lập Sinh viên 5 tốt' });
    await user.click(screen.getByRole('button', { name: '+ Thêm danh hiệu' }));
    const dlg = screen.getByRole('dialog');
    await user.type(within(dlg).getByRole('textbox', { name: 'Mã danh hiệu *' }), 'SV5T-KHOA');
    await user.type(within(dlg).getByRole('textbox', { name: 'Tên danh hiệu *' }), 'Sinh viên 5 tốt cấp khoa');
    await user.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(calls).toContainEqual(['POST', '/admin/honors/titles', {
      code: 'SV5T-KHOA', name: 'Sinh viên 5 tốt cấp khoa', description: null,
      submissionOpenAt: null, submissionCloseAt: null, reviewCloseAt: null, academicYearId: 'y2',
    }]);
    expect(await screen.findByRole('status')).toHaveTextContent('Đã thêm danh hiệu “Sinh viên 5 tốt cấp khoa”.');
  });

  it('sua danh hieu chi gui truong da doi; xoa bi khoa khi da co ho so', async () => {
    const user = userEvent.setup();
    title = { ...title, applicationCount: 2 };
    const box = await openTitle(user);
    expect(within(box).getByRole('button', { name: 'Xóa' })).toBeDisabled();
    fail = { method: 'PATCH', error: new ApiError(409, 'HONOR_TITLE_EXISTS', 'Mã danh hiệu đã có trong năm học.') };
    await user.click(within(box).getByRole('button', { name: 'Sửa' }));
    const dlg = screen.getByRole('dialog', { name: 'Sửa danh hiệu' });
    const name = within(dlg).getByRole('textbox', { name: 'Tên danh hiệu *' });
    await user.clear(name);
    await user.type(name, 'SV 5 tốt');
    await user.click(within(dlg).getByRole('button', { name: 'Lưu' }));
    expect(calls).toContainEqual(['PATCH', '/admin/honors/titles/t1', { name: 'SV 5 tốt' }]);
    expect(await within(dlg).findByRole('alert')).toHaveTextContent('Mã danh hiệu đã có');
  });

  it('nam hoc da khoa so: khong cho them hay sao chep', async () => {
    const user = userEvent.setup();
    render(<HonorTitles />);
    await screen.findByRole('button', { name: 'Thiết lập Sinh viên 5 tốt' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Năm học' }), 'y1');
    expect(await screen.findByText(/Năm học 2025–2026 đã khóa sổ/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '+ Thêm danh hiệu' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Sao chép từ năm cũ' })).toBeDisabled();
    expect(await screen.findByText(/chưa có danh hiệu/)).toBeInTheDocument();
  });

  it('xoa tieu chi qua hop thoai xac nhan', async () => {
    const user = userEvent.setup();
    const box = await openTitle(user);
    await user.click(within(box).getByRole('button', { name: 'Xóa tiêu chí Tình nguyện' }));
    await user.click(within(screen.getByRole('dialog', { name: 'Xóa tiêu chí' })).getByRole('button', { name: 'Xóa tiêu chí' }));
    expect(calls).toContainEqual(['DELETE', '/admin/honors/titles/t1/criteria/c3']);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
