import { db } from "./server/db";
import { auditLogs } from "./shared/schema";
import { sql } from "drizzle-orm";

async function testInsert() {
  try {
    const [log] = await db.insert(auditLogs).values({
      entityType: "TASK",
      entityId: 1,
      fieldName: "UPDATE",
      oldValue: "old",
      newValue: "new",
      // @ts-ignore
      changedBy: "test@example.com"
    }).returning();
    console.log("Success:", log);
  } catch (err) {
    console.error("Error inserting audit log:");
    console.error(err);
  }
  process.exit(0);
}

testInsert();
