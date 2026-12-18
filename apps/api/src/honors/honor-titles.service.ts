// Quan ly danh hieu theo nam hoc va bo tieu chi (CN 2.1): CRUD, doi thu tu, sao chep tu nam truoc, khoa so / mo khoa dot xet.
// Danh hieu khong gan don vi: moi tai khoan duoc xem, chi Doan truong duoc sua (@Roles o controller + kiem lai o day).
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AcademicYear } from '../activities/entities/academic-year.entity';
import { AuditService } from '../audit/audit.service';
import { CurrentUser } from '../common/current-user';
import { Err, isDuplicateError, isForeignKeyError } from '../common/errors';
import { HonorCriterion, HonorTitle } from './entities';
import { assertCriterionFlags, assertPermutation, assertTitleDates, criterionKind } from './honor-title-rules';
import {
  CopyHonorTitlesDto, CopyHonorTitlesResultDto, CreateHonorCriterionDto, CreateHonorTitleDto, HONOR_MAX_CRITERIA,
  HonorCriterionDto, HonorTitleDetailDto, UpdateHonorCriterionDto, UpdateHonorTitleDto,
} from './honor-titles.dto';

const DUP_CODE = 'Năm học này đã có danh hiệu cùng mã.';
const TITLE_FIELDS = ['code', 'name', 'description', 'submissionOpenAt', 'submissionCloseAt', 'reviewCloseAt'] as const;
const CRITERION_FIELDS = ['name', 'description', 'isRequired', 'isHard', 'maxFiles'] as const;

// chi dua truong an toan vao audit
const titleView = (t: HonorTitle) => ({
  academicYearId: t.academicYearId, code: t.code, name: t.name, submissionOpenAt: t.submissionOpenAt,
  submissionCloseAt: t.submissionCloseAt, reviewCloseAt: t.reviewCloseAt, locked: t.lockedAt !== null,
});
const criterionView = (c: HonorCriterion) => ({
  titleId: c.titleId, sortOrder: c.sortOrder, name: c.name, isRequired: c.isRequired, isHard: c.isHard, maxFiles: c.maxFiles,
});
const toCriterionDto = (c: HonorCriterion): HonorCriterionDto => ({
  id: c.id, sortOrder: c.sortOrder, name: c.name, description: c.description, isRequired: c.isRequired, isHard: c.isHard,
  kind: criterionKind(c), maxFiles: c.maxFiles,
});

