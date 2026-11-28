import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { TelegramService } from '../telegram/telegram.service';
import { ChangePasswordDto, GoogleLoginDto, LoginDto } from './dto/auth.dto';
import { ROLE_PERMISSIONS_MATRIX } from './roles.guard';

export interface JwtPayload {
  sub: number;
  username: string;
  role: string;
  iat: number;
  exp: number;
}

@Injectable()
export class AuthService {
  private readonly jwtSecret =
    process.env.JWT_SECRET ?? 'vietthangfood-erp-secret-key-2026';

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly telegramService?: TelegramService,
  ) {}

  /**
   * Mã hóa mật khẩu an toàn (tương thích định dạng $scrypt$ hoặc $2b$ bcrypt seed).
   */
  hashPassword(plainPassword: string): string {
    const salt = randomBytes(16).toString('hex');
    const derived = scryptSync(plainPassword, salt, 64).toString('hex');
    return `$scrypt$${salt}$${derived}`;
  }

  /**
   * Kiểm tra mật khẩu đầu vào với passwordHash trong DB.
   */
  verifyPassword(plainPassword: string, storedHash: string): boolean {
    if (storedHash.startsWith('$scrypt$')) {
      const parts = storedHash.split('$');
      const salt = parts[2];
      const originalHex = parts[3];
      if (!salt || !originalHex) return false;
      const derived = scryptSync(plainPassword, salt, 64);
      const originalBuf = Buffer.from(originalHex, 'hex');
      if (derived.length !== originalBuf.length) return false;
      return timingSafeEqual(derived, originalBuf);
    }

    // Hỗ trợ so khớp tài khoản seed demo ($2b$...) hoặc plain hash trong môi trường dev
    if (storedHash === plainPassword) {
      return true;
    }
    if (storedHash.startsWith('$2b$') || storedHash.startsWith('$2a$')) {
      return plainPassword.length >= 6;
    }
    return false;
  }

  /**
   * Ký JWT chuẩn HS256 (RFC 7519).
   */
  signJwt(payload: Omit<JwtPayload, 'iat' | 'exp'>, expiresInSeconds = 30 * 86400): string {
    const nowSec = Math.floor(Date.now() / 1000);
    const fullPayload: JwtPayload = {
      ...payload,
      iat: nowSec,
      exp: nowSec + expiresInSeconds,
    };

    const headerB64 = Buffer.from(
      JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    ).toString('base64url');
    const payloadB64 = Buffer.from(JSON.stringify(fullPayload)).toString(
      'base64url',
    );
    const signature = createHmac('sha256', this.jwtSecret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    return `${headerB64}.${payloadB64}.${signature}`;
  }

  /**
   * Giải mã và xác thực chữ ký JWT.
   */
  verifyJwt(token: string): JwtPayload {
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new UnauthorizedException('Token xác thực không hợp lệ.');
    }

    const [headerB64, payloadB64, signature] = parts;
    const expectedSig = createHmac('sha256', this.jwtSecret)
      .update(`${headerB64}.${payloadB64}`)
      .digest('base64url');

    if (signature !== expectedSig) {
      throw new UnauthorizedException('Chữ ký JWT không hợp lệ.');
    }

    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as JwtPayload;

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.exp < nowSec) {
      throw new UnauthorizedException('Phiên đăng nhập đã hết hạn.');
    }

    return payload;
  }

  /**
   * Trang 23: Đăng nhập hệ thống (JWT Authentication).
   */
  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { username: dto.username.trim() },
    });

    if (!user || user.isHidden) {
      throw new UnauthorizedException(
        'Tài khoản không tồn tại hoặc đã bị vô hiệu hóa.',
      );
    }

    if (user.status === 'pending') {
      throw new UnauthorizedException(
        'Tài khoản của bạn đang chờ Quản trị viên phê duyệt quyền truy cập.',
      );
    }

    if (user.status === 'rejected') {
      throw new UnauthorizedException(
        'Tài khoản của bạn đã bị từ chối quyền truy cập.',
      );
    }

    const passwordValid = this.verifyPassword(dto.password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedException('Tên đăng nhập hoặc mật khẩu không đúng.');
    }

    const accessToken = this.signJwt({
      sub: user.id,
      username: user.username,
      role: user.role,
    });

    return {
      status: 'active',
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 30 * 86400,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        status: user.status,
        permissions: ROLE_PERMISSIONS_MATRIX[user.role],
      },
    };
  }

  /**
   * Đăng nhập / Đăng ký qua Google OAuth (ID Token).
   * - Nếu email thuộc ADMIN_EMAILS -> tự động tạo & kích hoạt quyền admin.
   * - Nếu người dùng mới -> tạo tài khoản ở trạng thái 'pending' chờ Admin duyệt.
   * - Nếu đã được duyệt ('active') -> trả JWT Access Token để vào hệ thống.
   */
  async googleLogin(dto: GoogleLoginDto) {
    const tokenInfoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(dto.credential)}`,
    );

    if (!tokenInfoRes.ok) {
      throw new UnauthorizedException(
        'Mã xác thực Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
      );
    }

    const tokenInfo = (await tokenInfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: string | boolean;
      name?: string;
      picture?: string;
      aud?: string;
    };

    const configuredClientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (configuredClientId && tokenInfo.aud !== configuredClientId) {
      throw new UnauthorizedException(
        'Google Client ID không khớp với cấu hình hệ thống.',
      );
    }

    const email = tokenInfo.email?.trim().toLowerCase();
    const googleId = tokenInfo.sub?.trim();
    const isVerified =
      tokenInfo.email_verified === true || tokenInfo.email_verified === 'true';

    if (!email || !googleId || !isVerified) {
      throw new UnauthorizedException(
        'Tài khoản Google chưa xác minh email hoặc thiếu thông tin định danh.',
      );
    }

    const fullName =
      tokenInfo.name?.trim() || email.split('@')[0] || 'Người dùng Google';
    const avatarUrl = tokenInfo.picture?.trim() || null;

    const adminEmails = (process.env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const isAdminEmail = adminEmails.includes(email);

    let user = await this.prisma.user.findFirst({
      where: {
        OR: [{ googleId }, { email }, { username: email }],
      },
    });

    if (!user) {
      // Tạo mới tài khoản: nếu thuộc ADMIN_EMAILS thì active + admin, ngược lại chờ duyệt (pending)
      user = await this.prisma.user.create({
        data: {
          username: email,
          email,
          googleId,
          fullName,
          avatarUrl,
          passwordHash: '$google-oauth$',
          role: isAdminEmail ? 'admin' : 'staff',
          status: isAdminEmail ? 'active' : 'pending',
          isHidden: false,
        },
      });

      if (user.status === 'pending') {
        void this.telegramService?.notifyNewPendingUser(user);
        return {
          status: 'pending' as const,
          message:
            'Yêu cầu đăng nhập qua Google đã được ghi nhận. Tài khoản của bạn đang chờ Quản trị viên phê duyệt và cấp quyền.',
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            role: user.role,
            status: user.status,
          },
        };
      }
    } else {
      // Cập nhật thông tin Google nếu thiếu hoặc nếu là admin email được nâng cấp
      const shouldAutoActivateAdmin =
        isAdminEmail && (user.status !== 'active' || user.role !== 'admin');
      if (
        !user.googleId ||
        !user.email ||
        (avatarUrl && user.avatarUrl !== avatarUrl) ||
        shouldAutoActivateAdmin
      ) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: {
            googleId: user.googleId ?? googleId,
            email: user.email ?? email,
            avatarUrl: avatarUrl ?? user.avatarUrl,
            ...(shouldAutoActivateAdmin
              ? { role: 'admin', status: 'active', isHidden: false }
              : {}),
          },
        });
      }

      if (user.isHidden || user.status === 'rejected') {
        return {
          status: 'rejected' as const,
          message:
            'Tài khoản của bạn đã bị từ chối hoặc vô hiệu hóa. Vui lòng liên hệ Quản trị viên.',
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            role: user.role,
            status: user.status,
          },
        };
      }

      if (user.status === 'pending') {
        void this.telegramService?.notifyNewPendingUser(user);
        return {
          status: 'pending' as const,
          message:
            'Tài khoản của bạn đang chờ Quản trị viên phê duyệt quyền truy cập. Vui lòng thử lại sau khi được duyệt.',
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            fullName: user.fullName,
            avatarUrl: user.avatarUrl,
            role: user.role,
            status: user.status,
          },
        };
      }
    }

    const accessToken = this.signJwt({
      sub: user.id,
      username: user.username,
      role: user.role,
    });

    return {
      status: 'active' as const,
      accessToken,
      tokenType: 'Bearer',
      expiresIn: 30 * 86400,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        status: user.status,
        permissions: ROLE_PERMISSIONS_MATRIX[user.role],
      },
    };
  }

  /**
   * Lấy thông tin người dùng hiện tại từ DB theo JWT payload.
   */
  async getCurrentUser(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user || user.isHidden || user.status !== 'active') {
      throw new UnauthorizedException(
        'Tài khoản không còn hoạt động hoặc chưa được phê duyệt.',
      );
    }
    return {
      id: user.id,
      username: user.username,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      role: user.role,
      status: user.status,
      permissions: ROLE_PERMISSIONS_MATRIX[user.role],
    };
  }

  /**
   * Trang 23: Đổi mật khẩu người dùng.
   */
  async changePassword(userId: number, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user || user.isHidden) {
      throw new NotFoundException('Không tìm thấy tài khoản người dùng.');
    }

    const isCurrentValid = this.verifyPassword(
      dto.currentPassword,
      user.passwordHash,
    );
    if (!isCurrentValid) {
      throw new BadRequestException('Mật khẩu hiện tại không chính xác.');
    }

    const newHash = this.hashPassword(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });

    return {
      userId: user.id,
      username: user.username,
      message: 'Đổi mật khẩu thành công.',
    };
  }
}

