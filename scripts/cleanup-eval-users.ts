import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { auditLog, orders, users } from "@/db/schema";

async function main() {
  const db = getDb();
  const evalUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.isEval, true));

  const ids = evalUsers.map((u) => u.id);
  if (ids.length === 0) {
    console.log("No eval users to clean up.");
    return;
  }

  await db.delete(orders).where(inArray(orders.userId, ids));
  await db.delete(auditLog).where(inArray(auditLog.userId, ids));
  await db.delete(users).where(inArray(users.id, ids));
  console.log(`Deleted ${ids.length} eval user(s) and their orders/audit logs.`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
