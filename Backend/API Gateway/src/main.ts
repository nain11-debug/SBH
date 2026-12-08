import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../.env") });
import "reflect-metadata";
import { All, Controller, Get, HttpStatus, Inject, Injectable, Logger, Module, Req, Res } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { Request, Response } from "express";

const serviceUrls: Record<string, string | undefined> = {
  auth: process.env.AUTH_SERVICE_URL,
  availability: process.env.AVAILABILITY_SERVICE_URL,
  bookings: process.env.BOOKING_SERVICE_URL,
  partners: process.env.PARTNER_SERVICE_URL,
};

@Injectable()
class GatewayService {
  private readonly logger = new Logger(GatewayService.name);

  async forward(request: Request, response: Response): Promise<void> {
    const match = request.originalUrl.match(/^\/api\/([^/?]+)(\/[^?]*)?(\?.*)?$/);
    const serviceName = match?.[1];
    const serviceUrl = serviceName ? serviceUrls[serviceName] : undefined;

    if (!serviceUrl) {
      response.status(HttpStatus.NOT_FOUND).json({ message: "API route not found." });
      return;
    }

    const targetUrl = `${serviceUrl.replace(/\/+$/, "")}/${serviceName}${match?.[2] ?? ""}${match?.[3] ?? ""}`;
    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (value && !["host", "connection", "content-length"].includes(name.toLowerCase())) {
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
    }

    const hasBody = !["GET", "HEAD"].includes(request.method);
    try {
      const upstream = await fetch(targetUrl, {
        method: request.method,
        headers,
        body: hasBody && request.body !== undefined ? JSON.stringify(request.body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });

      response.status(upstream.status);
      const contentType = upstream.headers.get("content-type");
      if (contentType) response.setHeader("content-type", contentType);
      response.send(Buffer.from(await upstream.arrayBuffer()));
    } catch (error) {
      this.logger.error(
        `Upstream request failed for ${serviceName}.`,
        error instanceof Error ? error.stack : undefined,
      );
      response.status(HttpStatus.BAD_GATEWAY).json({ message: "The requested service is temporarily unavailable." });
    }
  }
}

@Controller()
class GatewayController {
  constructor(@Inject(GatewayService) private readonly gateway: GatewayService) {}

  @Get("health")
  health(): { status: string; service: string } {
    return { status: "ok", service: "api-gateway" };
  }

  @All("api")
  apiRoot(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.gateway.forward(request, response);
  }

  @All("api/{*path}")
  api(@Req() request: Request, @Res() response: Response): Promise<void> {
    return this.gateway.forward(request, response);
  }
}

@Module({
  controllers: [GatewayController],
  providers: [GatewayService],
})
class GatewayModule {}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(GatewayModule);
  const allowedOrigins = (process.env.WEB_ORIGINS ?? process.env.WEB_ORIGIN ?? "http://localhost:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
  app.enableCors({ origin: allowedOrigins });
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`API Gateway listening on port ${port}.`);
}

void bootstrap();
