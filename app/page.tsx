import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import Hero from "@/components/landing/Hero";
import ToolsShowcase from "@/components/landing/ToolsShowcase";
import { HowItWorks, WhyAndFormats, Pricing, Faq, FinalCta } from "@/components/landing/Sections";

export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        <Hero />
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