@Injectable()
export class HonorTitlesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly audit: AuditService,
  ) {}

  async get(id: string): Promise<HonorTitleDetailDto> {
    return this.detail(this.ds.manager, id);
  }

  async create(actor: CurrentUser, dto: CreateHonorTitleDto): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    const dates = {
      submissionOpenAt: dto.submissionOpenAt ?? null, submissionCloseAt: dto.submissionCloseAt ?? null, reviewCloseAt: dto.reviewCloseAt ?? null,
    };
    assertTitleDates(dates);
    const id = randomUUID();
    const t = await this.ds.transaction(async (m) => {
      await this.lockYear(m, dto.academicYearId);
      const row = m.getRepository(HonorTitle).create({
        id, academicYearId: dto.academicYearId, code: dto.code, name: dto.name, description: dto.description ?? null,
        ...dates, lockedAt: null, lockedBy: null,
      });
      try {
        await m.getRepository(HonorTitle).insert(row);
      } catch (e) {
        if (isDuplicateError(e)) throw Err.conflict('HONOR_TITLE_EXISTS', DUP_CODE);
        throw e;
      }
      return row;
    });
    await this.audit.log(actor, 'HONOR_TITLE_CREATE', 'honor_title', id, { after: titleView(t) });
    return this.get(id);
  }

  async update(actor: CurrentUser, id: string, dto: UpdateHonorTitleDto): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    if (TITLE_FIELDS.every((k) => dto[k] === undefined)) throw Err.bad('NO_CHANGES', 'Không có thông tin nào thay đổi.');
    const { before, after } = await this.ds.transaction(async (m) => {
      const t = await this.lockEditableTitle(m, id);
      const before = titleView(t);
      for (const k of TITLE_FIELDS) {
        if (dto[k] !== undefined) (t as any)[k] = dto[k];
      }
      assertTitleDates(t);
      try {
        await m.getRepository(HonorTitle).save(t);
      } catch (e) {
        if (isDuplicateError(e)) throw Err.conflict('HONOR_TITLE_EXISTS', DUP_CODE);
        throw e;
      }
      return { before, after: titleView(t) };
    });
    await this.audit.log(actor, 'HONOR_TITLE_UPDATE', 'honor_title', id, { before, after });
    return this.get(id);
  }

  // [NV] chi xoa duoc danh hieu chua co ho so dang ky / ban phat hanh (FK RESTRICT)
  async remove(actor: CurrentUser, id: string): Promise<void> {
    assertAdmin(actor);
    const before = await this.ds.transaction(async (m) => {
      const t = await this.lockEditableTitle(m, id);
      try {
        await m.getRepository(HonorTitle).delete({ id });
      } catch (e) {
        if (isForeignKeyError(e)) {
          throw Err.conflict('HONOR_TITLE_IN_USE', 'Danh hiệu đã có hồ sơ đăng ký, không xóa được.');
        }
        throw e;
      }
      return titleView(t);
    });
    await this.audit.log(actor, 'HONOR_TITLE_DELETE', 'honor_title', id, { before });
  }

  async addCriterion(actor: CurrentUser, titleId: string, dto: CreateHonorCriterionDto): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    const flags = { isRequired: dto.isRequired ?? true, isHard: dto.isHard ?? false };
    assertCriterionFlags(flags);
    const id = randomUUID();
    const c = await this.ds.transaction(async (m) => {
      await this.lockEditableTitle(m, titleId);
      const [{ n, maxOrder }] = await m.query(
        'SELECT COUNT(*) AS n, COALESCE(MAX(sort_order), 0) AS maxOrder FROM honor_criteria WHERE title_id = ?',
        [titleId],
      );
      if (Number(n) >= HONOR_MAX_CRITERIA) {
        throw Err.conflict('TOO_MANY_CRITERIA', `Mỗi danh hiệu tối đa ${HONOR_MAX_CRITERIA} tiêu chí.`);
      }
      const row = m.getRepository(HonorCriterion).create({
        id, titleId, sortOrder: Number(maxOrder) + 1, name: dto.name, description: dto.description ?? null,
        ...flags, maxFiles: dto.maxFiles ?? 3,
      });
      await m.getRepository(HonorCriterion).insert(row);
      return row;
    });
    await this.audit.log(actor, 'HONOR_CRITERION_CREATE', 'honor_criterion', id, { after: criterionView(c) });
    return this.get(titleId);
  }

  async updateCriterion(
    actor: CurrentUser, titleId: string, criterionId: string, dto: UpdateHonorCriterionDto,
  ): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    if (CRITERION_FIELDS.every((k) => dto[k] === undefined)) throw Err.bad('NO_CHANGES', 'Không có thông tin nào thay đổi.');
    const { before, after } = await this.ds.transaction(async (m) => {
      await this.lockEditableTitle(m, titleId);
      const c = await this.lockCriterion(m, titleId, criterionId);
      const before = criterionView(c);
      for (const k of CRITERION_FIELDS) {
        if (dto[k] !== undefined) (c as any)[k] = dto[k];
      }
      assertCriterionFlags(c);
      await m.getRepository(HonorCriterion).save(c);
      return { before, after: criterionView(c) };
    });
    await this.audit.log(actor, 'HONOR_CRITERION_UPDATE', 'honor_criterion', criterionId, { before, after });
    return this.get(titleId);
  }

  async removeCriterion(actor: CurrentUser, titleId: string, criterionId: string): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    const before = await this.ds.transaction(async (m) => {
      await this.lockEditableTitle(m, titleId);
      const c = await this.lockCriterion(m, titleId, criterionId);
      try {
        await m.getRepository(HonorCriterion).delete({ id: criterionId });
      } catch (e) {
        if (isForeignKeyError(e)) {
          throw Err.conflict('HONOR_CRITERION_IN_USE', 'Tiêu chí đã có hồ sơ khai báo, không xóa được.');
        }
        throw e;
      }
      return criterionView(c);
    });
    await this.audit.log(actor, 'HONOR_CRITERION_DELETE', 'honor_criterion', criterionId, { before });
    return this.get(titleId);
  }

  // [NV] danh so lai 1..n theo dung thu tu gui len
  async reorderCriteria(actor: CurrentUser, titleId: string, ids: string[]): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    const { before, after } = await this.ds.transaction(async (m) => {
      await this.lockEditableTitle(m, titleId);
      const rows = await m.getRepository(HonorCriterion).find({
        where: { titleId }, order: { sortOrder: 'ASC', createdAt: 'ASC' }, lock: { mode: 'pessimistic_write' },
      });
      assertPermutation(rows.map((r) => r.id), ids);
      for (const [i, id] of ids.entries()) {
        await m.getRepository(HonorCriterion).update({ id }, { sortOrder: i + 1 });
      }
      return { before: rows.map((r) => r.id), after: ids };
    });
    await this.audit.log(actor, 'HONOR_CRITERIA_REORDER', 'honor_title', titleId, { before, after });
    return this.get(titleId);
  }

  // [NV] sao chep danh hieu + bo tieu chi sang nam hoc moi; khong chep moc thoi gian va trang thai khoa so.
  // Ma da co o nam dich thi bo qua (bao lai trong "skipped") de goi lai nhieu lan van an toan.
  async copy(actor: CurrentUser, dto: CopyHonorTitlesDto): Promise<CopyHonorTitlesResultDto> {
    assertAdmin(actor);
    if (dto.fromAcademicYearId === dto.toAcademicYearId) {
      throw Err.bad('SAME_ACADEMIC_YEAR', 'Năm học nguồn và năm học đích phải khác nhau.');
    }
    const { createdIds, skipped, logs } = await this.ds.transaction(async (m) => {
      const from = await m.getRepository(AcademicYear).findOne({ where: { id: dto.fromAcademicYearId } });
      if (!from) throw Err.notFound('năm học nguồn');
      await this.lockYear(m, dto.toAcademicYearId);
      const sources = await m.getRepository(HonorTitle).find({ where: { academicYearId: from.id }, order: { code: 'ASC' } });
      let picked = sources;
      if (dto.titleIds) {
        const byId = new Map(sources.map((s) => [s.id, s]));
        if (dto.titleIds.some((id) => !byId.has(id))) {
          throw Err.bad('INVALID_TITLE', 'Có danh hiệu không thuộc năm học nguồn.');
        }
        picked = dto.titleIds.map((id) => byId.get(id)!);
      }
      if (picked.length === 0) throw Err.bad('NOTHING_TO_COPY', 'Năm học nguồn chưa có danh hiệu nào để sao chép.');

      const existing = new Set<string>(
        (await m.query('SELECT code FROM honor_titles WHERE academic_year_id = ? FOR UPDATE', [dto.toAcademicYearId]))
          .map((r: { code: string }) => r.code),
      );
      const createdIds: string[] = [];
      const skipped: CopyHonorTitlesResultDto['skipped'] = [];
      const logs: { id: string; after: unknown }[] = [];
      for (const s of picked) {
        if (existing.has(s.code)) {
          skipped.push({ sourceTitleId: s.id, code: s.code, reason: 'Năm học đích đã có danh hiệu cùng mã.' });
          continue;
        }
        const id = randomUUID();
        await m.getRepository(HonorTitle).insert({
          id, academicYearId: dto.toAcademicYearId, code: s.code, name: s.name, description: s.description,
          submissionOpenAt: null, submissionCloseAt: null, reviewCloseAt: null, lockedAt: null, lockedBy: null,
        });
        const criteria = await m.getRepository(HonorCriterion).find({
          where: { titleId: s.id }, order: { sortOrder: 'ASC', createdAt: 'ASC' },
        });
        if (criteria.length) {
          await m.getRepository(HonorCriterion).insert(
            criteria.map((c, i) => ({
              id: randomUUID(), titleId: id, sortOrder: i + 1, name: c.name, description: c.description,
              isRequired: c.isRequired, isHard: c.isHard, maxFiles: c.maxFiles,
            })),
          );
        }
        existing.add(s.code);
        createdIds.push(id);
        logs.push({
          id,
          after: { academicYearId: dto.toAcademicYearId, code: s.code, name: s.name, sourceTitleId: s.id, criteriaCount: criteria.length },
        });
      }
      return { createdIds, skipped, logs };
    });
    for (const l of logs) await this.audit.log(actor, 'HONOR_TITLE_COPY', 'honor_title', l.id, { after: l.after });
    const created: HonorTitleDetailDto[] = [];
    for (const id of createdIds) created.push(await this.get(id));
    return { created, skipped };
  }

  // [BM][NV] khoa so dot xet: chi Doan truong, bat buoc ly do, ghi audit. Da khoa thi moi thao tac sua deu bi chan (409).
  async setLocked(actor: CurrentUser, id: string, locked: boolean, reason: string): Promise<HonorTitleDetailDto> {
    assertAdmin(actor);
    const { before, after } = await this.ds.transaction(async (m) => {
      const t = await m.getRepository(HonorTitle).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!t) throw Err.notFound('danh hiệu');
      if (locked === (t.lockedAt !== null)) {
        throw Err.conflict('INVALID_STATE', locked ? 'Đợt xét danh hiệu đã khóa sổ.' : 'Đợt xét danh hiệu đang mở.');
      }
      const before = titleView(t);
      t.lockedAt = locked ? new Date() : null;
      t.lockedBy = locked ? actor.id : null;
      await m.getRepository(HonorTitle).save(t);
      return { before, after: titleView(t) };
    });
    await this.audit.log(actor, locked ? 'HONOR_TITLE_LOCK' : 'HONOR_TITLE_UNLOCK', 'honor_title', id, { before, after, reason });
    return this.get(id);
  }

  // khoa dong danh hieu + kiem tra con sua duoc: dot xet chua khoa so va nam hoc chua khoa so
  private async lockEditableTitle(m: EntityManager, id: string): Promise<HonorTitle> {
    const t = await m.getRepository(HonorTitle).findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
    if (!t) throw Err.notFound('danh hiệu');
    if (t.lockedAt) throw Err.conflict('HONOR_TITLE_LOCKED', 'Đợt xét danh hiệu đã khóa sổ, mở khóa trước khi sửa.');
    await this.lockYear(m, t.academicYearId);
    return t;
  }

  private async lockCriterion(m: EntityManager, titleId: string, id: string): Promise<HonorCriterion> {
    const c = await m.getRepository(HonorCriterion).findOne({ where: { id, titleId }, lock: { mode: 'pessimistic_write' } });
    if (!c) throw Err.notFound('tiêu chí');
    return c;
  }

  // khoa chia se nam hoc de khong ai khoa so nam hoc giua chung
  private async lockYear(m: EntityManager, yearId: string): Promise<AcademicYear> {
    const y = await m.getRepository(AcademicYear).findOne({ where: { id: yearId }, lock: { mode: 'pessimistic_read' } });
    if (!y) throw Err.notFound('năm học');
    if (y.lockedAt) throw Err.conflict('YEAR_LOCKED', 'Năm học đã khóa sổ, không thêm hay sửa danh hiệu được.');
    return y;
  }

  private async detail(m: EntityManager, id: string): Promise<HonorTitleDetailDto> {
    const t = await m.getRepository(HonorTitle).findOne({ where: { id }, relations: { academicYear: true } });
    if (!t || !t.academicYear) throw Err.notFound('danh hiệu');
    const criteria = await m.getRepository(HonorCriterion).find({ where: { titleId: id }, order: { sortOrder: 'ASC', createdAt: 'ASC' } });
    const [{ n }] = await m.query('SELECT COUNT(*) AS n FROM honor_applications WHERE title_id = ?', [id]);
    return {
      id: t.id, code: t.code, name: t.name, description: t.description,
      academicYear: { id: t.academicYear.id, name: t.academicYear.name, locked: t.academicYear.lockedAt !== null },
      submissionOpenAt: t.submissionOpenAt, submissionCloseAt: t.submissionCloseAt, reviewCloseAt: t.reviewCloseAt,
      locked: t.lockedAt !== null, lockedAt: t.lockedAt, lockedBy: t.lockedBy, applicationCount: Number(n),
      criteria: criteria.map(toCriterionDto),
    };
  }
}

// [BM] lop bao ve thu hai ngoai @Roles o controller
function assertAdmin(actor: CurrentUser): void {
  if (actor.role !== 'SCHOOL_ADMIN') throw Err.forbidden();
}
