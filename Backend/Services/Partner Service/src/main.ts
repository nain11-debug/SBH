import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import "reflect-metadata";
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Injectable,
  Module,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";
import { Pool } from "pg";
import {
  AuthenticatedUser,
  CurrentUser,
  JwtAuthGuard,
  PartnerAdminGuard,
  PlatformAdminGuard,
  assertJwtSecret,
} from "@sulu/auth";
import { createPool, initializeSchema } from "@sulu/database";

class CreatePartnerDto {
  @IsString()
  @Matches(/^[a-z0-9][a-z0-9-]{1,63}$/)
  slug!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  category!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  location!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(500)
  description!: string;

  @IsOptional()
  @IsUrl({ protocols: ["http", "https"], require_protocol: true })
  @MaxLength(500)
  imageUrl?: string;
}

class CreateServiceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(500)
  details!: string;

  @IsInt()
  @Min(1)
  @Max(10000000)
  price!: number;

  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit!: string;
}

class UpdateServiceDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  details?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000000)
  price?: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unit?: string;
}

class CreatePartnerBookingDto {
  @IsUUID()
  serviceId!: string;

  @IsOptional()
  @IsDateString()
  requestedFor?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  partySize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  customerNote?: string;
}

class UpdatePartnerBookingDto {
  @IsIn(["confirmed", "completed", "cancelled"])
  status!: "confirmed" | "completed" | "cancelled";
}

const initialPartners = [
  {
    slug: "montenegro-shipping-lines",
    name: "Montenegro Shipping Lines",
    category: "Transportations",
    location: "Jolo · Zamboanga City",
    description: "Passenger ferry services between Jolo and nearby destinations.",
    imageUrl: "https://images.unsplash.com/photo-1506929562872-bb421503ef21?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Passenger boats travelling on clear tropical water",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Passenger ferry ticket", unit: "ticket", price: 850, details: "Standard passenger seat · sample fare" },
      { name: "Priority ferry ticket", unit: "ticket", price: 1250, details: "Priority passenger seat · sample fare" },
    ],
  },
  {
    slug: "sea-side-inn-hotel",
    name: "Sea Side Inn Hotel",
    category: "Hotels",
    location: "Jolo, Sulu",
    description: "Room stays and accommodation in Jolo.",
    imageUrl: "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Comfortable seaside hotel and swimming pool",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Standard room", unit: "night", price: 1200, details: "Comfortable room for two · sample nightly rate" },
      { name: "Family room", unit: "night", price: 2400, details: "Room for a family stay · sample nightly rate" },
    ],
  },
  {
    slug: "pickleball-court-rental",
    name: "Pickleball Court Rental",
    category: "Rentals",
    location: "Jolo Sports Complex",
    description: "Court time and equipment at the Jolo Sports Complex.",
    imageUrl: "https://images.unsplash.com/photo-1778180883969-073d6361fea3?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Aerial view of people playing pickleball on blue and green courts",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Pickleball court rental", unit: "hour", price: 500, details: "Court reservation for one hour · sample rate" },
      { name: "Paddle and ball set", unit: "booking", price: 150, details: "Equipment add-on for a court booking · sample rate" },
    ],
  },
  {
    slug: "sulu-events-pavilion",
    name: "Sulu Events Pavilion",
    category: "Venues & Events",
    location: "Jolo, Sulu",
    description: "Venue reservations for events and gatherings in Jolo.",
    imageUrl: "https://images.unsplash.com/photo-1519167758481-83f550bb49b3?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Decorated venue prepared for a celebration",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Half-day venue rental", unit: "event", price: 5000, details: "Pavilion booking for a half-day event · sample rate" },
      { name: "Full-day venue rental", unit: "event", price: 9000, details: "Pavilion booking for a full-day event · sample rate" },
    ],
  },
  {
    slug: "sulu-catering-services",
    name: "Sulu Catering Services",
    category: "Catering",
    location: "Jolo, Sulu",
    description: "Meal packages and catering for local events.",
    imageUrl: "https://images.unsplash.com/photo-1555244162-803834f70033?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Prepared catering dishes for an event",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Meal package", unit: "person", price: 300, details: "Sample meal package per guest" },
      { name: "Celebration buffet", unit: "person", price: 550, details: "Sample buffet package per guest" },
    ],
  },
  {
    slug: "island-car-rentals",
    name: "Island Car Rentals",
    category: "Rentals",
    location: "Jolo Airport",
    description: "Vehicle rentals for travel around the island.",
    imageUrl: "https://images.unsplash.com/photo-1503376780353-7e6692767b70?auto=format&fit=crop&w=800&q=80",
    imageAlt: "Rental car ready for a scenic island drive",
    rating: null,
    reviews: 0,
    badge: "",
    services: [
      { name: "Compact car", unit: "day", price: 2500, details: "Compact vehicle rental · sample daily rate" },
      { name: "Passenger van", unit: "day", price: 4500, details: "Passenger van rental · sample daily rate" },
    ],
  },
];

