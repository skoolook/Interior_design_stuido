import { PageGlide } from "@/components/morph";

export default function Template({ children }: { children: React.ReactNode }) {
  return <PageGlide><div>{children}</div></PageGlide>;
}
