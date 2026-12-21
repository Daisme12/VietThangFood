import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

export class ParseAiOrderDto {
  @IsOptional()
  @IsString()
  text?: string;

  @IsOptional()
  @IsString()
  imageBase64?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  mimeType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  defaultLocationId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  customerId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  orderDate?: string;

  @IsOptional()
  @IsBoolean()
  isReturnExchange?: boolean;
}

export class AiAliasEntryDto {
  @IsIn(['product', 'location'])
  kind!: 'product' | 'location';

  @IsString()
  @MaxLength(150)
  phrase!: string;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  targetId!: number;
}

export class SaveAiAliasesDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AiAliasEntryDto)
  entries!: AiAliasEntryDto[];
}

export class DeleteAiAliasDto {
  @IsIn(['product', 'location'])
  kind!: 'product' | 'location';

  @IsString()
  @MaxLength(150)
  phrase!: string;
}
