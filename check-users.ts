import { db } from "./server/db";
import { users } from "./shared/schema";

async function run() {
  const allUsers = await db.select().from(users);
  console.log(allUsers.filter(u => u.fullName.includes("Ramanan")));
  process.exit(0);
}

run();
