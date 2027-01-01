import Image from "next/image";
import Link from "next/link";
import { ARABIC } from "@/lib/arabic";
import { tongue } from "@/lib/tongue";
import { LanguageButton, SayIn } from "@/components/say";
import { Logo } from "@/components/ui";
import living from "@/scenes/day.webp";

export default async function AuthLayout({ children }: LayoutProps<"/">) {
  const { lang, around } = await tongue();
  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} className="grid min-h-screen bg-white lg:grid-cols-[1.15fr_1fr]">
      <div className="relative h-44 overflow-hidden sm:h-60 lg:order-last lg:m-4 lg:h-auto lg:rounded-[2.5rem]"><Image src={living} alt="" fill unoptimized preload placeholder="blur" className="scene-still object-cover" /></div>
      <div className="flex flex-col items-center px-4 py-10 lg:justify-center">
        <Link href="/" className="mb-8"><Logo /></Link>
        <div className="rise w-full max-w-md">{children}</div>
        <div className="mt-8 text-sm"><LanguageButton arabic={lang === "ar"} className="press rounded-full px-4 py-2 font-medium text-neutral-700 hover:bg-neutral-200" /></div>
      </div>
    </main>
    </SayIn>
  );
}
