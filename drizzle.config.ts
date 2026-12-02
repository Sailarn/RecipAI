import * as dotenv from "dotenv";
import { defineConfig } from "drizzle-kit";

dotenv.config({ path: ".env.local" });

export default defineConfig({
  schema: "./db/schema",
  out: "./db/migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
    // Supabase requires TLS; the local e2e Postgres container doesn't offer it.
    ssl: process.env.DATABASE_SSL === "false" ? false : "require",
  },
});
