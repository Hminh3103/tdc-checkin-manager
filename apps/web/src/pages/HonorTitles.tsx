// Thiet lap danh hieu theo nam hoc & bo tieu chi (Vinh danh - Tuyen duong, CN 2.1) - chi Doan truong.
// CRUD danh hieu, them/sua/xoa/doi thu tu tieu chi, sao chep tu nam cu, khoa so / mo khoa dot xet (ReasonDialog).
import { FormEvent, ReactNode, useCallback, useEffect, useState } from 'react';
import {
  AcademicYear, api, ApiError, CopyHonorTitlesResult, HonorCriterion, HonorCriterionKind, HonorTitleDetail, HonorTitleItem, qs,
} from '../api';
import { Dialog } from '../components/Dialog';
import { ReasonDialog } from '../components/ReasonDialog';
import { fmt, toIso, toLocalInput } from '../format';

export const CRITERION_KIND_LABEL: Record<HonorCriterionKind, [string, string]> = {
  HARD: ['Tiêu chí cứng', 'err'],
  REQUIRED: ['Bắt buộc', 'info'],
  ENCOURAGED: ['Khuyến khích', 'draft'],
};

// [NV] tieu chi cung luon la bat buoc (khop assertCriterionFlags phia API)
export const KIND_FLAGS: Record<HonorCriterionKind, { isRequired: boolean; isHard: boolean }> = {
  HARD: { isRequired: true, isHard: true },
  REQUIRED: { isRequired: true, isHard: false },
  ENCOURAGED: { isRequired: false, isHard: false },
};

export const MAX_FILES_LIMIT = 10;

// doi cho phan tu index voi phan tu ke ben; ra ngoai bien thi giu nguyen
export function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const next = list.slice();
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

const msg = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);
const when = (iso: string | null) => (iso ? fmt(iso) : '—');

type Modal =
  | { kind: 'title'; title: HonorTitleDetail | null }
  | { kind: 'criterion'; criterion: HonorCriterion | null }
  | { kind: 'deleteTitle' }
  | { kind: 'deleteCriterion'; criterion: HonorCriterion }
  | { kind: 'lock' }
  | { kind: 'copy' };

