import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import { hash } from "bcryptjs";
import { createPool, initializeSchema } from "@sulu/database";

async function provisionPlatformAdmin(): Promise<void> {
  const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PLATFORM_ADMIN_PASSWORD ?? "";
  if (!email || !email.includes("@")) {
    throw new Error("PLATFORM_ADMIN_EMAIL must be a valid email address.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("PLATFORM_ADMIN_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.");
  }

  const pool = createPool(process.env.AUTH_DATABASE_URL);
  try {
    await initializeSchema(pool, [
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

    const passwordHash = await hash(password, 12);
    await pool.query(
      `INSERT INTO users (id, email, password_hash, role, partner_id)
       VALUES (gen_random_uuid(), $1, $2, 'platform_admin', NULL)
       ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, role = 'platform_admin', partner_id = NULL`,
      [email, passwordHash],
    );
    console.log("Platform administrator account provisioned.");
  } finally {
    await pool.end();
  }
}

void provisionPlatformAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unable to provision the platform administrator account.");
  process.exitCode = 1;
});
