import { Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  ValidateNested,
} from 'class-validator';

export class RecipeItemInputDto {
  @Type(() => Number)
  @IsInt()
  materialId!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0, { message: 'Định lượng nguyên liệu BOM không được âm.' })
  qty!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  qtyPerBatch?: number;
}

export class UpsertProductRecipeDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  batchSize?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => RecipeItemInputDto)
  ingredients!: RecipeItemInputDto[];
}

