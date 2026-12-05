// Runs once, when the MongoDB data volume is first created.
// Creates a least-privilege user that can only read/write the application database
// (and its "_test" twin used by the automated tests). It cannot manage users or other databases.
const appDb = process.env.MONGO_APP_DB;
const appUser = process.env.MONGO_APP_USER;
const appPassword = process.env.MONGO_APP_PASSWORD;

if (!appDb || !appUser || !appPassword) {
  throw new Error("MONGO_APP_DB, MONGO_APP_USER and MONGO_APP_PASSWORD must be set");
}

db.getSiblingDB(appDb).createUser({
  user: appUser,
  pwd: appPassword,
  roles: [
    { role: "readWrite", db: appDb },
    { role: "readWrite", db: `${appDb}_test` },
  ],
});
