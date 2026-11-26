import { UserRole } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class QueryUsersDto {
  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeHidden?: boolean;
}

export class CreateUserDto {
  @IsString()
  @IsNotEmpty({ message: 'Tên đăng nhập không được để trống.' })
  username!: string;

  @IsOptional()
  @IsString()
  password?: string;

  @IsString()
  @IsNotEmpty({ message: 'Họ và tên không được để trống.' })
  fullName!: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsEnum(UserRole, {
    message:
      'Vai trò phải thuộc một trong: admin, manager (Quản lý), kitchen (Bếp/Kho), staff (Nhân viên).',
  })
  role!: UserRole;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  username?: string;

  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsEnum(UserRole)
  role?: UserRole;

  @IsOptional()
  @IsString()
  status?: 'pending' | 'active' | 'rejected';

  @IsOptional()
  @IsBoolean()
  isHidden?: boolean;
}

export class ApproveUserDto {
  @IsOptional()
  @IsEnum(UserRole, {
    message:
      'Vai trò phải thuộc một trong: admin, manager (Quản lý), kitchen (Bếp/Kho), staff (Nhân viên).',
  })
  role?: UserRole;
}