export function HonorTitles() {
  const [years, setYears] = useState<AcademicYear[] | null>(null);
  const [yearId, setYearId] = useState('');
  const [titles, setTitles] = useState<HonorTitleItem[] | null>(null);
  const [selected, setSelected] = useState('');
  const [detail, setDetail] = useState<HonorTitleDetail | null>(null);
  const [modal, setModal] = useState<Modal | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AcademicYear[]>('GET', '/admin/academic-years')
      .then((ys) => {
        setYears(ys);
        // mac dinh: nam hoc dang mo dau tien
        setYearId((ys.find((y) => !y.locked) ?? ys[0])?.id ?? '');
      })
      .catch((e) => setError(msg(e, 'Không tải được danh sách năm học.')));
  }, []);

  const loadTitles = useCallback(() => {
    if (!yearId) return;
    api<HonorTitleItem[]>('GET', `/admin/honors/titles${qs({ academicYearId: yearId })}`)
      .then(setTitles)
      .catch((e) => setError(msg(e, 'Không tải được danh sách danh hiệu.')));
  }, [yearId]);
  useEffect(loadTitles, [loadTitles]);

  const loadDetail = useCallback((id: string) => {
    if (!id) { setDetail(null); return; }
    api<HonorTitleDetail>('GET', `/admin/honors/titles/${id}`)
      .then(setDetail)
      .catch((e) => setError(msg(e, 'Không tải được danh hiệu.')));
  }, []);
  useEffect(() => loadDetail(selected), [selected, loadDetail]);

  function changeYear(id: string) {
    setYearId(id);
    setTitles(null);
    setSelected('');
    setError('');
    setDone('');
  }

  // thao tac tren bo tieu chi: API tra lai chi tiet danh hieu moi nhat
  async function act(fn: () => Promise<HonorTitleDetail>, ok: string) {
    setBusy(true);
    setError('');
    setDone('');
    try {
      setDetail(await fn());
      setDone(ok);
    } catch (e) {
      setError(msg(e, 'Không thực hiện được.'));
    } finally {
      setBusy(false);
    }
  }

  const year = years?.find((y) => y.id === yearId) ?? null;
  const yearLocked = !!year?.locked;
  const editable = !!detail && !detail.locked && !detail.academicYear.locked;
  const criteria = detail?.criteria ?? [];

  function move(index: number, delta: -1 | 1) {
    if (!detail) return;
    const ids = moveItem(criteria.map((c) => c.id), index, delta);
    act(() => api<HonorTitleDetail>('PUT', `/admin/honors/titles/${detail.id}/criteria/order`, { criterionIds: ids }), 'Đã đổi thứ tự tiêu chí.');
  }

  return (
    <>
      <h1>Danh hiệu &amp; bộ tiêu chí</h1>
      <p className="sub">Thiết lập danh hiệu xét theo năm học và bộ tiêu chí (bắt buộc, khuyến khích, tiêu chí cứng). Khóa sổ để chốt đợt xét.</p>

      <div className="row" style={{ alignItems: 'end' }}>
        <label className="field" style={{ margin: 0, minWidth: 200 }}>
          <span>Năm học</span>
          <select value={yearId} onChange={(e) => changeYear(e.target.value)} disabled={!years?.length}>
            {years?.map((y) => <option key={y.id} value={y.id}>{y.name}{y.locked ? ' (đã khóa)' : ''}</option>)}
          </select>
        </label>
        <div className="row" style={{ marginLeft: 'auto' }}>
          <button className="btn" disabled={!year || yearLocked || (years?.length ?? 0) < 2} onClick={() => setModal({ kind: 'copy' })}>Sao chép từ năm cũ</button>
          <button className="btn primary" disabled={!year || yearLocked} onClick={() => setModal({ kind: 'title', title: null })}>+ Thêm danh hiệu</button>
        </div>
      </div>

      {years && years.length === 0 && <div className="notice">Chưa có năm học nào. Thêm năm học ở mục “Năm học và lĩnh vực” trước.</div>}
      {yearLocked && <div className="notice">Năm học {year?.name} đã khóa sổ: không thêm, sửa hay sao chép danh hiệu được.</div>}
      {error && <div className="error" role="alert">{error}</div>}
      {done && <div className="notice" role="status">{done}</div>}

      <div className="card" style={{ marginTop: 16 }}>
        {yearId && !titles && !error && <p>Đang tải…</p>}
        {titles && (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Mã</th><th>Danh hiệu</th><th>Nhận hồ sơ</th><th>Trạng thái</th><th /></tr></thead>
              <tbody>
                {titles.map((t) => (
                  <tr key={t.id} aria-current={t.id === selected || undefined}>
                    <td><b>{t.code}</b></td>
                    <td>{t.name}</td>
                    <td>{when(t.submissionOpenAt)} – {when(t.submissionCloseAt)}</td>
                    <td>{t.locked ? <span className="badge err">Đã khóa sổ</span> : <span className="badge ok">Đang mở</span>}</td>
                    <td className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn" aria-label={`Thiết lập ${t.name}`} onClick={() => { setDone(''); setError(''); setSelected(t.id); }}>
                        {t.id === selected ? 'Đang xem' : 'Tiêu chí'}
                      </button>
                    </td>
                  </tr>
                ))}
                {titles.length === 0 && <tr><td colSpan={5} className="sub">Năm học này chưa có danh hiệu. Thêm mới hoặc sao chép từ năm cũ.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {detail && detail.id === selected && (
        <section className="card" style={{ marginTop: 16 }} aria-label={`Danh hiệu ${detail.name}`}>
          <div className="row">
            <h2 style={{ margin: 0 }}>{detail.code} · {detail.name}</h2>
            {detail.locked ? <span className="badge err">Đã khóa sổ</span> : <span className="badge ok">Đang mở</span>}
            <div className="row" style={{ marginLeft: 'auto' }}>
              <button className="btn" disabled={!editable} onClick={() => setModal({ kind: 'title', title: detail })}>Sửa</button>
              <button className="btn" disabled={detail.academicYear.locked} onClick={() => setModal({ kind: 'lock' })}>{detail.locked ? 'Mở khóa' : 'Khóa sổ'}</button>
              <button className="btn danger" disabled={!editable || detail.applicationCount > 0} onClick={() => setModal({ kind: 'deleteTitle' })}>Xóa</button>
            </div>
          </div>
          {detail.description && <p>{detail.description}</p>}
          <p className="sub">
            Nhận hồ sơ: {when(detail.submissionOpenAt)} – {when(detail.submissionCloseAt)} · Hạn xét duyệt: {when(detail.reviewCloseAt)}
            {' '}· {detail.applicationCount} hồ sơ đăng ký
            {detail.locked && detail.lockedAt && <> · Khóa sổ lúc {fmt(detail.lockedAt)}</>}
          </p>
          {detail.locked && <div className="notice">Đợt xét đã khóa sổ: mở khóa trước khi sửa danh hiệu hoặc bộ tiêu chí.</div>}
          {detail.applicationCount > 0 && !detail.locked && <small className="hint">Danh hiệu đã có hồ sơ đăng ký nên không xóa được.</small>}

          <div className="row" style={{ marginTop: 16 }}>
            <h3 style={{ margin: 0 }}>Bộ tiêu chí ({criteria.length})</h3>
            <button className="btn primary" style={{ marginLeft: 'auto' }} disabled={!editable} onClick={() => setModal({ kind: 'criterion', criterion: null })}>+ Thêm tiêu chí</button>
          </div>
          <div className="tablewrap">
            <table>
              <thead><tr><th>#</th><th>Tiêu chí</th><th>Loại</th><th>Ảnh minh chứng</th><th /></tr></thead>
              <tbody>
                {criteria.map((c, i) => (
                  <tr key={c.id}>
                    <td>{i + 1}</td>
                    <td><b>{c.name}</b>{c.description && <small className="hint">{c.description}</small>}</td>
                    <td><span className={`badge ${CRITERION_KIND_LABEL[c.kind][1]}`}>{CRITERION_KIND_LABEL[c.kind][0]}</span></td>
                    <td>{c.maxFiles > 0 ? `Tối đa ${c.maxFiles}` : 'Không cần'}</td>
                    <td className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn" aria-label={`Đưa “${c.name}” lên`} disabled={!editable || busy || i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button className="btn" aria-label={`Đưa “${c.name}” xuống`} disabled={!editable || busy || i === criteria.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button className="btn" aria-label={`Sửa tiêu chí ${c.name}`} disabled={!editable} onClick={() => setModal({ kind: 'criterion', criterion: c })}>Sửa</button>
                      <button className="btn danger" aria-label={`Xóa tiêu chí ${c.name}`} disabled={!editable} onClick={() => setModal({ kind: 'deleteCriterion', criterion: c })}>Xóa</button>
                    </td>
                  </tr>
                ))}
                {criteria.length === 0 && <tr><td colSpan={5} className="sub">Chưa có tiêu chí nào.</td></tr>}
              </tbody>
            </table>
          </div>
          <small className="hint">Tiêu chí cứng: không đạt là không được xét danh hiệu. Khuyến khích: không bắt buộc, dùng để ưu tiên.</small>
        </section>
      )}

      {modal?.kind === 'title' && year && (
        <TitleDialog
          title={modal.title} yearId={year.id} yearName={year.name}
          onClose={() => setModal(null)}
          onSaved={(t, created) => {
            loadTitles();
            setSelected(t.id);
            setDetail(t);
            setDone(created ? `Đã thêm danh hiệu “${t.name}”.` : 'Đã lưu danh hiệu.');
          }}
        />
      )}
      {modal?.kind === 'criterion' && detail && (
        <CriterionDialog
          titleId={detail.id} criterion={modal.criterion}
          onClose={() => setModal(null)}
          onSaved={(t) => { setDetail(t); setDone(modal.criterion ? 'Đã lưu tiêu chí.' : 'Đã thêm tiêu chí.'); }}
        />
      )}
      {modal?.kind === 'deleteTitle' && detail && (
        <ConfirmDialog
          title={`Xóa danh hiệu ${detail.name}`} confirmText="Xóa danh hiệu"
          body={<p>Xóa danh hiệu “{detail.name}” cùng {criteria.length} tiêu chí? Không hoàn tác được.</p>}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await api('DELETE', `/admin/honors/titles/${detail.id}`);
            setSelected('');
            setDetail(null);
            loadTitles();
            setDone(`Đã xóa danh hiệu “${detail.name}”.`);
          }}
        />
      )}
      {modal?.kind === 'deleteCriterion' && detail && (
        <ConfirmDialog
          title="Xóa tiêu chí" confirmText="Xóa tiêu chí"
          body={<p>Xóa tiêu chí “{modal.criterion.name}” khỏi danh hiệu {detail.name}?</p>}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            setDetail(await api<HonorTitleDetail>('DELETE', `/admin/honors/titles/${detail.id}/criteria/${modal.criterion.id}`));
            setDone('Đã xóa tiêu chí.');
          }}
        />
      )}
      {modal?.kind === 'lock' && detail && (
        <ReasonDialog
          title={detail.locked ? `Mở khóa đợt xét ${detail.name}` : `Khóa sổ đợt xét ${detail.name}`}
          confirmText={detail.locked ? 'Mở khóa' : 'Khóa sổ'} danger={!detail.locked}
          extra={<div className="notice">{detail.locked
            ? 'Mở khóa cho phép sửa lại danh hiệu và bộ tiêu chí. Thao tác được ghi nhật ký.'
            : 'Sau khi khóa sổ, danh hiệu và bộ tiêu chí không còn sửa được cho tới khi mở khóa.'}</div>}
          onClose={() => setModal(null)}
          onSubmit={async (reason) => {
            const t = await api<HonorTitleDetail>('POST', `/admin/honors/titles/${detail.id}/${detail.locked ? 'unlock' : 'lock'}`, { reason });
            setDetail(t);
            loadTitles();
            setDone(t.locked ? 'Đã khóa sổ đợt xét.' : 'Đã mở khóa đợt xét.');
          }}
        />
      )}
      {modal?.kind === 'copy' && year && years && (
        <CopyDialog
          years={years.filter((y) => y.id !== year.id)} target={year}
          onClose={() => setModal(null)}
          onCopied={() => loadTitles()}
        />
      )}
    </>
  );
}

