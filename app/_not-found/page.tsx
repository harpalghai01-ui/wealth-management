import Link from "next/link";
import { PageHeading } from "@/components/dashboard";

export default function NotFoundPage() {
  return (
    <>
      <PageHeading eyebrow="Portfolio" title="That record is not here" />
      <p className="gw-note">It may have been opened from an old link.</p>
      <Link className="gw-button" href="/">
        Back to overview
      </Link>
    </>
  );
}
