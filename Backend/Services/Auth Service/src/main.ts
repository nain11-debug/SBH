import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import "reflect-metadata";
import {
  ConflictException,
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  UnauthorizedException,
  Body,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsEmail, IsString, MinLength, MaxLength } from "class-validator";
import { compare, hash } from "bcryptjs";
import { Pool } from "pg";
import {
  signAccessToken,
  JwtAuthGuard,
  PartnerAdminGuard,
  PlatformAdminGuard,
  CurrentUser,
  AuthenticatedUser,
  assertJwtSecret,
} from "@sulu/auth";
import { createPool, initializeSchema } from "@sulu/database";

class RegisterDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  password!: string;
}

class LoginDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

@Injectable()
class AuthService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool = createPool(process.env.AUTH_DATABASE_URL);

  async onModuleInit(): Promise<void> {
    await initializeSchema(this.pool, [
      `CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer',
        partner_id TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'customer'",
      "ALTER TABLE users ADD COLUMN IF NOT EXISTS partner_id TEXT",
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async register(input: RegisterDto): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    if (Buffer.byteLength(input.password, "utf8") > 72) {
      throw new BadRequestException("Password must be no more than 72 bytes when encoded as UTF-8.");
    }
    const email = input.email.trim().toLowerCase();
    const passwordHash = await hash(input.password, 12);
    const id = crypto.randomUUID();

    try {
      await this.pool.query(
        "INSERT INTO users (id, email, password_hash, role, partner_id) VALUES ($1, $2, $3, 'customer', NULL)",
        [id, email, passwordHash],
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("An account with this email already exists.");
      }
      throw error;
    }

    const user: AuthenticatedUser = { userId: id, email, role: "customer", partnerId: null };
    return { accessToken: signAccessToken(user), user };
  }

  async login(input: LoginDto): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    if (Buffer.byteLength(input.password, "utf8") > 72) {
      throw new UnauthorizedException("Email or password is incorrect.");
    }
    const email = input.email.trim().toLowerCase();
    const result = await this.pool.query<{
      id: string;
      email: string;
      password_hash: string;
      role: "customer" | "partner_admin" | "platform_admin";
      partner_id: string | null;
    }>(
      "SELECT id, email, password_hash, role, partner_id FROM users WHERE email = $1",
      [email],
    );
    const account = result.rows[0];
    if (!account || !(await compare(input.password, account.password_hash))) {
      throw new UnauthorizedException("Email or password is incorrect.");
    }

    const user: AuthenticatedUser = {
      userId: account.id,
      email: account.email,
      role: account.role,
      partnerId: account.partner_id,
    };
    return { accessToken: signAccessToken(user), user };
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Controller("auth")
class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Get("health")
  health(): { status: string; service: string } {
    return { status: "ok", service: "auth" };
  }

  @Post("register")
  register(@Body() body: RegisterDto): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    return this.auth.register(body);
  }

  @Post("login")
  login(@Body() body: LoginDto): Promise<{ accessToken: string; user: AuthenticatedUser }> {
    return this.auth.login(body);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Get("partners/:partnerId/admin-access")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  adminAccess(@CurrentUser() user: AuthenticatedUser): { partnerId: string; email: string; role: "partner_admin" } {
    if (!user.partnerId) {
      throw new ForbiddenException("This account is not assigned to a partner.");
    }
    return { partnerId: user.partnerId, email: user.email, role: "partner_admin" };
  }

  @Get("platform-admin/access")
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  platformAdminAccess(@CurrentUser() user: AuthenticatedUser): { email: string; role: "platform_admin" } {
    return { email: user.email, role: "platform_admin" };
  }
}

@Module({
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, PartnerAdminGuard, PlatformAdminGuard],
})
class AuthModule {}

async function bootstrap(): Promise<void> {
  assertJwtSecret();
  const app = await NestFactory.create(AuthModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.AUTH_PORT ?? 3001);
  await app.listen(port);
  console.log(`Auth Service listening on port ${port}.`);
}

void bootstrap();