function TitleDialog({ title, yearId, yearName, onClose, onSaved }: {
  title: HonorTitleDetail | null; yearId: string; yearName: string; onClose: () => void; onSaved: (t: HonorTitleDetail, created: boolean) => void;
}) {
  const init = {
    code: title?.code ?? '', name: title?.name ?? '', description: title?.description ?? '',
    submissionOpenAt: toLocalInput(title?.submissionOpenAt ?? null),
    submissionCloseAt: toLocalInput(title?.submissionCloseAt ?? null),
    reviewCloseAt: toLocalInput(title?.reviewCloseAt ?? null),
  };
  const [f, setF] = useState(init);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, string | null> = {
      code: f.code.trim(), name: f.name.trim(), description: f.description.trim() || null,
      submissionOpenAt: f.submissionOpenAt ? toIso(f.submissionOpenAt) : null,
      submissionCloseAt: f.submissionCloseAt ? toIso(f.submissionCloseAt) : null,
      reviewCloseAt: f.reviewCloseAt ? toIso(f.reviewCloseAt) : null,
    };
    // sua: chi gui truong da doi (API bao loi khi khong co gi thay doi)
    if (title) {
      for (const k of Object.keys(init) as (keyof typeof init)[]) if (f[k] === init[k]) delete body[k];
      if (Object.keys(body).length === 0) { onClose(); return; }
    }
    setBusy(true);
    setError('');
    try {
      const t = title
        ? await api<HonorTitleDetail>('PATCH', `/admin/honors/titles/${title.id}`, body)
        : await api<HonorTitleDetail>('POST', '/admin/honors/titles', { ...body, academicYearId: yearId });
      onSaved(t, !title);
      onClose();
    } catch (err) {
      setError(msg(err, 'Không lưu được.'));
      setBusy(false);
    }
  }

  return (
    <Dialog title={title ? 'Sửa danh hiệu' : `Thêm danh hiệu – năm học ${yearName}`} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="error" role="alert">{error}</div>}
        <div className="grid2">
          <label className="field"><span>Mã danh hiệu *</span><input required maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9_\-]*" placeholder="SV5T" value={f.code} onChange={(e) => set('code', e.target.value)} /></label>
          <label className="field"><span>Tên danh hiệu *</span><input required minLength={2} maxLength={180} value={f.name} onChange={(e) => set('name', e.target.value)} /></label>
        </div>
        <label className="field"><span>Mô tả</span><textarea rows={3} maxLength={1000} value={f.description} onChange={(e) => set('description', e.target.value)} /></label>
        {/* o datetime-local rong hon nua hop thoai: xep doc, khong dung grid2 de tranh tran ngang */}
        <label className="field"><span>Mở nhận hồ sơ</span><input type="datetime-local" value={f.submissionOpenAt} onChange={(e) => set('submissionOpenAt', e.target.value)} /></label>
        <label className="field"><span>Đóng nhận hồ sơ</span><input type="datetime-local" min={f.submissionOpenAt || undefined} value={f.submissionCloseAt} onChange={(e) => set('submissionCloseAt', e.target.value)} /></label>
        <label className="field"><span>Hạn xét duyệt</span><input type="datetime-local" min={f.submissionCloseAt || f.submissionOpenAt || undefined} value={f.reviewCloseAt} onChange={(e) => set('reviewCloseAt', e.target.value)} /></label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function CriterionDialog({ titleId, criterion, onClose, onSaved }: {
  titleId: string; criterion: HonorCriterion | null; onClose: () => void; onSaved: (t: HonorTitleDetail) => void;
}) {
  const [name, setName] = useState(criterion?.name ?? '');
  const [description, setDescription] = useState(criterion?.description ?? '');
  const [kind, setKind] = useState<HonorCriterionKind>(criterion?.kind ?? 'REQUIRED');
  const [maxFiles, setMaxFiles] = useState(String(criterion?.maxFiles ?? 0));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {
      name: name.trim(), description: description.trim() || null, ...KIND_FLAGS[kind], maxFiles: Number(maxFiles),
    };
    if (criterion) {
      if (body.name === criterion.name) delete body.name;
      if (body.description === (criterion.description ?? null)) delete body.description;
      if (kind === criterion.kind) { delete body.isRequired; delete body.isHard; }
      if (body.maxFiles === criterion.maxFiles) delete body.maxFiles;
      if (Object.keys(body).length === 0) { onClose(); return; }
    }
    setBusy(true);
    setError('');
    try {
      const t = criterion
        ? await api<HonorTitleDetail>('PATCH', `/admin/honors/titles/${titleId}/criteria/${criterion.id}`, body)
        : await api<HonorTitleDetail>('POST', `/admin/honors/titles/${titleId}/criteria`, body);
      onSaved(t);
      onClose();
    } catch (err) {
      setError(msg(err, 'Không lưu được.'));
      setBusy(false);
    }
  }

  return (
    <Dialog title={criterion ? 'Sửa tiêu chí' : 'Thêm tiêu chí'} onClose={onClose}>
      <form onSubmit={submit}>
        {error && <div className="error" role="alert">{error}</div>}
        <label className="field"><span>Tên tiêu chí *</span><input required minLength={2} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field"><span>Mô tả / hướng dẫn minh chứng</span><textarea rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <div className="grid2">
          <label className="field">
            <span>Loại tiêu chí</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as HonorCriterionKind)}>
              <option value="REQUIRED">Bắt buộc</option>
              <option value="ENCOURAGED">Khuyến khích</option>
              <option value="HARD">Tiêu chí cứng (không đạt là trượt)</option>
            </select>
          </label>
          <label className="field">
            <span>Số ảnh minh chứng tối đa</span>
            <input type="number" required min={0} max={MAX_FILES_LIMIT} step={1} value={maxFiles} onChange={(e) => setMaxFiles(e.target.value)} />
          </label>
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Dialog>
  );
}

