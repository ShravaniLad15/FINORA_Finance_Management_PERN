import { Pool } from "pg";
import { Env } from "./env.config";

type PoolConfig = ConstructorParameters<typeof Pool>[0];

const buildPoolConfig = (): PoolConfig => {
  if (Env.DATABASE_URL) {
    return {
      connectionString: Env.DATABASE_URL,
    };
  }

  if (!Env.PGHOST || !Env.PGUSER || !Env.PGDATABASE) {
    throw new Error(
      "PostgreSQL connection settings are not configured. Set DATABASE_URL or PGHOST, PGPORT, PGUSER, PGPASSWORD, and PGDATABASE."
    );
  }

  return {
    host: Env.PGHOST,
    port: Env.PGPORT ? Number(Env.PGPORT) : 5432,
    user: Env.PGUSER,
    password: Env.PGPASSWORD,
    database: Env.PGDATABASE,
  };
};

export const pool = new Pool(buildPoolConfig());

const connectDatabase = async () => {
  try {
    await pool.query("SELECT NOW()");
    console.log("Connected to PostgreSQL database!");
  } catch (error) {
    console.error("Error connecting to PostgreSQL database:", error);
    process.exit(1);
  }
};

export default connectDatabase;
