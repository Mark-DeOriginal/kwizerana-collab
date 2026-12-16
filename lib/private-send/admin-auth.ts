import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { hasPermission, isAdminEmail } from "@/lib/roles";

export async function canAccessPrivateSendAdmin() {
  const session = await getServerSession(authOptions);
  const dev = process.env.NODE_ENV !== "production" && !process.env.GOOGLE_CLIENT_ID;
  if (dev) return true;
  const user = session?.user;
  if (!user) return false;
  if (isAdminEmail(user.email)) return true;
  return hasPermission(user.role ?? "member", user.permissions ?? [], "view_dashboard");
}