function ConfirmDialog({ title, body, confirmText, onClose, onConfirm }: {
  title: string; body: ReactNode; confirmText: string; onClose: () => void; onConfirm: () => Promise<void>;
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    setError('');
    try {
      await onConfirm();
      onClose();
    } catch (err) {
      setError(msg(err, 'Không thực hiện được.'));
      setBusy(false);
    }
  }
  return (
    <Dialog title={title} onClose={onClose}>
      {error && <div className="error" role="alert">{error}</div>}
      {body}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onClose}>Hủy</button>
        <button type="button" className="btn danger" disabled={busy} onClick={go}>{busy ? 'Đang xử lý…' : confirmText}</button>
      </div>
    </Dialog>
  );
}

function CopyDialog({ years, target, onClose, onCopied }: {
  years: AcademicYear[]; target: AcademicYear; onClose: () => void; onCopied: () => void;
}) {
  const [from, setFrom] = useState(years[0]?.id ?? '');
  const [result, setResult] = useState<CopyHonorTitlesResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<CopyHonorTitlesResult>('POST', '/admin/honors/titles/copy', { fromAcademicYearId: from, toAcademicYearId: target.id });
      setResult(r);
      onCopied();
    } catch (err) {
      setError(msg(err, 'Không sao chép được.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={`Sao chép danh hiệu sang năm học ${target.name}`} onClose={onClose}>
      {result ? (
        <>
          <div className="notice" role="status">Đã sao chép {result.created.length} danh hiệu kèm bộ tiêu chí.</div>
          {result.skipped.length > 0 && (
            <>
              <p>Bỏ qua {result.skipped.length} danh hiệu:</p>
              <ul>{result.skipped.map((s) => <li key={s.sourceTitleId}><b>{s.code}</b>: {s.reason}</li>)}</ul>
            </>
          )}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn primary" onClick={onClose}>Đóng</button>
          </div>
        </>
      ) : (
        <form onSubmit={submit}>
          {error && <div className="error" role="alert">{error}</div>}
          <label className="field">
            <span>Sao chép từ năm học</span>
            <select required value={from} onChange={(e) => setFrom(e.target.value)}>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </select>
          </label>
          <div className="notice">Sao chép mọi danh hiệu và bộ tiêu chí của năm nguồn. Mốc thời gian và trạng thái khóa sổ không được chép; danh hiệu trùng mã ở năm {target.name} sẽ bỏ qua.</div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn" onClick={onClose}>Hủy</button>
            <button className="btn primary" disabled={busy || !from}>{busy ? 'Đang sao chép…' : 'Sao chép'}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
