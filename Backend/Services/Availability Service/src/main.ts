import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import "reflect-metadata";
import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  Get,
  Inject,
  Injectable,
  Module,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Request } from "express";
import { IsDateString, IsInt, IsString, IsUUID, Max, MaxLength, Min, MinLength } from "class-validator";
import { Pool } from "pg";
import { createPool, initializeSchema } from "@sulu/database";
import { assertJwtSecret, assertServiceToken, isValidServiceToken, JwtAuthGuard } from "@sulu/auth";

class CreateSlotDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  businessId!: string;

  @IsDateString()
  startAt!: string;

  @IsInt()
  @Min(1)
  @Max(100)
  capacity!: number;
}

class ReserveSlotDto {
  @IsUUID()
  bookingId!: string;

  @IsUUID()
  slotId!: string;

  @IsInt()
  @Min(1)
  @Max(12)
  partySize!: number;
}

@Injectable()
class ServiceTokenGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!isValidServiceToken(request.header("x-service-token"))) {
      throw new UnauthorizedException("A valid service token is required.");
    }
    return true;
  }
}

@Injectable()
class AvailabilityService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool = createPool(process.env.AVAILABILITY_DATABASE_URL);

  async onModuleInit(): Promise<void> {
    await initializeSchema(this.pool, [
      `CREATE TABLE IF NOT EXISTS availability_slots (
        id UUID PRIMARY KEY,
        business_id TEXT NOT NULL,
        start_at TIMESTAMPTZ NOT NULL,
        capacity INTEGER NOT NULL CHECK (capacity > 0),
        reserved INTEGER NOT NULL DEFAULT 0 CHECK (reserved >= 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (business_id, start_at)
      )`,
      `CREATE TABLE IF NOT EXISTS slot_reservations (
        booking_id UUID PRIMARY KEY,
        slot_id UUID NOT NULL REFERENCES availability_slots(id),
        party_size INTEGER NOT NULL CHECK (party_size > 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
    ]);
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async listSlots(businessId?: string, date?: string): Promise<unknown[]> {
    const parsedDate = date ? Date.parse(`${date}T00:00:00.000Z`) : Number.NaN;
    if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsedDate) || new Date(parsedDate).toISOString().slice(0, 10) !== date)) {
      throw new BadRequestException("date must use YYYY-MM-DD.");
    }
    const result = await this.pool.query(
      `SELECT id, business_id AS "businessId", start_at AS "startAt",
              capacity, reserved, capacity - reserved AS remaining
       FROM availability_slots
       WHERE ($1::text IS NULL OR business_id = $1)
         AND ($2::date IS NULL OR start_at::date = $2::date)
       ORDER BY start_at ASC`,
      [businessId ?? null, date ?? null],
    );
    return result.rows;
  }

  async createSlot(input: CreateSlotDto): Promise<unknown> {
    const startAt = new Date(input.startAt);
    if (!Number.isFinite(startAt.getTime()) || startAt.getTime() <= Date.now()) {
      throw new BadRequestException("Availability must start in the future.");
    }
    try {
      const result = await this.pool.query(
        `INSERT INTO availability_slots (id, business_id, start_at, capacity)
         VALUES ($1, $2, $3, $4)
         RETURNING id, business_id AS "businessId", start_at AS "startAt",
                   capacity, reserved, capacity - reserved AS remaining`,
        [crypto.randomUUID(), input.businessId.trim(), startAt.toISOString(), input.capacity],
      );
      return result.rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException("This business already has a slot at that time.");
      }
      throw error;
    }
  }

  async reserve(input: ReserveSlotDto): Promise<{ bookingId: string; slotId: string }> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const slot = await client.query(
        "SELECT capacity, reserved FROM availability_slots WHERE id = $1 FOR UPDATE",
        [input.slotId],
      );
      if (!slot.rows[0]) {
        throw new BadRequestException("Availability slot was not found.");
      }

      const existing = await client.query(
        "SELECT slot_id, party_size FROM slot_reservations WHERE booking_id = $1",
        [input.bookingId],
      );
      if (existing.rows[0]) {
        if (existing.rows[0].slot_id !== input.slotId || existing.rows[0].party_size !== input.partySize) {
          throw new BadRequestException("This booking ID already has a different reservation.");
        }
        await client.query("COMMIT");
        return { bookingId: input.bookingId, slotId: input.slotId };
      }

      if (slot.rows[0].capacity - slot.rows[0].reserved < input.partySize) {
        throw new BadRequestException("There is not enough remaining capacity.");
      }
      await client.query(
        "UPDATE availability_slots SET reserved = reserved + $1 WHERE id = $2",
        [input.partySize, input.slotId],
      );
      await client.query(
        "INSERT INTO slot_reservations (booking_id, slot_id, party_size) VALUES ($1, $2, $3)",
        [input.bookingId, input.slotId, input.partySize],
      );
      await client.query("COMMIT");
      return { bookingId: input.bookingId, slotId: input.slotId };
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async release(bookingId: string): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const reservation = await client.query(
        "DELETE FROM slot_reservations WHERE booking_id = $1 RETURNING slot_id, party_size",
        [bookingId],
      );
      if (reservation.rows[0]) {
        await client.query(
          "UPDATE availability_slots SET reserved = reserved - $1 WHERE id = $2",
          [reservation.rows[0].party_size, reservation.rows[0].slot_id],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Controller("availability")
class AvailabilityController {
  constructor(@Inject(AvailabilityService) private readonly availability: AvailabilityService) {}

  @Get("health")
  health(): { status: string; service: string } {
    return { status: "ok", service: "availability" };
  }

  @Get("slots")
  slots(@Query("businessId") businessId?: string, @Query("date") date?: string): Promise<unknown[]> {
    return this.availability.listSlots(businessId, date);
  }

  @Post("slots")
  @UseGuards(JwtAuthGuard)
  createSlot(@Body() body: CreateSlotDto): Promise<unknown> {
    return this.availability.createSlot(body);
  }

  @Post("internal/reservations")
  @UseGuards(ServiceTokenGuard)
  reserve(@Body() body: ReserveSlotDto): Promise<{ bookingId: string; slotId: string }> {
    return this.availability.reserve(body);
  }

  @Post("internal/reservations/:bookingId/release")
  @UseGuards(ServiceTokenGuard)
  async release(@Param("bookingId") bookingId: string): Promise<{ released: true }> {
    await this.availability.release(bookingId);
    return { released: true };
  }
}

@Module({
  controllers: [AvailabilityController],
  providers: [AvailabilityService, JwtAuthGuard, ServiceTokenGuard],
})
class AvailabilityModule {}

async function bootstrap(): Promise<void> {
  assertJwtSecret();
  assertServiceToken();
  const app = await NestFactory.create(AvailabilityModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.AVAILABILITY_PORT ?? 3003);
  await app.listen(port);
  console.log(`Availability Service listening on port ${port}.`);
}

void bootstrap();
