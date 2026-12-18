// /api/admin/honors/titles - danh hieu theo nam hoc & bo tieu chi (CN 2.1). Xem: ca hai vai tro; sua / sao chep / khoa so: Doan truong.
// GET danh sach danh hieu nam o HonorProfilesController (GET admin/honors/titles).
import { Body, Controller, Delete, Get, Header, HttpCode, Param, ParseUUIDPipe, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser as CurrentUserType } from '../common/current-user';
import { CurrentUser, Roles } from '../common/decorators';
import { ReasonDto } from '../common/dto/reason.dto';
import {
  CopyHonorTitlesDto, CreateHonorCriterionDto, CreateHonorTitleDto, ReorderCriteriaDto, UpdateHonorCriterionDto, UpdateHonorTitleDto,
} from './honor-titles.dto';
import { HonorTitlesService } from './honor-titles.service';

@Controller('admin/honors/titles')
export class HonorTitlesController {
  constructor(private readonly titles: HonorTitlesService) {}

  @Roles('SCHOOL_ADMIN')
  @Post()
  create(@CurrentUser() u: CurrentUserType, @Body() dto: CreateHonorTitleDto) {
    return this.titles.create(u, dto);
  }

  // duong dan tinh dat truoc ":id"
  @Roles('SCHOOL_ADMIN')
  @Post('copy')
  copy(@CurrentUser() u: CurrentUserType, @Body() dto: CopyHonorTitlesDto) {
    return this.titles.copy(u, dto);
  }

  @Header('Cache-Control', 'no-store')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.titles.get(id);
  }

  @Roles('SCHOOL_ADMIN')
  @Patch(':id')
  update(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateHonorTitleDto) {
    return this.titles.update(u, id, dto);
  }

  @Roles('SCHOOL_ADMIN')
  @Delete(':id') @HttpCode(204)
  remove(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string) {
    return this.titles.remove(u, id);
  }

  @Roles('SCHOOL_ADMIN')
  @Post(':id/lock') @HttpCode(200)
  lock(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.titles.setLocked(u, id, true, dto.reason);
  }

  @Roles('SCHOOL_ADMIN')
  @Post(':id/unlock') @HttpCode(200)
  unlock(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReasonDto) {
    return this.titles.setLocked(u, id, false, dto.reason);
  }

  @Roles('SCHOOL_ADMIN')
  @Post(':id/criteria')
  addCriterion(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateHonorCriterionDto) {
    return this.titles.addCriterion(u, id, dto);
  }

  // thu tu dat truoc ":criterionId"
  @Roles('SCHOOL_ADMIN')
  @Put(':id/criteria/order')
  reorder(@CurrentUser() u: CurrentUserType, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReorderCriteriaDto) {
    return this.titles.reorderCriteria(u, id, dto.criterionIds);
  }

  @Roles('SCHOOL_ADMIN')
  @Patch(':id/criteria/:criterionId')
  updateCriterion(
    @CurrentUser() u: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('criterionId', ParseUUIDPipe) criterionId: string,
    @Body() dto: UpdateHonorCriterionDto,
  ) {
    return this.titles.updateCriterion(u, id, criterionId, dto);
  }

  @Roles('SCHOOL_ADMIN')
  @Delete(':id/criteria/:criterionId')
  removeCriterion(
    @CurrentUser() u: CurrentUserType,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('criterionId', ParseUUIDPipe) criterionId: string,
  ) {
    return this.titles.removeCriterion(u, id, criterionId);
  }
}
