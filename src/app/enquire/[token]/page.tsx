import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { enquiryStudio } from "@/lib/lead-service";
import { Card } from "@/components/ui";
import { EnquiryForm } from "./form";

export const metadata: Metadata = { title: "Tell us about your project", robots: { index: false, follow: false } };

export default async function EnquirePage({ params }: PageProps<"/enquire/[token]">) {
  const { token } = await params;
  const found = await enquiryStudio(token);
  if (!found) notFound();
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <p className="text-sm font-medium text-neutral-600">{found.studio.name}</p>
      <h1 className="mb-3 mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">Tell us about your space.</h1>
      <p className="mb-8 text-lg text-neutral-600">It takes a minute. Then choose when we come and see it.</p>
      <Card><EnquiryForm token={token} studio={found.studio.name} /></Card>
    </main>
  );
}
