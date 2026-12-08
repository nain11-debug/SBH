import { config } from "dotenv";
import { resolve } from "node:path";
config({ path: resolve(__dirname, "../../../.env") });
import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { createPool, initializeSchema } from "@sulu/database";

async function createPartnerAdmin(): Promise<void> {
  const email = process.env.PARTNER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.PARTNER_ADMIN_PASSWORD ?? "";
  const partnerId = process.env.PARTNER_ID?.trim();
  if (!email || !email.includes("@")) {
    throw new Error("PARTNER_ADMIN_EMAIL must be a valid email address.");
  }
  if (!partnerId || !/^[a-z0-9][a-z0-9-]{1,63}$/.test(partnerId)) {
    throw new Error("PARTNER_ID must be a lowercase partner slug, such as sea-side-inn-hotel.");
  }
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("PARTNER_ADMIN_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.");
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
      "INSERT INTO users (id, email, password_hash, role, partner_id) VALUES ($1, $2, $3, 'partner_admin', $4)",
      [randomUUID(), email, passwordHash, partnerId],
    );
    console.log(`Created a partner admin account for ${partnerId}.`);
  } finally {
    await pool.end();
  }
}

void createPartnerAdmin().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Unable to create the partner admin account.");
  process.exitCode = 1;
});
