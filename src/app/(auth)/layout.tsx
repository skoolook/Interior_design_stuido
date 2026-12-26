import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/ui";
import living from "@/scenes/day.webp";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="grid min-h-screen bg-white lg:grid-cols-[1.15fr_1fr]">
      <div className="relative h-44 overflow-hidden sm:h-60 lg:order-last lg:m-4 lg:h-auto lg:rounded-[2.5rem]"><Image src={living} alt="" fill unoptimized preload placeholder="blur" className="scene-still object-cover" /></div>
      <div className="flex flex-col items-center px-4 py-10 lg:justify-center">
        <Link href="/" className="mb-8"><Logo /></Link>
        <div className="rise w-full max-w-md">{children}</div>
      </div>
    </main>
  );
}
