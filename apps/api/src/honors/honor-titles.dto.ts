// DTO quan ly danh hieu theo nam hoc va bo tieu chi (CN 2.1): CRUD, doi thu tu, sao chep, khoa so
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsBoolean, IsDate, IsInt, IsOptional, IsString, IsUUID, Length, Matches,
  Max, MaxLength, Min, ValidateIf,
} from 'class-validator';
import { DATE_MSG, emptyToNull, isoDate, line, text } from '../common/dto/transforms';
import { HonorCriterionKind } from './honor-title-rules';

// ma danh hieu: bo khoang trang, viet hoa (vd SV5T, SV5T-KHOA)
const upperCode = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.replace(/\s+/g, '').toUpperCase() : value);
const CODE_SHAPE = /^[A-Z0-9][A-Z0-9_-]{0,39}$/;
const CODE_MSG = 'Mã danh hiệu chỉ gồm chữ, số, "-" hoặc "_", tối đa 40 ký tự.';
const notNull = (_o: unknown, v: unknown) => v !== null;
export const HONOR_MAX_FILES_LIMIT = 10;
export const HONOR_MAX_CRITERIA = 50;

export class CreateHonorTitleDto {
  @IsUUID()
  academicYearId: string;

  @Transform(upperCode) @IsString() @Matches(CODE_SHAPE, { message: CODE_MSG })
  code: string;

  @Transform(line) @IsString() @Length(2, 180, { message: 'Tên danh hiệu từ 2 đến 180 ký tự.' })
  name: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf(notNull) @Transform(text) @IsString() @MaxLength(1000)
  description?: string | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  submissionOpenAt?: Date | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  submissionCloseAt?: Date | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  reviewCloseAt?: Date | null;
}

// khong cho doi nam hoc: muon chuyen nam thi dung chuc nang sao chep
export class UpdateHonorTitleDto {
  @IsOptional() @Transform(upperCode) @IsString() @Matches(CODE_SHAPE, { message: CODE_MSG })
  code?: string;

  @IsOptional() @Transform(line) @IsString() @Length(2, 180, { message: 'Tên danh hiệu từ 2 đến 180 ký tự.' })
  name?: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf(notNull) @Transform(text) @IsString() @MaxLength(1000)
  description?: string | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  submissionOpenAt?: Date | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  submissionCloseAt?: Date | null;

  @IsOptional() @ValidateIf(notNull) @Transform(isoDate) @IsDate({ message: DATE_MSG })
  reviewCloseAt?: Date | null;
}

export class CreateHonorCriterionDto {
  @Transform(line) @IsString() @Length(2, 200, { message: 'Tên tiêu chí từ 2 đến 200 ký tự.' })
  name: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf(notNull) @Transform(text) @IsString() @MaxLength(1000)
  description?: string | null;

  // true = bat buoc, false = khuyen khich
  @IsOptional() @IsBoolean()
  isRequired?: boolean;

  // tieu chi cung: khong dat la truot danh hieu
  @IsOptional() @IsBoolean()
  isHard?: boolean;

  @IsOptional() @IsInt() @Min(0) @Max(HONOR_MAX_FILES_LIMIT, { message: `Số ảnh minh chứng tối đa từ 0 đến ${HONOR_MAX_FILES_LIMIT}.` })
  maxFiles?: number;
}

export class UpdateHonorCriterionDto {
  @IsOptional() @Transform(line) @IsString() @Length(2, 200, { message: 'Tên tiêu chí từ 2 đến 200 ký tự.' })
  name?: string;

  @IsOptional() @Transform(emptyToNull) @ValidateIf(notNull) @Transform(text) @IsString() @MaxLength(1000)
  description?: string | null;

  @IsOptional() @IsBoolean()
  isRequired?: boolean;

  @IsOptional() @IsBoolean()
  isHard?: boolean;

  @IsOptional() @IsInt() @Min(0) @Max(HONOR_MAX_FILES_LIMIT, { message: `Số ảnh minh chứng tối đa từ 0 đến ${HONOR_MAX_FILES_LIMIT}.` })
  maxFiles?: number;
}

export class ReorderCriteriaDto {
  @IsArray() @ArrayMaxSize(HONOR_MAX_CRITERIA) @ArrayUnique() @IsUUID(undefined, { each: true })
  criterionIds: string[];
}

export class CopyHonorTitlesDto {
  @IsUUID()
  fromAcademicYearId: string;

  @IsUUID()
  toAcademicYearId: string;

  // bo trong = sao chep tat ca danh hieu cua nam nguon
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(50) @ArrayUnique() @IsUUID(undefined, { each: true })
  titleIds?: string[];
}

export interface HonorCriterionDto {
  id: string;
  sortOrder: number;
  name: string;
  description: string | null;
  isRequired: boolean;
  isHard: boolean;
  kind: HonorCriterionKind;
  maxFiles: number;
}

export interface HonorTitleDetailDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  academicYear: { id: string; name: string; locked: boolean };
  submissionOpenAt: Date | null;
  submissionCloseAt: Date | null;
  reviewCloseAt: Date | null;
  locked: boolean;
  lockedAt: Date | null;
  lockedBy: string | null;
  applicationCount: number;
  criteria: HonorCriterionDto[];
}

export interface CopyHonorTitlesResultDto {
  created: HonorTitleDetailDto[];
  skipped: { sourceTitleId: string; code: string; reason: string }[];
}
