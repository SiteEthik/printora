import { Appearance, Contact } from "./brand";
import Link from "next/link";
import {
  Printer,
  LockKeyhole,
  ArrowUpRight,
  ArrowRight,
  ScanLine,
  Files,
} from "lucide-react";
import Press from "./press";
export default function Home() {
  return (
    <main className="landing">
      <header className="shell topbar-inner">
        <span className="brand">
          <span className="brand-mark">
            <Printer />
          </span>
          Printora
        </span>
        <div className="flex items-center gap-3">
          <Appearance />
          <Link className="secondary" href="/store-owner">
            Store login <ArrowUpRight size={17} />
          </Link>
        </div>
      </header>
      <section className="shell intro">
        <div>
          <div className="kicker">
            <i /> PRINTORA CLOUD / BY SITEETHIK
          </div>
          <h1>
            One scan.
            <br />
            Ready to <em>print.</em>
          </h1>
          <p>
            Upload a PDF or photo, choose your copies and see the price before
            you send it to the counter.
          </p>
          <div className="flex gap-3 flex-wrap">
            <Link className="primary" href="/print/printora">
              Print now <ArrowRight size={18} />
            </Link>
            <Link className="secondary" href="/track">
              Track an order
            </Link>
          </div>
        </div>
        <div className="press-stage">
          <Press />
          <span className="press-status">
            <i /> PDF · JPG · PNG
          </span>
        </div>
      </section>
      <section className="shell steps">
        {[
          [ScanLine, "Scan the shop QR", "Open the store on any phone."],
          [
            Files,
            "Choose your print",
            "Add files, set copies and check the price.",
          ],
          [
            Printer,
            "Pick up your order",
            "Track progress with your private code.",
          ],
        ].map(([Icon, title, detail], i) => (
          <div key={i}>
            <span className="step-icon">
              <Icon size={22} />
            </span>
            <div>
              <h3>
                <small>0{i + 1}</small> {String(title)}
              </h3>
              <p>{String(detail)}</p>
            </div>
          </div>
        ))}
      </section>
      <section className="shell counter">
        <div>
          <span className="counter-label">FOR PRINT SHOPS</span>
          <h2>One QR for your counter.</h2>
          <p>
            Set your rates, connect a Windows printer and manage reprints from
            one queue.
          </p>
        </div>
        <Link className="primary" href="/store-owner?view=create">
          Create your store <ArrowRight size={18} />
        </Link>
      </section>
      <div className="shell">
        <Contact />
        <div className="landing-end">
          <span>Printora Cloud · SiteEthik Infotech</span>
          <Link href="/super-admin">
            <LockKeyhole size={13} /> Super admin
          </Link>
        </div>
      </div>
    </main>
  );
}
