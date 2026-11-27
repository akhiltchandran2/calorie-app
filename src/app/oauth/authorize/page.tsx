import ConnectClaude from "@/components/ConnectClaude";

export const metadata = { title: "Connect Claude · Snap & Track" };

// OAuth consent for the Claude connector. Claude opens this page with the
// authorization request in the query string.
export default function AuthorizePage() {
  return <ConnectClaude />;
}
