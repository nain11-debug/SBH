import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { sign, verify } from "jsonwebtoken";

export type AuthenticatedUserRole = "customer" | "partner_admin" | "platform_admin";

export interface AuthenticatedUser {
  userId: string;
  email: string;
  role: AuthenticatedUserRole;
  partnerId: string | null;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be set to at least 32 characters.");
  }
  return secret;
}

export function assertJwtSecret(): void {
  getJwtSecret();
}

function getServiceToken(): string {
  const expected = process.env.SERVICE_TOKEN;
  if (!expected || expected.length < 32) {
    throw new Error("SERVICE_TOKEN must be set to at least 32 characters.");
  }
  return expected;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      headers: { authorization?: string };
      user?: AuthenticatedUser;
    }>();
    const authorization = request.headers.authorization;
    const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    if (!token) {
      throw new UnauthorizedException("A bearer access token is required.");
    }

    const secret = getJwtSecret();
    let payload: string | {
      sub?: string;
      email?: string;
      role?: string;
      partnerId?: string | null;
    };
    try {
      payload = verify(token, secret, {
        issuer: "sulu-booking-hub-auth",
        audience: "sulu-booking-hub",
      });
    } catch (error) {
      throw new UnauthorizedException("The access token is invalid or expired.");
    }

    if (typeof payload === "string" || !payload.sub || !payload.email) {
      throw new UnauthorizedException("The access token has an invalid payload.");
    }
    const role = payload.role ?? "customer";
    const partnerId = payload.partnerId ?? null;
    if (
      (role !== "customer" && role !== "partner_admin" && role !== "platform_admin")
      || (partnerId !== null && typeof partnerId !== "string")
      || (role === "partner_admin" && (!partnerId || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(partnerId)))
      || (role !== "partner_admin" && partnerId !== null)
    ) {
      throw new UnauthorizedException("The access token has an invalid role.");
    }
    request.user = { userId: payload.sub, email: payload.email, role, partnerId };
    return true;
  }
}

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    if (!request.user) {
      throw new UnauthorizedException("A signed-in account is required.");
    }
    if (request.user.role !== "platform_admin" || request.user.partnerId !== null) {
      throw new ForbiddenException("This account cannot administer the Sulu Booking Hub platform.");
    }
    return true;
  }
}

@Injectable()
export class PartnerAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{
      params: { partnerId?: string };
      user?: AuthenticatedUser;
    }>();
    const user = request.user;
    const partnerId = request.params.partnerId;
    if (!user) {
      throw new UnauthorizedException("A signed-in account is required.");
    }
    if (user.role !== "partner_admin" || !partnerId || user.partnerId !== partnerId) {
      throw new ForbiddenException("This account cannot administer this partner.");
    }
    return true;
  }
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    return context.switchToHttp().getRequest<{ user: AuthenticatedUser }>().user;
  },
);

export function isValidServiceToken(token: string | undefined): boolean {
  return token === getServiceToken();
}

export function assertServiceToken(): void {
  getServiceToken();
}

export function signAccessToken(payload: AuthenticatedUser): string {
  return sign({ email: payload.email, role: payload.role, partnerId: payload.partnerId }, getJwtSecret(), {
    subject: payload.userId,
    expiresIn: "1h",
    issuer: "sulu-booking-hub-auth",
    audience: "sulu-booking-hub",
  });
}
