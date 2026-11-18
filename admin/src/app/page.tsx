import { redirect } from "next/navigation";
import { getAdminToken } from "@/lib/auth";

export default async function Home() {
  const token = await getAdminToken();
  redirect(token ? "/dashboard" : "/login");
}