type NewPartner = typeof initialPartners[number];

@Injectable()
class PartnerService implements OnModuleInit, OnModuleDestroy {
  private readonly pool: Pool = createPool(process.env.PARTNER_DATABASE_URL);

  async onModuleInit(): Promise<void> {
    await initializeSchema(this.pool, [
      `CREATE TABLE IF NOT EXISTS partners (
        slug TEXT PRIMARY KEY CHECK (slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        location TEXT NOT NULL,
        description TEXT NOT NULL,
        image_url TEXT,
        image_alt TEXT NOT NULL DEFAULT '',
        rating NUMERIC(2, 1),
        reviews INTEGER NOT NULL DEFAULT 0,
        badge TEXT NOT NULL DEFAULT '',
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      `CREATE TABLE IF NOT EXISTS partner_services (
        id UUID PRIMARY KEY,
        partner_id TEXT NOT NULL REFERENCES partners(slug),
        name TEXT NOT NULL,
        details TEXT NOT NULL,
        price INTEGER NOT NULL CHECK (price > 0),
        unit TEXT NOT NULL,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE (partner_id, name)
      )`,
      `CREATE TABLE IF NOT EXISTS partner_bookings (
        id UUID PRIMARY KEY,
        partner_id TEXT NOT NULL REFERENCES partners(slug),
        service_id UUID NOT NULL REFERENCES partner_services(id),
        user_id UUID NOT NULL,
        customer_email TEXT NOT NULL,
        requested_for DATE,
        party_size INTEGER NOT NULL DEFAULT 1 CHECK (party_size BETWEEN 1 AND 12),
        customer_note TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending'
          CHECK (status IN ('pending', 'confirmed', 'completed', 'cancelled')),
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`,
      "ALTER TABLE partner_bookings ADD COLUMN IF NOT EXISTS customer_email TEXT NOT NULL DEFAULT ''",
      "CREATE INDEX IF NOT EXISTS partner_bookings_user_created_idx ON partner_bookings (user_id, created_at DESC)",
      "CREATE INDEX IF NOT EXISTS partner_bookings_partner_created_idx ON partner_bookings (partner_id, created_at DESC)",
    ]);

    for (const partner of initialPartners) {
      await this.pool.query(
        `INSERT INTO partners (slug, name, category, location, description, image_url, image_alt, rating, reviews, badge)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         ON CONFLICT (slug) DO NOTHING`,
        [
          partner.slug, partner.name, partner.category, partner.location, partner.description,
          partner.imageUrl, partner.imageAlt, partner.rating, partner.reviews, partner.badge,
        ],
      );
      for (const service of partner.services) {
        await this.pool.query(
          `INSERT INTO partner_services (id, partner_id, name, details, price, unit)
           VALUES ($1, $2, $3, $4, $5, $6)
           ON CONFLICT (partner_id, name) DO NOTHING`,
          [crypto.randomUUID(), partner.slug, service.name, service.details, service.price, service.unit],
        );
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }

  async listPublic(): Promise<unknown[]> {
    const result = await this.pool.query(
      `SELECT p.slug, p.name, p.category, p.location AS area, p.description,
              p.image_url AS "imageUrl", p.image_alt AS alt, p.rating, p.reviews,
              p.badge, COALESCE(s.service_count, 0)::int AS "serviceCount",
              s.name AS detail, s.price, s.unit AS "priceUnit"
       FROM partners p
       LEFT JOIN LATERAL (
         SELECT COUNT(*) OVER () AS service_count, name, price, unit
         FROM partner_services
         WHERE partner_id = p.slug AND active = TRUE
         ORDER BY price ASC, name ASC
         LIMIT 1
       ) s ON TRUE
       WHERE p.active = TRUE
       ORDER BY p.created_at ASC, p.name ASC`,
    );
    return result.rows;
  }

  async getPublic(partnerId: string): Promise<unknown> {
    const result = await this.pool.query(
      `SELECT slug, name, category, location, description, image_url AS "imageUrl"
       FROM partners WHERE slug = $1 AND active = TRUE`,
      [partnerId],
    );
    if (!result.rows[0]) throw new NotFoundException("This partner is not available.");
    return result.rows[0];
  }

  async listDirectory(): Promise<unknown[]> {
    const result = await this.pool.query(
      `SELECT p.slug, p.name, p.category, p.location, p.active,
              COUNT(s.id)::int AS "serviceCount"
       FROM partners p LEFT JOIN partner_services s
         ON s.partner_id = p.slug AND s.active = TRUE
       GROUP BY p.slug ORDER BY p.created_at ASC, p.name ASC`,
    );
    return result.rows;
  }

  async createPartner(input: CreatePartnerDto): Promise<unknown> {
    try {
      const result = await this.pool.query(
        `INSERT INTO partners (slug, name, category, location, description, image_url, image_alt)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING slug, name, category, location, active`,
        [
          input.slug.trim().toLowerCase(), input.name.trim(), input.category.trim(),
          input.location.trim(), input.description.trim(), input.imageUrl ?? null, input.name.trim(),
        ],
      );
      return { ...result.rows[0], serviceCount: 0 };
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("A partner with this slug already exists.");
      throw error;
    }
  }

  async listServices(partnerId: string, includeInactive = false): Promise<unknown[]> {
    await this.requirePartner(partnerId);
    const result = await this.pool.query(
      `SELECT id, partner_id AS "partnerId", name, details, price, unit, active
       FROM partner_services
       WHERE partner_id = $1 AND ($2::boolean OR active = TRUE)
       ORDER BY created_at ASC, name ASC`,
      [partnerId, includeInactive],
    );
    return result.rows;
  }

  async createService(partnerId: string, input: CreateServiceDto): Promise<unknown> {
    await this.requirePartner(partnerId);
    try {
      const result = await this.pool.query(
        `INSERT INTO partner_services (id, partner_id, name, details, price, unit)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, partner_id AS "partnerId", name, details, price, unit, active`,
        [crypto.randomUUID(), partnerId, input.name.trim(), input.details.trim(), input.price, input.unit.trim()],
      );
      return result.rows[0];
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException("This partner already has a service with that name.");
      throw error;
    }
  }

  async updateService(partnerId: string, serviceId: string, input: UpdateServiceDto): Promise<unknown> {
    if (!Object.keys(input).length) throw new BadRequestException("Provide at least one service field to update.");
    const result = await this.pool.query(
      `UPDATE partner_services
       SET name = COALESCE($3, name), details = COALESCE($4, details),
           price = COALESCE($5, price), unit = COALESCE($6, unit)
       WHERE partner_id = $1 AND id = $2 AND active = TRUE
       RETURNING id, partner_id AS "partnerId", name, details, price, unit, active`,
      [partnerId, serviceId, input.name?.trim() ?? null, input.details?.trim() ?? null, input.price ?? null, input.unit?.trim() ?? null],
    );
    if (!result.rows[0]) throw new NotFoundException("The active service was not found for this partner.");
    return result.rows[0];
  }

  async deactivateService(partnerId: string, serviceId: string): Promise<{ deactivated: true }> {
    const result = await this.pool.query(
      "UPDATE partner_services SET active = FALSE WHERE partner_id = $1 AND id = $2 AND active = TRUE",
      [partnerId, serviceId],
    );
    if (!result.rowCount) throw new NotFoundException("The active service was not found for this partner.");
    return { deactivated: true };
  }

  async createBooking(user: AuthenticatedUser, partnerId: string, input: CreatePartnerBookingDto): Promise<unknown> {
    if (user.role !== "customer") throw new ForbiddenException("Only customer accounts can request bookings.");
    if (input.requestedFor && input.requestedFor < new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException("The requested date cannot be in the past.");
    }
    const service = await this.pool.query(
      `SELECT s.id FROM partner_services s
       JOIN partners p ON p.slug = s.partner_id AND p.active = TRUE
       WHERE s.id = $1 AND s.partner_id = $2 AND s.active = TRUE`,
      [input.serviceId, partnerId],
    );
    if (!service.rows[0]) throw new NotFoundException("The selected service is not available from this partner.");

    const result = await this.pool.query(
      `INSERT INTO partner_bookings (id, partner_id, service_id, user_id, customer_email, requested_for, party_size, customer_note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, partner_id AS "partnerId", service_id AS "serviceId",
                 requested_for AS "requestedFor", party_size AS "partySize",
                 customer_note AS "customerNote", status, created_at AS "createdAt"`,
      [
        crypto.randomUUID(), partnerId, input.serviceId, user.userId, user.email,
        input.requestedFor ?? null, input.partySize ?? 1, input.customerNote?.trim() ?? "",
      ],
    );
    return result.rows[0];
  }

  async listMyBookings(user: AuthenticatedUser, partnerId?: string): Promise<unknown[]> {
    if (user.role !== "customer") throw new ForbiddenException("Only customer accounts can view customer bookings.");
    const result = await this.pool.query(
      `SELECT b.id, b.partner_id AS "partnerId", p.name AS "partnerName",
              s.name AS "serviceName", b.requested_for AS "requestedFor",
              b.party_size AS "partySize", b.status,
              b.created_at AS "createdAt"
       FROM partner_bookings b
       JOIN partners p ON p.slug = b.partner_id
       JOIN partner_services s ON s.id = b.service_id
       WHERE b.user_id = $1 AND ($2::text IS NULL OR b.partner_id = $2)
       ORDER BY b.created_at DESC`,
      [user.userId, partnerId ?? null],
    );
    return result.rows;
  }

  async listPartnerBookings(partnerId: string): Promise<unknown[]> {
    await this.requirePartner(partnerId);
    const result = await this.pool.query(
      `SELECT b.id, s.name AS "serviceName", b.customer_email AS "customerEmail",
              b.requested_for AS "requestedFor", b.party_size AS "partySize",
              b.customer_note AS "customerNote", b.status,
              b.created_at AS "createdAt"
       FROM partner_bookings b
       JOIN partner_services s ON s.id = b.service_id
       WHERE b.partner_id = $1
       ORDER BY b.created_at DESC`,
      [partnerId],
    );
    return result.rows;
  }

  async updateBooking(partnerId: string, bookingId: string, status: UpdatePartnerBookingDto["status"]): Promise<unknown> {
    const result = await this.pool.query(
      `UPDATE partner_bookings
       SET status = $3
       WHERE partner_id = $1 AND id = $2
         AND (($3 = 'confirmed' AND status = 'pending')
           OR ($3 = 'completed' AND status = 'confirmed')
           OR ($3 = 'cancelled' AND status IN ('pending', 'confirmed')))
       RETURNING id, status`,
      [partnerId, bookingId, status],
    );
    if (!result.rows[0]) {
      const exists = await this.pool.query(
        "SELECT id FROM partner_bookings WHERE partner_id = $1 AND id = $2",
        [partnerId, bookingId],
      );
      if (!exists.rows[0]) throw new NotFoundException("The booking was not found for this partner.");
      throw new ConflictException("That booking cannot move to the requested status.");
    }
    return result.rows[0];
  }

  private async requirePartner(partnerId: string): Promise<void> {
    const result = await this.pool.query("SELECT slug FROM partners WHERE slug = $1 AND active = TRUE", [partnerId]);
    if (!result.rows[0]) throw new NotFoundException("This partner is not available.");
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Controller("partners")
class PartnerController {
  constructor(@Inject(PartnerService) private readonly partners: PartnerService) {}

  @Get("health")
  health(): { status: string; service: string } {
    return { status: "ok", service: "partners" };
  }

  @Get("admin/directory")
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  directory(): Promise<unknown[]> {
    return this.partners.listDirectory();
  }

  @Get("my-bookings")
  @UseGuards(JwtAuthGuard)
  myBookings(@CurrentUser() user: AuthenticatedUser, @Query("partnerId") partnerId?: string): Promise<unknown[]> {
    return this.partners.listMyBookings(user, partnerId);
  }

  @Get()
  listPublic(): Promise<unknown[]> {
    return this.partners.listPublic();
  }

  @Post()
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  createPartner(@Body() body: CreatePartnerDto): Promise<unknown> {
    return this.partners.createPartner(body);
  }

  @Get(":partnerId/services")
  services(@Param("partnerId") partnerId: string): Promise<unknown[]> {
    return this.partners.listServices(partnerId);
  }

  @Post(":partnerId/services")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  createService(@Param("partnerId") partnerId: string, @Body() body: CreateServiceDto): Promise<unknown> {
    return this.partners.createService(partnerId, body);
  }

  @Patch(":partnerId/services/:serviceId")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  updateService(
    @Param("partnerId") partnerId: string,
    @Param("serviceId") serviceId: string,
    @Body() body: UpdateServiceDto,
  ): Promise<unknown> {
    return this.partners.updateService(partnerId, serviceId, body);
  }

  @Delete(":partnerId/services/:serviceId")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  deactivateService(@Param("partnerId") partnerId: string, @Param("serviceId") serviceId: string): Promise<{ deactivated: true }> {
    return this.partners.deactivateService(partnerId, serviceId);
  }

  @Get(":partnerId/bookings")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  partnerBookings(@Param("partnerId") partnerId: string): Promise<unknown[]> {
    return this.partners.listPartnerBookings(partnerId);
  }

  @Patch(":partnerId/bookings/:bookingId")
  @UseGuards(JwtAuthGuard, PartnerAdminGuard)
  updateBooking(
    @Param("partnerId") partnerId: string,
    @Param("bookingId") bookingId: string,
    @Body() body: UpdatePartnerBookingDto,
  ): Promise<unknown> {
    return this.partners.updateBooking(partnerId, bookingId, body.status);
  }

  @Post(":partnerId/bookings")
  @UseGuards(JwtAuthGuard)
  createBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param("partnerId") partnerId: string,
    @Body() body: CreatePartnerBookingDto,
  ): Promise<unknown> {
    return this.partners.createBooking(user, partnerId, body);
  }

  @Get(":partnerId")
  partner(@Param("partnerId") partnerId: string): Promise<unknown> {
    return this.partners.getPublic(partnerId);
  }
}

@Module({
  controllers: [PartnerController],
  providers: [PartnerService, JwtAuthGuard, PartnerAdminGuard, PlatformAdminGuard],
})
class PartnerModule {}

async function bootstrap(): Promise<void> {
  assertJwtSecret();
  const app = await NestFactory.create(PartnerModule);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();
  const port = Number(process.env.PARTNER_PORT ?? 3004);
  await app.listen(port);
  console.log(`Partner Service listening on port ${port}.`);
}

void bootstrap();
