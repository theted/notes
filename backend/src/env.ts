// Loads backend/.env when there is one; variables already set win. Import it before anything that
// reads process.env at import time (orm.ts reads DB_PATH that way).
try {
  process.loadEnvFile();
} catch {
  // No .env file: Docker passes the variables in directly
}
