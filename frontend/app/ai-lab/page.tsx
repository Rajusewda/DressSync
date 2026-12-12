import { redirect } from "next/navigation";

// The AI stylist lives at /ai; this keeps old links working.
export default function AILabRedirect() {
  redirect("/ai");
}
