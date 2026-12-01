import { createApp } from './http/app.js';
import { port } from './config.js';
import { createSqliteRepository } from './repositories/sqlite.js';

const app = createApp({ repository: createSqliteRepository() });
app.listen(port, () => {
  console.log(`Event Ticketing server listening on port ${port}.`);
});