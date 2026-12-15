import Link from "next/link";
import { EmptyState, buttonClass } from "@/components/ui";

export default function NotFound() {
  return (
    <EmptyState title="Not found">
      <p>That page or ticket does not exist.</p>
      <Link href="/tickets" className={buttonClass("secondary", "mt-4")}>
        Back to tickets
      </Link>
    </EmptyState>
  );
}
