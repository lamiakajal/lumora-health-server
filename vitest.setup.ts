// Safe, fake values so modules that read the environment can be imported in tests.
process.env.NODE_ENV = "test";
process.env.CLIENT_URL ??= "http://localhost:3000";
process.env.MONGODB_URI ??= "mongodb://localhost:27017/lumora-test";
process.env.BETTER_AUTH_SECRET ??= "test-secret-that-is-long-enough-for-validation";
process.env.BETTER_AUTH_URL ??= "http://localhost:4000";
