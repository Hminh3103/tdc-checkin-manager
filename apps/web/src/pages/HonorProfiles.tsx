// Ho so sinh vien xet danh hieu (Vinh danh - Tuyen duong, CN 1): tim kiem, them (kiem trung MSSV, dung lai du lieu cu),
// sua (ca lien he), anh chan dung, du lieu tham chieu tu diem danh (chi doc), dang ky nhieu danh hieu trong mot nam hoc.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import {
  AcademicYear, api, apiForm, ApiError, fetchBlobUrl, HonorApplicationStatus, HonorProfile, HonorProfileDetail, HonorApplicationItem,
  HonorReference, HonorTitleItem, MssvCheckResult, Page, qs, Unit,
} from '../api';
import { FLAG_LABEL, fmt } from '../format';
import { Pagination } from '../components/Pagination';
import { Dialog } from '../components/Dialog';
import { compressImage } from '../imageCompress';

const LIMIT = 30;

export const HONOR_STATUS_LABEL: Record<HonorApplicationStatus, [string, string]> = {
  DRAFT: ['Nháp', 'draft'],
  SUBMITTED: ['Đã nộp', 'info'],
  FACULTY_REVIEWED: ['Khoa đã xét', 'info'],
  NEEDS_INFO: ['Cần bổ sung', 'wait'],
  APPROVED: ['Đạt', 'ok'],
  REJECTED: ['Không đạt', 'err'],
};

const msg = (e: unknown, fallback: string) => (e instanceof ApiError || e instanceof Error ? e.message : fallback);

function useFaculties(): Unit[] {
  const [units, setUnits] = useState<Unit[]>([]);
  useEffect(() => {
    api<Page<Unit>>('GET', '/admin/units?limit=100').then((p) => setUnits(p.items.filter((u) => u.type === 'FACULTY' && u.isActive !== false))).catch(() => {});
  }, []);
  return units;
}

