import { db } from "./server/db";
import { tasks } from "./shared/schema";
import { eq } from "drizzle-orm";
import { storage } from "./server/storage";

async function testUpdate() {
  try {
    const oldTask = await storage.getTask(1);
    if (!oldTask) {
      console.log("No task 1");
      return;
    }
    const updatedTask = await storage.updateTask(1, { taskDescription: oldTask.taskDescription + " edited" });
    
    console.log("OLD", JSON.stringify(oldTask).substring(0, 100));
    console.log("NEW", JSON.stringify(updatedTask).substring(0, 100));

    // Try logging
    await storage.createAuditLog({
      entityType: 'TASK',
      entityId: 1,
      fieldName: 'UPDATE',
      oldValue: String(JSON.stringify(oldTask)),
      newValue: String(JSON.stringify(updatedTask)),
      changedBy: 'test'
    });
    console.log("Audit log saved!");
  } catch(e) {
    console.error("FAIL", e);
  }
}

testUpdate();
