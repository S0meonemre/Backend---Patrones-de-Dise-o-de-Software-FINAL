import { config } from "./config.js";
import { createApp } from "./app.js";
import { createPool } from "./db.js";

const pool = createPool();
const app = createApp({ pool });

const servidor = app.listen(config.port, config.host, () => {
  console.log(`TechSolutions API: http://${config.host}:${config.port}/api`);
  console.log("Endpoints de salud: GET /api/salud");
});

async function apagar(senal) {
  console.log(`\n${senal}: cerrando API...`);
  servidor.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on("SIGINT", () => apagar("SIGINT"));
process.on("SIGTERM", () => apagar("SIGTERM"));