export function HonorProfiles() {
  const faculties = useFaculties();
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [q, setQ] = useState('');
  const [className, setClassName] = useState('');
  const [facultyUnitId, setFacultyUnitId] = useState('');
  const [academicYearId, setAcademicYearId] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<HonorProfile> | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { api<AcademicYear[]>('GET', '/admin/academic-years').then(setYears).catch(() => {}); }, []);

  const load = useCallback(async () => {
    try {
      setData(await api<Page<HonorProfile>>('GET', `/admin/honors/profiles${qs({ q: q.trim(), className: className.trim(), facultyUnitId, academicYearId, page, limit: LIMIT })}`));
      setError('');
    } catch (e) {
      setError(msg(e, 'Không tải được danh sách.'));
    }
  }, [q, className, facultyUnitId, academicYearId, page]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Danh sách sinh viên</h1>
        <button className="btn primary" onClick={() => setAdding(true)}>+ Thêm hồ sơ</button>
      </div>
      <p className="sub">Mỗi sinh viên một hồ sơ, dùng lại cho mọi đợt xét. Một sinh viên có thể đăng ký nhiều danh hiệu trong cùng năm học.</p>
      <div className="toolbar">
        <input placeholder="Tìm họ tên hoặc MSSV" value={q} onChange={(e) => reset(setQ)(e.target.value)} aria-label="Tìm họ tên hoặc MSSV" />
        <input placeholder="Lớp" value={className} onChange={(e) => reset(setClassName)(e.target.value)} aria-label="Lớp" style={{ width: 120 }} />
        <select value={facultyUnitId} onChange={(e) => reset(setFacultyUnitId)(e.target.value)} aria-label="Đơn vị Đoàn / Hội">
          <option value="">Mọi Đoàn khoa / Hội khoa</option>
          {faculties.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <select value={academicYearId} onChange={(e) => reset(setAcademicYearId)(e.target.value)} aria-label="Năm học">
          <option value="">Mọi năm học</option>
          {years.map((y) => <option key={y.id} value={y.id}>Có đăng ký năm {y.name}</option>)}
        </select>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card tablewrap">
        {!data && !error && <p>Đang tải…</p>}
        {data && data.items.length === 0 && <p className="sub" style={{ margin: 0 }}>Không có hồ sơ nào.</p>}
        {data && data.items.length > 0 && (
          <table>
            <thead><tr><th>MSSV</th><th>Họ và tên</th><th>Lớp</th><th>Đơn vị Đoàn</th><th>Đơn vị Hội</th><th>Ảnh</th><th>Danh hiệu đã đăng ký</th></tr></thead>
            <tbody>
              {data.items.map((p) => (
                <tr key={p.id}>
                  <td className="mono"><button className="link mono" onClick={() => setOpen(p.id)}>{p.mssv}</button></td>
                  <td>{p.fullName}</td><td>{p.className}</td>
                  <td>Đoàn {p.faculty.name}</td><td>LCH {p.faculty.name}</td>
                  <td>{p.hasPortrait ? <span className="badge ok">Có</span> : <span className="badge draft">Chưa</span>}</td>
                  <td>{p.applicationCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {data && <Pagination page={data.page} total={data.total} limit={LIMIT} onPage={setPage} />}
      </div>
      {adding && (
        <AddDialog
          faculties={faculties}
          onClose={() => setAdding(false)}
          onOpen={(id) => { setAdding(false); setOpen(id); load(); }}
        />
      )}
      {open && <ProfileDialog id={open} faculties={faculties} years={years} onClose={() => setOpen(null)} onChanged={load} />}
    </>
  );
}

// Hien du form ngay; MSSV tu kiem tra khi roi o (Mau MSSV, trung ho so, goi y tu du lieu diem danh) va kiem lai khi tao
function AddDialog({ faculties, onClose, onOpen }: { faculties: Unit[]; onClose: () => void; onOpen: (id: string) => void }) {
  const [mssv, setMssv] = useState('');
  const [check, setCheck] = useState<MssvCheckResult | null>(null);
  const [checkedFor, setCheckedFor] = useState('');
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [facultyUnitId, setFacultyUnitId] = useState('');
  const [facultyTouched, setFacultyTouched] = useState(false);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // danh sach khoa tai xong sau khi mo dialog -> chon khoa dau tien neu chua chon
  useEffect(() => { if (!facultyUnitId && faculties[0]) setFacultyUnitId(faculties[0].id); }, [faculties, facultyUnitId]);

  async function doCheck(value: string): Promise<MssvCheckResult | null> {
    if (!value) return null;
    if (value === checkedFor && check) return check;
    setError('');
    try {
      const r = await api<MssvCheckResult>('GET', `/admin/honors/profiles/check-mssv${qs({ mssv: value })}`);
      setCheck(r);
      setCheckedFor(value);
      // chi dien goi y vao o con trong, khong ghi de du lieu da nhap
      if (r.suggestion?.fullName) setFullName((cur) => cur.trim() ? cur : r.suggestion!.fullName);
      if (r.suggestion?.facultyUnitId && !facultyTouched) setFacultyUnitId(r.suggestion.facultyUnitId);
      return r;
    } catch (err) {
      setCheck(null);
      setCheckedFor('');
      setError(msg(err, 'Không kiểm tra được MSSV.'));
      return null;
    }
  }

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await doCheck(mssv.trim());
      if (!r || r.existing || r.existsElsewhere) return;
      setError('');
      const p = await api<HonorProfile>('POST', '/admin/honors/profiles', {
        mssv: r.mssv, fullName, className, facultyUnitId, phone: phone.trim() || null, email: email.trim() || null,
      });
      onOpen(p.id);
    } catch (err) {
      setError(msg(err, 'Không tạo được hồ sơ.'));
    } finally {
      setBusy(false);
    }
  }

  const blocked = !!check && (!!check.existing || check.existsElsewhere);
  return (
    <Dialog title="Thêm hồ sơ sinh viên" onClose={onClose}>
      {error && <div className="error">{error}</div>}
      <form onSubmit={create}>
        <label className="field"><span>MSSV *</span>
          <input className="mono" required maxLength={20} value={mssv} autoFocus
            onChange={(e) => { setMssv(e.target.value); setCheck(null); setCheckedFor(''); }}
            onBlur={() => doCheck(mssv.trim())} /></label>
        <p className="sub" style={{ marginTop: -6 }}>MSSV phải theo “Mẫu MSSV” trong trang Cấu hình.</p>
        {check?.existing && (
          <div className="card" style={{ marginBottom: 12 }}>
            <p style={{ marginTop: 0 }}>MSSV <b className="mono">{check.mssv}</b> đã có hồ sơ: <b>{check.existing.fullName}</b> · {check.existing.className} · {check.existing.faculty.name}.</p>
            <p className="sub">Dùng lại hồ sơ này cho đợt xét mới, không tạo hồ sơ thứ hai.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn primary" onClick={() => onOpen(check.existing!.id)}>Mở hồ sơ đã có</button>
            </div>
          </div>
        )}
        {check?.existsElsewhere && (
          <div className="error">MSSV này đã có hồ sơ ở đơn vị khác. Liên hệ Đoàn trường nếu cần chuyển hồ sơ.</div>
        )}
        {check?.suggestion && !blocked && <p className="sub">Đã điền sẵn từ dữ liệu điểm danh của sinh viên. Kiểm tra lại trước khi lưu.</p>}
        <label className="field"><span>Họ và tên *</span>
          <input required minLength={2} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
        <label className="field"><span>Lớp *</span>
          <input required maxLength={50} value={className} onChange={(e) => setClassName(e.target.value)} /></label>
        <label className="field"><span>Đơn vị Đoàn / Hội (khoa) *</span>
          <select required value={facultyUnitId} onChange={(e) => { setFacultyUnitId(e.target.value); setFacultyTouched(true); }}>
            {faculties.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select></label>
        <ContactFields phone={phone} email={email} setPhone={setPhone} setEmail={setEmail} />
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>Hủy</button>
          <button className="btn primary" disabled={busy || blocked}>Tạo hồ sơ</button>
        </div>
      </form>
    </Dialog>
  );
}

function ProfileDialog({ id, faculties, years, onClose, onChanged }: {
  id: string; faculties: Unit[]; years: AcademicYear[]; onClose: () => void; onChanged: () => void;
}) {
  const [info, setInfo] = useState<HonorProfileDetail | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(
    () => api<HonorProfileDetail>('GET', `/admin/honors/profiles/${id}`).then(setInfo).catch((e) => setError(msg(e, 'Không tải được hồ sơ.'))),
    [id],
  );
  useEffect(() => { load(); }, [load]);
  const changed = () => { load(); onChanged(); };

  const p = info?.profile;
  return (
    <Dialog title={p ? `${p.fullName} · ${p.mssv}` : 'Hồ sơ sinh viên'} onClose={onClose}>
      {error && <div className="error">{error}</div>}
      {!info && !error && <p>Đang tải…</p>}
      {p && info && (
        editing
          ? <EditForm profile={p} faculties={faculties} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); changed(); }} />
          : (
            <>
              <div className="row" style={{ alignItems: 'flex-start', gap: 16 }}>
                <Portrait profile={p} onChanged={changed} />
                <dl style={{ margin: 0, flex: 1, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px' }}>
                  <dt className="sub">MSSV</dt><dd className="mono" style={{ margin: 0 }}>{p.mssv}</dd>
                  <dt className="sub">Họ và tên</dt><dd style={{ margin: 0 }}><b>{p.fullName}</b></dd>
                  <dt className="sub">Lớp</dt><dd style={{ margin: 0 }}>{p.className}</dd>
                  <dt className="sub">Đơn vị Đoàn</dt><dd style={{ margin: 0 }}>Đoàn {p.faculty.name}</dd>
                  <dt className="sub">Đơn vị Hội</dt><dd style={{ margin: 0 }}>Liên Chi hội {p.faculty.name}</dd>
                  <dt className="sub">Điện thoại</dt><dd style={{ margin: 0 }}>{p.phone ? <a href={`tel:${p.phone}`}>{p.phone}</a> : <span className="sub">Chưa có</span>}</dd>
                  <dt className="sub">Email</dt><dd style={{ margin: 0 }}>{p.email ? <a href={`mailto:${p.email}`}>{p.email}</a> : <span className="sub">Chưa có</span>}</dd>
                </dl>
              </div>
              <Reference profileId={p.id} />
              <Applications profileId={p.id} items={info.applications} years={years} onChanged={changed} />
              <div className="row" style={{ justifyContent: 'flex-end', marginTop: 14 }}>
                <button className="btn" onClick={() => setEditing(true)}>Sửa thông tin</button>
                <button className="btn primary" onClick={onClose}>Đóng</button>
              </div>
            </>
          )
      )}
    </Dialog>
  );
}

// anh can header Authorization -> tai blob roi tao object URL; nen tren trinh duyet truoc khi gui
function Portrait({ profile, onChanged }: { profile: HonorProfile; onChanged: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!profile.hasPortrait) { setUrl(null); return; }
    let u: string | null = null;
    let alive = true;
    fetchBlobUrl(`/admin/honors/profiles/${profile.id}/portrait?v=${encodeURIComponent(profile.updatedAt)}`)
      .then((x) => { u = x; if (alive) setUrl(x); else URL.revokeObjectURL(x); })
      .catch(() => alive && setUrl(null));
    return () => { alive = false; if (u) URL.revokeObjectURL(u); };
  }, [profile.id, profile.hasPortrait, profile.updatedAt]);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    setBusy(true);
    try {
      const blob = await compressImage(file);
      const form = new FormData();
      form.append('file', blob, 'portrait.webp');
      await apiForm('PUT', `/admin/honors/profiles/${profile.id}/portrait`, form);
      onChanged();
    } catch (e) {
      setError(msg(e, 'Không tải ảnh lên được.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ width: 120, textAlign: 'center' }}>
      <div style={{ width: 120, height: 150, borderRadius: 10, background: '#eef2f8', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {url ? <img src={url} alt={`Ảnh chân dung ${profile.fullName}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="sub">Chưa có ảnh</span>}
      </div>
      <label className="btn" style={{ marginTop: 8, display: 'inline-block', cursor: busy ? 'wait' : 'pointer' }}>
        {busy ? 'Đang tải…' : profile.hasPortrait ? 'Đổi ảnh' : 'Thêm ảnh'}
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy}
          onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {error && <div className="error" style={{ marginTop: 6, fontSize: 13 }}>{error}</div>}
    </div>
  );
}

function EditForm({ profile, faculties, onCancel, onSaved }: { profile: HonorProfile; faculties: Unit[]; onCancel: () => void; onSaved: () => void }) {
  const [mssv, setMssv] = useState(profile.mssv);
  const [fullName, setFullName] = useState(profile.fullName);
  const [className, setClassName] = useState(profile.className);
  const [facultyUnitId, setFacultyUnitId] = useState(profile.faculty.id);
  const [phone, setPhone] = useState(profile.phone ?? '');
  const [email, setEmail] = useState(profile.email ?? '');
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, string | null> = {};
    if (mssv.trim().toUpperCase() !== profile.mssv) body.mssv = mssv;
    if (fullName !== profile.fullName) body.fullName = fullName;
    if (className !== profile.className) body.className = className;
    if (facultyUnitId !== profile.faculty.id) body.facultyUnitId = facultyUnitId;
    // bo trong = xoa lien he
    if (phone.trim() !== (profile.phone ?? '')) body.phone = phone.trim() || null;
    if (email.trim().toLowerCase() !== (profile.email ?? '')) body.email = email.trim() || null;
    if (Object.keys(body).length === 0) return onCancel();
    try {
      await api('PATCH', `/admin/honors/profiles/${profile.id}`, body);
      onSaved();
    } catch (err) {
      setError(msg(err, 'Không lưu được.'));
    }
  }

  const unitOptions = faculties.some((u) => u.id === profile.faculty.id) ? faculties : [{ ...profile.faculty, type: 'FACULTY' as const }, ...faculties];
  return (
    <form onSubmit={submit}>
      {error && <div className="error">{error}</div>}
      <label className="field"><span>MSSV *</span>
        <input className="mono" required maxLength={20} value={mssv} onChange={(e) => setMssv(e.target.value)} /></label>
      <label className="field"><span>Họ và tên *</span>
        <input required minLength={2} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></label>
      <label className="field"><span>Lớp *</span>
        <input required maxLength={50} value={className} onChange={(e) => setClassName(e.target.value)} /></label>
      <label className="field"><span>Đơn vị Đoàn / Hội (khoa) *</span>
        <select value={facultyUnitId} onChange={(e) => setFacultyUnitId(e.target.value)}>
          {unitOptions.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select></label>
      <ContactFields phone={phone} email={email} setPhone={setPhone} setEmail={setEmail} />
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn" onClick={onCancel}>Hủy</button>
        <button className="btn primary">Lưu</button>
      </div>
    </form>
  );
}

function Applications({ profileId, items, years, onChanged }: {
  profileId: string; items: HonorApplicationItem[]; years: AcademicYear[]; onChanged: () => void;
}) {
  const [yearId, setYearId] = useState('');
  const [titles, setTitles] = useState<HonorTitleItem[]>([]);
  const [titleId, setTitleId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { if (!yearId && years[0]) setYearId(years[0].id); }, [years, yearId]);
  useEffect(() => {
    if (!yearId) return;
    api<HonorTitleItem[]>('GET', `/admin/honors/titles${qs({ academicYearId: yearId })}`).then(setTitles).catch(() => setTitles([]));
  }, [yearId]);

  const taken = new Set(items.map((a) => a.title.id));
  const choices = titles.filter((t) => !t.locked && !taken.has(t.id));
  useEffect(() => { setTitleId((cur) => (choices.some((t) => t.id === cur) ? cur : choices[0]?.id ?? '')); }, [choices.map((t) => t.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  async function register() {
    setError('');
    try {
      await api('POST', `/admin/honors/profiles/${profileId}/applications`, { titleId });
      onChanged();
    } catch (e) {
      setError(msg(e, 'Không đăng ký được.'));
    }
  }
  async function remove(appId: string) {
    setError('');
    try {
      await api('DELETE', `/admin/honors/profiles/${profileId}/applications/${appId}`);
      onChanged();
    } catch (e) {
      setError(msg(e, 'Không hủy được.'));
    }
  }

  return (
    <>
      <h3 style={{ margin: '18px 0 8px' }}>Danh hiệu đã đăng ký</h3>
      {error && <div className="error">{error}</div>}
      <div className="tablewrap" style={{ maxHeight: 220 }}>
        <table>
          <thead><tr><th>Năm học</th><th>Danh hiệu</th><th>Lớp khi đăng ký</th><th>Trạng thái</th><th /></tr></thead>
          <tbody>
            {items.map((a) => {
              const [label, tone] = HONOR_STATUS_LABEL[a.status];
              return (
                <tr key={a.id}>
                  <td>{a.academicYear.name}</td><td>{a.title.name}</td><td>{a.className}</td>
                  <td><span className={`badge ${tone}`}>{label}</span></td>
                  <td>{a.status === 'DRAFT' && <button className="link" onClick={() => remove(a.id)}>Hủy</button>}</td>
                </tr>
              );
            })}
            {items.length === 0 && <tr><td colSpan={5}>Chưa đăng ký danh hiệu nào.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <select value={yearId} onChange={(e) => setYearId(e.target.value)} aria-label="Năm học xét danh hiệu">
          {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
        </select>
        <select value={titleId} onChange={(e) => setTitleId(e.target.value)} aria-label="Danh hiệu" style={{ flex: 1 }} disabled={choices.length === 0}>
          {choices.length === 0 && <option value="">Không còn danh hiệu để đăng ký</option>}
          {choices.map((t) => <option key={t.id} value={t.id}>{t.name}{t.open ? '' : ' (ngoài hạn nộp)'}</option>)}
        </select>
        <button className="btn" disabled={!titleId} onClick={register}>Đăng ký</button>
      </div>
    </>
  );
}

function ContactFields({ phone, email, setPhone, setEmail }: {
  phone: string; email: string; setPhone: (v: string) => void; setEmail: (v: string) => void;
}) {
  return (
    <div className="row" style={{ gap: 12 }}>
      <label className="field" style={{ flex: 1 }}><span>Điện thoại</span>
        <input type="tel" inputMode="tel" maxLength={20} placeholder="09xx xxx xxx" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label className="field" style={{ flex: 1 }}><span>Email</span>
        <input type="email" maxLength={150} value={email} onChange={(e) => setEmail(e.target.value)} /></label>
    </div>
  );
}

// du lieu chi doc tu he thong diem danh: luot da duyet, DRL, co bat thuong (canh bao gian lan)
function Reference({ profileId }: { profileId: string }) {
  const [ref, setRef] = useState<HonorReference | null>(null);
  const [error, setError] = useState('');
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    setRef(null);
    api<HonorReference>('GET', `/admin/honors/profiles/${profileId}/reference`)
      .then(setRef).catch((e) => setError(msg(e, 'Không tải được dữ liệu điểm danh.')));
  }, [profileId]);

  if (error) return <div className="error" style={{ marginTop: 14 }}>{error}</div>;
  if (!ref) return <p className="sub" style={{ marginTop: 14 }}>Đang tải dữ liệu điểm danh…</p>;
  const a = ref.attendance;
  const events = showAll ? ref.approvedAttendances : ref.approvedAttendances.slice(0, 5);
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3 style={{ marginTop: 0 }}>Dữ liệu điểm danh (tham khảo)</h3>
      {a.total === 0 ? <p className="sub" style={{ margin: 0 }}>Sinh viên chưa có lượt điểm danh nào trên hệ thống.</p> : (
        <>
          <p style={{ marginTop: 0 }}>
            <b>{a.approved}</b> lượt đã duyệt · <b>{a.approvedDrl}</b> điểm rèn luyện
            {a.pending > 0 && <> · {a.pending} chờ duyệt</>}{a.rejected > 0 && <> · {a.rejected} bị từ chối</>}
          </p>
          {ref.flags.flaggedAttendances > 0 && (
            <p className="error" style={{ margin: '0 0 8px' }}>
              Cảnh báo: {ref.flags.flaggedAttendances} lượt có dấu hiệu bất thường —{' '}
              {ref.flags.byCode.map((f) => `${FLAG_LABEL[f.code] ?? f.code} (${f.count})`).join(', ')}
            </p>
          )}
          {events.length > 0 && (
            <table>
              <thead><tr><th>Hoạt động đã tham gia</th><th>Thời gian</th><th>DRL</th></tr></thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.attendanceId}><td>{e.eventTitle}</td><td>{fmt(e.checkinAt)}</td><td>{e.drlAwarded ?? '—'}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          {ref.approvedAttendances.length > 5 && (
            <button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Thu gọn' : `Xem tất cả ${ref.approvedAttendances.length} lượt`}</button>
          )}
        </>
      )}
    </div>
  );
}
