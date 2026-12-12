import Footer from "@/components/Footer";
import Navbar from "@/components/Navbar";

export default function SiteLayout({ children, footer = true }: { children: React.ReactNode; footer?: boolean }) {
  return (
    <>
      <Navbar />
      <main id="main" className="flex-1">
        {children}
      </main>
      {footer && <Footer />}
    </>
  );
}
