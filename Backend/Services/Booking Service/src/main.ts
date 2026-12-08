import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import "reflect-metadata";
import {
  BadGatewayException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Injectable,
  Logger,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { IsInt, IsUUID, Max, Min } from "class-validator";
import { Pool } from "pg";
import { assertJwtSecret, assertServiceToken, AuthenticatedUser, CurrentUser, JwtAuthGuard } from "@sulu/auth";
import { createPool, initializeSchema } from "@sulu/database";

class CreateBookingDto {
  @IsUUID()
  availabilitySlotId!: string;

  @IsInt()
  @Min(1)
  @Max(12)
  partySize!: number;
}

@Injectable()
class BookingService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool = createPool(process.env.BOOKING_DATABASE_URL);
  private readonly logger = new Logger(BookingService.name);
  private readonly availabilityUrl = process.env.AVAILABILITY_SERVICE_URL ?? "http://localhost:3003";

  async onModuleInit(): Promise<void> {
    await initializeSchema(this.pool, [
      `CREATE TABLE IF NOT EXISTS bookings (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL,
        availability_slot_id UUID NOT NULL,
        party_size INTEGER NOT NULL CHECK (party_size > 0),
        status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      "CREATE INDEX IF NOT EXISTS bookings_user_created_idx ON bookings (user_id, created_at DESC)",
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async create(user: AuthenticatedUser, input: CreateBookingDto): Promise<unknown> {
    const id = crypto.randomUUID();
    let reservationAttempted = false;
    try {
      reservationAttempted = true;
      const response = await fetch(`${this.availabilityUrl}/availability/internal/reservations`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-service-token": requireServiceToken(),
        },
        body: JSON.stringify({
          bookingId: id,
          slotId: input.availabilitySlotId,
          partySize: input.partySize,
        }),
        signal: AbortSignal.timeout(5_000),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new BadRequestException(`Could not reserve availability: ${detail}`);
      }
      const result = await this.pool.query(
        `INSERT INTO bookings (id, user_id, availability_slot_id, party_size)
         VALUES ($1, $2, $3, $4)
         RETURNING id, availability_slot_id AS "availabilitySlotId",
                   party_size AS "partySize", status, created_at AS "createdAt"`,
        [id, user.userId, input.availabilitySlotId, input.partySize],
      );
      return result.rows[0];
    } catch (error) {
      if (reservationAttempted) {
        await this.releaseReservation(id);
      }
      if (error instanceof BadRequestException) throw error;
      this.logger.error("Booking creation failed.", error instanceof Error ? error.stack : undefined);
      throw new BadGatewayException("The booking could not be completed. Please try again.");
    }
  }

  async listForUser(userId: string): Promise<unknown[]> {
    const result = await this.pool.query(
      `SELECT id, availability_slot_id AS "availabilitySlotId",
              party_size AS "partySize", status, created_at AS "createdAt"
       FROM bookings WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId],
    );
    return result.rows;
  }

  private async releaseReservation(bookingId: string): Promise<void> {
    try {
      const response = await fetch(
        `${this.availabilityUrl}/availability/internal/reservations/${bookingId}/release`,
        {
          method: "POST",
          headers: { "x-service-token": requireServiceToken() },
          signal: AbortSignal.timeout(5_000),
        },
      );
      if (!response.ok) {
        this.logger.error(`Could not compensate availability reservation ${bookingId}.`);
      }
    } catch (error) {
      this.logger.error(
        `Could not compensate availability reservation ${bookingId}.`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}

function requireServiceToken(): string {
  const token = process.env.SERVICE_TOKEN;
  if (!token || token.length < 32) {
    throw new Error("SERVICE_TOKEN must be set to at least 32 characters.");
  }
  return token;
}

@Controller("bookings")
class BookingController {
  constructor(@Inject(BookingService) private readonly bookings: BookingService) {}

  @Get("health")
  health(): { status: string; service: string } {
    return { status: "ok", service: "bookings" };
  }

  @Post()
  @UseGuards(JwtAuthGuard)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateBookingDto,
  ): Promise<unknown> {
    return this.bookings.create(user, body);
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  list(@CurrentUser() user: AuthenticatedUser): Promise<unknown[]> {
    return this.bookings.listForUser(user.userId);
  }
}

@Module({
  controllers: [BookingController],
  providers: [BookingService, JwtAuthGuard],
})
class BookingModule {}

async function bootstrap(): Promise<void> {
  assertJwtSecret();
  assertServiceToken();
  const app = await NestFactory.create(BookingModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.BOOKING_PORT ?? 3002);
  await app.listen(port);
  console.log(`Booking Service listening on port ${port}.`);
}

void bootstrap();
