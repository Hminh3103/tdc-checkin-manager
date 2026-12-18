// Test danh hieu theo nam hoc & bo tieu chi (CN 2.1): CRUD, doi thu tu, sao chep tu nam truoc, khoa so / mo khoa,
// phan quyen (chi Doan truong sua), chan sua khi da khoa so, audit
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { as, createTestApp, login, makeUser, resetDb, Session, unitId } from './helpers';

describe('Danh hieu & bo tieu chi', () => {
  let app: INestApplication;
  let ds: DataSource;
  let admin: Session;
  let cntt: Session;
  let Y1: string;
  let Y2: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    ds = await resetDb(app);
    await makeUser(ds, { email: 'admin@tdc.edu.vn', role: 'SCHOOL_ADMIN' });
    await makeUser(ds, { email: 'cntt@tdc.edu.vn', unit: 'CNTT' });
    admin = await login(app, 'admin@tdc.edu.vn');
    cntt = await login(app, 'cntt@tdc.edu.vn');
    Y1 = await makeYear('2025-2026', '2025-09-01');
    Y2 = await makeYear('2026-2027', '2026-09-01');
  });

  async function makeYear(name: string, start: string): Promise<string> {
    const id = randomUUID();
    const end = `${Number(start.slice(0, 4)) + 1}-08-31`;
    await ds.query('INSERT INTO academic_years (id, name, start_date, end_date) VALUES (?, ?, ?, ?)', [id, name, start, end]);
    return id;
  }

  const api = (s: Session) => as(app, s);
  const put = (s: Session, u: string) => request(app.getHttpServer()).put(u).set('Authorization', `Bearer ${s.token}`);
  const base = '/api/admin/honors/titles';
  const makeTitle = async (o: Record<string, unknown> = {}) =>
    (await api(admin).post(base).send({ academicYearId: Y1, code: 'sv5t', name: 'Sinh viên 5 tốt', ...o }).expect(201)).body;
  const addCriterion = async (titleId: string, o: Record<string, unknown> = {}) =>
    (await api(admin).post(`${base}/${titleId}/criteria`).send({ name: 'Đạo đức tốt', ...o }).expect(201)).body;
  const audit = async (action: string) =>
    ds.query('SELECT entity_id AS entityId, reason FROM audit_logs WHERE action = ? ORDER BY created_at', [action]);

  describe('CRUD danh hieu', () => {
    it('tao, xem, sua, xoa danh hieu; chuan hoa ma; ghi audit', async () => {
      const t = await makeTitle({
        description: 'Danh hiệu cấp trường',
        submissionOpenAt: '2026-03-01T08:00:00+07:00', submissionCloseAt: '2026-03-15T17:00:00+07:00',
      });
      expect(t).toMatchObject({ code: 'SV5T', name: 'Sinh viên 5 tốt', locked: false, criteria: [], applicationCount: 0 });
      expect(t.academicYear).toEqual({ id: Y1, name: '2025-2026', locked: false });

      // quan ly khoa duoc xem (can bo tieu chi de khai ho so)
      await api(cntt).get(`${base}/${t.id}`).expect(200);

      const upd = await api(admin).patch(`${base}/${t.id}`).send({ name: 'Sinh viên 5 tốt cấp trường', description: '' }).expect(200);
      expect(upd.body).toMatchObject({ name: 'Sinh viên 5 tốt cấp trường', description: null });

      await api(admin).del(`${base}/${t.id}`).expect(204);
      await api(admin).get(`${base}/${t.id}`).expect(404);
      expect(await audit('HONOR_TITLE_CREATE')).toHaveLength(1);
      expect(await audit('HONOR_TITLE_UPDATE')).toHaveLength(1);
      expect(await audit('HONOR_TITLE_DELETE')).toHaveLength(1);
    });

    it('validate: ma sai, thieu ten, moc thoi gian nguoc, nam hoc khong ton tai, khong co thay doi', async () => {
      await api(admin).post(base).send({ academicYearId: Y1, code: 'SV 5T!', name: 'X' }).expect(400);
      await api(admin).post(base).send({ academicYearId: Y1, code: 'SV5T' }).expect(400);
      await api(admin).post(base).send({ academicYearId: Y1, code: 'SV5T', name: 'Sinh viên 5 tốt', submissionOpenAt: '2026-03-01' }).expect(400);
      const bad = await api(admin).post(base).send({
        academicYearId: Y1, code: 'SV5T', name: 'Sinh viên 5 tốt',
        submissionOpenAt: '2026-03-15T00:00:00Z', submissionCloseAt: '2026-03-01T00:00:00Z',
      }).expect(400);
      expect(bad.body.code).toBe('INVALID_DATES');
      await api(admin).post(base).send({ academicYearId: randomUUID(), code: 'SV5T', name: 'Sinh viên 5 tốt' }).expect(404);
      const t = await makeTitle();
      expect((await api(admin).patch(`${base}/${t.id}`).send({}).expect(400)).body.code).toBe('NO_CHANGES');
      await api(admin).get(`${base}/khong-phai-uuid`).expect(400);
    });

    it('trung ma trong cung nam hoc -> 409; khac nam hoc duoc', async () => {
      await makeTitle();
      expect((await api(admin).post(base).send({ academicYearId: Y1, code: 'SV5T', name: 'Trùng' }).expect(409)).body.code).toBe('HONOR_TITLE_EXISTS');
      await api(admin).post(base).send({ academicYearId: Y2, code: 'SV5T', name: 'Sinh viên 5 tốt' }).expect(201);
    });

    it('nam hoc da khoa so -> khong them / sua danh hieu (409)', async () => {
      const t = await makeTitle();
      await ds.query('UPDATE academic_years SET locked_at = NOW() WHERE id = ?', [Y1]);
      expect((await api(admin).post(base).send({ academicYearId: Y1, code: 'TN', name: 'Thanh niên tiên tiến' }).expect(409)).body.code)
        .toBe('YEAR_LOCKED');
      await api(admin).patch(`${base}/${t.id}`).send({ name: 'Đổi tên' }).expect(409);
    });

    it('danh hieu da co ho so dang ky -> khong xoa duoc (409)', async () => {
      const t = await makeTitle();
      const CNTT = await unitId(ds, 'CNTT');
      const p = (await api(cntt).post('/api/admin/honors/profiles')
        .send({ mssv: '24211TM1001', fullName: 'Nguyễn Văn An', className: 'CD24TT1', facultyUnitId: CNTT }).expect(201)).body;
      await api(cntt).post(`/api/admin/honors/profiles/${p.id}/applications`).send({ titleId: t.id }).expect(201);
      expect((await api(admin).del(`${base}/${t.id}`).expect(409)).body.code).toBe('HONOR_TITLE_IN_USE');
      expect((await api(admin).get(`${base}/${t.id}`).expect(200)).body.applicationCount).toBe(1);
    });
  });

  describe('Bo tieu chi', () => {
    it('them tieu chi bat buoc / khuyen khich / cung, so anh toi da, thu tu tu tang', async () => {
      const t = await makeTitle();
      await addCriterion(t.id, { name: 'Đạo đức tốt', isHard: true, maxFiles: 2 });
      await addCriterion(t.id, { name: 'Học tập tốt', isRequired: true });
      const last = await addCriterion(t.id, { name: 'Tình nguyện tốt', isRequired: false, maxFiles: 0 });
      expect(last.criteria.map((c: any) => [c.name, c.sortOrder, c.kind, c.maxFiles])).toEqual([
        ['Đạo đức tốt', 1, 'HARD', 2],
        ['Học tập tốt', 2, 'REQUIRED', 3],
        ['Tình nguyện tốt', 3, 'ENCOURAGED', 0],
      ]);
      expect(await audit('HONOR_CRITERION_CREATE')).toHaveLength(3);
    });

    it('validate tieu chi: cung ma khong bat buoc, so anh vuot gioi han, ten rong', async () => {
      const t = await makeTitle();
      const r = await api(admin).post(`${base}/${t.id}/criteria`).send({ name: 'Đạo đức', isHard: true, isRequired: false }).expect(400);
      expect(r.body.code).toBe('INVALID_CRITERION');
      await api(admin).post(`${base}/${t.id}/criteria`).send({ name: 'Đạo đức', maxFiles: 11 }).expect(400);
      await api(admin).post(`${base}/${t.id}/criteria`).send({ name: 'Đạo đức', maxFiles: -1 }).expect(400);
      await api(admin).post(`${base}/${t.id}/criteria`).send({ name: ' ' }).expect(400);
      // sua thanh khuyen khich trong khi van la tieu chi cung -> 400
      const c = (await addCriterion(t.id, { isHard: true })).criteria[0];
      await api(admin).patch(`${base}/${t.id}/criteria/${c.id}`).send({ isRequired: false }).expect(400);
      const ok = await api(admin).patch(`${base}/${t.id}/criteria/${c.id}`).send({ isRequired: false, isHard: false, maxFiles: 5 }).expect(200);
      expect(ok.body.criteria[0]).toMatchObject({ kind: 'ENCOURAGED', maxFiles: 5 });
      // tieu chi khong thuoc danh hieu -> 404
      const other = await makeTitle({ code: 'TN', name: 'Thanh niên tiên tiến' });
      await api(admin).patch(`${base}/${other.id}/criteria/${c.id}`).send({ name: 'Khác' }).expect(404);
    });

    it('doi thu tu: hoan vi day du; thieu / la -> 400', async () => {
      const t = await makeTitle();
      await addCriterion(t.id, { name: 'A1' });
      await addCriterion(t.id, { name: 'B2' });
      const [a, b, c] = (await addCriterion(t.id, { name: 'C3' })).criteria.map((x: any) => x.id);
      const res = await put(admin, `${base}/${t.id}/criteria/order`).send({ criterionIds: [c, a, b] }).expect(200);
      expect(res.body.criteria.map((x: any) => [x.name, x.sortOrder])).toEqual([['C3', 1], ['A1', 2], ['B2', 3]]);
      expect((await put(admin, `${base}/${t.id}/criteria/order`).send({ criterionIds: [a, b] }).expect(400)).body.code).toBe('INVALID_ORDER');
      await put(admin, `${base}/${t.id}/criteria/order`).send({ criterionIds: [a, b, randomUUID()] }).expect(400);
      await put(admin, `${base}/${t.id}/criteria/order`).send({ criterionIds: [a, a, b] }).expect(400);
      expect(await audit('HONOR_CRITERIA_REORDER')).toHaveLength(1);
    });

    it('xoa tieu chi', async () => {
      const t = await makeTitle();
      const c = (await addCriterion(t.id)).criteria[0];
      const res = await api(admin).del(`${base}/${t.id}/criteria/${c.id}`).expect(200);
      expect(res.body.criteria).toEqual([]);
      expect(await audit('HONOR_CRITERION_DELETE')).toHaveLength(1);
    });
  });

  describe('Phan quyen', () => {
    it('quan ly khoa chi xem, moi thao tac sua deu 403', async () => {
      const t = await makeTitle();
      const c = (await addCriterion(t.id)).criteria[0];
      const m = api(cntt);
      await m.post(base).send({ academicYearId: Y1, code: 'TN', name: 'Thanh niên tiên tiến' }).expect(403);
      await m.patch(`${base}/${t.id}`).send({ name: 'Đổi' }).expect(403);
      await m.del(`${base}/${t.id}`).expect(403);
      await m.post(`${base}/${t.id}/criteria`).send({ name: 'Mới' }).expect(403);
      await m.patch(`${base}/${t.id}/criteria/${c.id}`).send({ name: 'Đổi' }).expect(403);
      await m.del(`${base}/${t.id}/criteria/${c.id}`).expect(403);
      await put(cntt, `${base}/${t.id}/criteria/order`).send({ criterionIds: [c.id] }).expect(403);
      await m.post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2 }).expect(403);
      await m.post(`${base}/${t.id}/lock`).send({ reason: 'Chốt kết quả' }).expect(403);
      await m.post(`${base}/${t.id}/unlock`).send({ reason: 'Mở lại' }).expect(403);
      // khong dang nhap -> 401
      await request(app.getHttpServer()).get(`${base}/${t.id}`).expect(401);
      const after = (await api(admin).get(`${base}/${t.id}`).expect(200)).body;
      expect(after).toMatchObject({ name: 'Sinh viên 5 tốt', locked: false });
      expect(after.criteria).toHaveLength(1);
    });
  });

  describe('Sao chep tu nam truoc', () => {
    it('chep danh hieu + tieu chi (giu thu tu, loai, so anh), khong chep moc thoi gian va khoa so', async () => {
      const t = await makeTitle({ submissionOpenAt: '2026-03-01T08:00:00+07:00' });
      await addCriterion(t.id, { name: 'Đạo đức tốt', isHard: true, maxFiles: 2 });
      await addCriterion(t.id, { name: 'Tình nguyện tốt', isRequired: false });
      await api(admin).post(`${base}/${t.id}/lock`).send({ reason: 'Chốt kết quả năm cũ' }).expect(200);
      const t2 = await makeTitle({ code: 'TN', name: 'Thanh niên tiên tiến' });

      const res = await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2 }).expect(201);
      expect(res.body.skipped).toEqual([]);
      expect(res.body.created.map((x: any) => x.code)).toEqual(['SV5T', 'TN']);
      const copy = res.body.created[0];
      expect(copy.id).not.toBe(t.id);
      expect(copy).toMatchObject({ academicYear: { id: Y2 }, name: 'Sinh viên 5 tốt', locked: false, submissionOpenAt: null });
      expect(copy.criteria.map((c: any) => [c.name, c.sortOrder, c.kind, c.maxFiles])).toEqual([
        ['Đạo đức tốt', 1, 'HARD', 2],
        ['Tình nguyện tốt', 2, 'ENCOURAGED', 3],
      ]);
      expect(res.body.created[1].criteria).toEqual([]);

      // ban sao doc lap: sua ban moi khong anh huong nam cu
      await api(admin).patch(`${base}/${copy.id}/criteria/${copy.criteria[0].id}`).send({ name: 'Đạo đức tốt (mới)' }).expect(200);
      const old = (await api(admin).get(`${base}/${t.id}`).expect(200)).body;
      expect(old.criteria[0].name).toBe('Đạo đức tốt');
      expect(old.criteria[0].id).not.toBe(copy.criteria[0].id);
      expect((await api(admin).get(`${base}/${t2.id}`).expect(200)).body.academicYear.id).toBe(Y1);

      const logs = await audit('HONOR_TITLE_COPY');
      expect(logs.map((l: any) => l.entityId).sort()).toEqual(res.body.created.map((x: any) => x.id).sort());
    });

    it('chi chep danh hieu chon; ma da co o nam dich thi bo qua; goi lai an toan', async () => {
      const t = await makeTitle();
      const t2 = await makeTitle({ code: 'TN', name: 'Thanh niên tiên tiến' });
      const one = await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2, titleIds: [t2.id] }).expect(201);
      expect(one.body.created.map((x: any) => x.code)).toEqual(['TN']);
      const again = await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2 }).expect(201);
      expect(again.body.created.map((x: any) => x.code)).toEqual(['SV5T']);
      expect(again.body.skipped).toEqual([expect.objectContaining({ sourceTitleId: t2.id, code: 'TN' })]);
      const [{ n }] = await ds.query('SELECT COUNT(*) AS n FROM honor_titles WHERE academic_year_id = ?', [Y2]);
      expect(Number(n)).toBe(2);
      expect(t.id).toBeTruthy();
    });

    it('validate sao chep: cung nam, nam khong ton tai, danh hieu khong thuoc nam nguon, nam nguon rong, nam dich khoa so', async () => {
      const t = await makeTitle();
      expect((await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y1 }).expect(400)).body.code)
        .toBe('SAME_ACADEMIC_YEAR');
      await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: randomUUID(), toAcademicYearId: Y2 }).expect(404);
      await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: randomUUID() }).expect(404);
      const other = (await api(admin).post(base).send({ academicYearId: Y2, code: 'X', name: 'Danh hiệu khác' }).expect(201)).body;
      expect((await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2, titleIds: [other.id] }).expect(400)).body.code)
        .toBe('INVALID_TITLE');
      const Y3 = await makeYear('2027-2028', '2027-09-01');
      expect((await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y3, toAcademicYearId: Y2 }).expect(400)).body.code)
        .toBe('NOTHING_TO_COPY');
      await ds.query('UPDATE academic_years SET locked_at = NOW() WHERE id = ?', [Y2]);
      expect((await api(admin).post(`${base}/copy`).send({ fromAcademicYearId: Y1, toAcademicYearId: Y2 }).expect(409)).body.code)
        .toBe('YEAR_LOCKED');
      expect(t.id).toBeTruthy();
    });
  });

  describe('Khoa so / mo khoa dot xet', () => {
    it('khoa so bat buoc ly do, ghi audit kem ly do; khoa lai -> 409', async () => {
      const t = await makeTitle();
      await api(admin).post(`${base}/${t.id}/lock`).send({}).expect(400);
      await api(admin).post(`${base}/${t.id}/lock`).send({ reason: '  ' }).expect(400);
      const res = await api(admin).post(`${base}/${t.id}/lock`).send({ reason: 'Chốt kết quả đợt 1' }).expect(200);
      expect(res.body).toMatchObject({ locked: true, lockedBy: admin.id });
      expect(res.body.lockedAt).toBeTruthy();
      expect((await api(admin).post(`${base}/${t.id}/lock`).send({ reason: 'Khóa lần hai' }).expect(409)).body.code).toBe('INVALID_STATE');
      expect(await audit('HONOR_TITLE_LOCK')).toEqual([{ entityId: t.id, reason: 'Chốt kết quả đợt 1' }]);
    });

    it('da khoa so -> chan moi thao tac sua danh hieu & tieu chi (409); mo khoa thi sua lai duoc', async () => {
      const t = await makeTitle();
      const c = (await addCriterion(t.id)).criteria[0];
      await api(admin).post(`${base}/${t.id}/lock`).send({ reason: 'Chốt kết quả' }).expect(200);

      const blocked = [
        await api(admin).patch(`${base}/${t.id}`).send({ name: 'Đổi tên' }),
        await api(admin).del(`${base}/${t.id}`),
        await api(admin).post(`${base}/${t.id}/criteria`).send({ name: 'Tiêu chí mới' }),
        await api(admin).patch(`${base}/${t.id}/criteria/${c.id}`).send({ maxFiles: 5 }),
        await api(admin).del(`${base}/${t.id}/criteria/${c.id}`),
        await put(admin, `${base}/${t.id}/criteria/order`).send({ criterionIds: [c.id] }),
      ];
      for (const r of blocked) {
        expect(r.status).toBe(409);
        expect(r.body.code).toBe('HONOR_TITLE_LOCKED');
      }
      // dang ky ho so moi cung bi chan (logic san co cua CN 1)
      const CNTT = await unitId(ds, 'CNTT');
      const p = (await api(cntt).post('/api/admin/honors/profiles')
        .send({ mssv: '24211TM1001', fullName: 'Nguyễn Văn An', className: 'CD24TT1', facultyUnitId: CNTT }).expect(201)).body;
      await api(cntt).post(`/api/admin/honors/profiles/${p.id}/applications`).send({ titleId: t.id }).expect(409);

      const still = (await api(admin).get(`${base}/${t.id}`).expect(200)).body;
      expect(still).toMatchObject({ name: 'Sinh viên 5 tốt', locked: true });
      expect(still.criteria).toEqual([expect.objectContaining({ id: c.id, maxFiles: 3 })]);

      await api(admin).post(`${base}/${t.id}/unlock`).send({}).expect(400);
      const open = await api(admin).post(`${base}/${t.id}/unlock`).send({ reason: 'Bổ sung tiêu chí' }).expect(200);
      expect(open.body).toMatchObject({ locked: false, lockedAt: null, lockedBy: null });
      expect((await api(admin).post(`${base}/${t.id}/unlock`).send({ reason: 'Mở lần hai' }).expect(409)).body.code).toBe('INVALID_STATE');
      await api(admin).patch(`${base}/${t.id}/criteria/${c.id}`).send({ maxFiles: 5 }).expect(200);
      expect(await audit('HONOR_TITLE_UNLOCK')).toEqual([{ entityId: t.id, reason: 'Bổ sung tiêu chí' }]);
    });

    it('khoa so danh hieu khong ton tai -> 404', async () => {
      await api(admin).post(`${base}/${randomUUID()}/lock`).send({ reason: 'Chốt kết quả' }).expect(404);
    });
  });
});
