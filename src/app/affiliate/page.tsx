import Link from "next/link";
import { ThemeControl } from "@/features/theme/theme-control";
import { Start } from "@/features/affiliate/dashboard";

export const metadata = {
  title:"Become a partner",
  description:"Refer businesses to BringMyWeb and earn 50% on eligible first purchases.",
};

export default function Partners() {
  return <main className="af">
    <header className="af-between"><Link className="af-brand" href="/">BringMyWeb</Link><ThemeControl/></header>
    <Start guest/>
  </main>;
}
