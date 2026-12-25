import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Hero from "@/components/landing/Hero";
import HeroAndroid from "@/components/landing/HeroAndroid";
import ToolsShowcase from "@/components/landing/ToolsShowcase";
import { HowItWorks, WhyAndFormats, Pricing, Faq, FinalCta } from "@/components/landing/Sections";

export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        {/* Original illustrated hero for every non-Android device; the
            typography-led hero is Android-only. Visibility is gated by the
            .ff-android class set before first paint in the root layout. */}
        <Hero />
        <HeroAndroid />
        <ToolsShowcase />
        <HowItWorks />
        <WhyAndFormats />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
