import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class ZaloInboundDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  msg_id!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  zalo_source_id!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  zalo_type?: number;

  @IsOptional()
  @IsString()
  @IsIn(['group', 'personal'])
  chat_type?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sender_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  sender_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  source_name?: string;

  @IsOptional()
  @IsString()
  @IsIn(['text', 'image', 'pdf', 'excel'])
  input_type?: string;

  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  is_explicit_order?: boolean;

  @IsOptional()
  @IsString()
  raw_content?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  file_name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  file_url?: string;

  @IsOptional()
  @IsString()
  file_base64?: string;
}

export class UpsertZaloSourceDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  zaloSourceId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sourceName?: string;

  @IsOptional()
  @IsString()
  @IsIn(['group', 'personal'])
  chatType?: string;

  @IsOptional()
  @IsString()
  @IsIn(['unassigned', 'customer_order', 'shipper', 'internal'])
  groupType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  locationId?: number | null;

  @IsOptional()
  @IsBoolean()
  autoReplyZalo?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(600)
  replyDelaySec?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(30)
  @Max(900)
  maxWaitSec?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string | null;
}

export class UpdateZaloSourceDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sourceName?: string;

  @IsOptional()
  @IsString()
  @IsIn(['group', 'personal'])
  chatType?: string;

  @IsOptional()
  @IsString()
  @IsIn(['unassigned', 'customer_order', 'shipper', 'internal'])
  groupType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  locationId?: number | null;

  @IsOptional()
  @IsBoolean()
  autoReplyZalo?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(15)
  @Max(600)
  replyDelaySec?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(30)
  @Max(900)
  maxWaitSec?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  note?: string | null;
}

export class QueryZaloSourcesDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number;

  @IsOptional()
  @IsString()
  groupType?: string;
}

export class QueryZaloLogsDto {
  @IsOptional()
  @IsString()
  zaloSourceId?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}
