import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class ScanPxkSlipImageDto {
  @IsString()
  @IsNotEmpty({ message: 'Thiếu dữ liệu ảnh (imageBase64).' })
  imageBase64!: string;

  @IsOptional()
  @IsString()
  mimeType?: string;

  @IsOptional()
  @IsString()
  fileName?: string;
}

export class ScanPxkSlipsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ScanPxkSlipImageDto)
  images!: ScanPxkSlipImageDto[];
}

export class ConfirmPxkBatchItemDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  productId!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  qtyDelivered!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  qtyReturned?: number;
}

export class ConfirmPxkBatchOrderDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  orderId!: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsString()
  slipImageBase64?: string;

  @IsOptional()
  @IsString()
  slipImageMimeType?: string;

  @IsOptional()
  @IsString()
  slipImageUrl?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConfirmPxkBatchItemDto)
  items!: ConfirmPxkBatchItemDto[];
}

export class ConfirmPxkBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConfirmPxkBatchOrderDto)
  orders!: ConfirmPxkBatchOrderDto[];
}
