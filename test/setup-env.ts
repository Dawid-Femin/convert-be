// Runs before any test module is loaded. A dedicated Redis database keeps
// test jobs out of the queues used in development (default database 0).
process.env.REDIS_DB = '15';
