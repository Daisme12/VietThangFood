import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class QueryCustomersDto {
  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeHidden?: boolean;
}

export class CreateCustomerLocationDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsString()
  @IsNotEmpty({ message: 'Tên địa điểm nhận hàng không được để trống.' })
  name!: string;

  @IsOptional()
  @IsString()
  warehouseName?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  receiverName?: string;

  @IsOptional()
  @IsString()
  receiverPhone?: string;

  @IsOptional()
  @IsString()
  salesPerson?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  regionId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shipperId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  printCopies?: number;

  @IsOptional()
  @IsBoolean()
  applyVat?: boolean;

  @IsOptional()
  @IsBoolean()
  showPriceOnSlip?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixedShipFee?: number;
}

export class UpdateCustomerLocationDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  customerId?: number;

  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  warehouseName?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  receiverName?: string;

  @IsOptional()
  @IsString()
  receiverPhone?: string;

  @IsOptional()
  @IsString()
  salesPerson?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  regionId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  shipperId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  printCopies?: number;

  @IsOptional()
  @IsBoolean()
  applyVat?: boolean;

  @IsOptional()
  @IsBoolean()
  showPriceOnSlip?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  fixedShipFee?: number;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}

export class CreateCustomerDto {
  @IsString()
  @IsNotEmpty({ message: 'Mã khách hàng không được để trống.' })
  code!: string;

  @IsString()
  @IsNotEmpty({ message: 'Tên khách hàng không được để trống.' })
  name!: string;

  @IsOptional()
  @IsString()
  taxCode?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  representative?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  openingDebt?: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateCustomerLocationDto)
  locations?: CreateCustomerLocationDto[];
}

export class UpdateCustomerDto {
  @IsOptional()
  @IsString()
  code?: string;

  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  taxCode?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  representative?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  openingDebt?: number;

  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}

