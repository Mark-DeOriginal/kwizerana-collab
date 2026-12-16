import type { Metadata } from "next";
import { PrivateSendPanel } from "@/components/private-send/PrivateSendPanel";

export const metadata: Metadata = {
  title: "Private Send",
  description: "A separate, partner-powered privacy-focused cross-chain routing experience."
};

export default function PrivateSendPage() {
  return <PrivateSendPanel />;
}
