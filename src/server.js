import { createApp } from './http/app.js';
import { port } from './config.js';
import { createSqliteRepository } from './repositories/sqlite.js';

if (typeof process.env.JWT_SECRET !== 'string' || Buffer.byteLength(process.env.JWT_SECRET) < 32) {
  throw new Error('Set JWT_SECRET to a secret of at least 32 bytes before starting the server.');
}
if (typeof process.env.TICKET_TOKEN_SECRET !== 'string' || Buffer.byteLength(process.env.TICKET_TOKEN_SECRET) < 32) {
  throw new Error('Set TICKET_TOKEN_SECRET to a secret of at least 32 bytes before starting the server.');
}
if (process.env.TICKET_TOKEN_SECRET === process.env.JWT_SECRET) {
  throw new Error('TICKET_TOKEN_SECRET must be different from JWT_SECRET.');
}

const app = createApp({ repository: createSqliteRepository() });
const maintenanceTimer = setInterval(() => {
  app.runMaintenance().catch((error) => {
    console.error('Maintenance job failed:', error);
  });
}, 30 * 1000);
maintenanceTimer.unref();
app.on('close', () => clearInterval(maintenanceTimer));
app.listen(port, () => {
  console.log(`Event Ticketing server listening on port ${port}.`);
});