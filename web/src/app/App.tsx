import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useLayoutEffect } from "react";
import { HashRouter, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { createConfig, WagmiProvider } from "wagmi";
import { injected } from "wagmi/connectors";
import { TopBar } from "../components/TopBar";
import { ReplayPage } from "../features/replay";
import { AppPage } from "../pages/AppPage";
import { Home } from "../pages/Home";
import { LimitsPage } from "../pages/Limits";
import { Selftest } from "../pages/Selftest";
import { CardProvider } from "./card";
import { CastProvider } from "./cast";
import { captureMode, chain, transport } from "./env";
import { SignerProvider } from "./signer";

const wagmi = createConfig({ chains: [chain], connectors: [injected()], transports: { 97: transport, 31337: transport } });
const queries = new QueryClient({ defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } } });

/** A link opens the next page at its top. Back and forward are left to the browser. */
function StartAtTop() {
  const { pathname } = useLocation();
  const how = useNavigationType();
  useLayoutEffect(() => {
    if (how !== "POP") window.scrollTo(0, 0);
  }, [pathname, how]);
  return null;
}

export function App() {
  if (captureMode()) document.documentElement.classList.add("capture");
  return (
    <WagmiProvider config={wagmi}>
      <QueryClientProvider client={queries}>
        <HashRouter>
          <StartAtTop />
          <SignerProvider>
            <CastProvider>
              <CardProvider>
                <TopBar />
                <Routes>
                  <Route path="/" element={<Home />} />
                  <Route path="/app" element={<AppPage />} />
                  <Route path="/limits" element={<LimitsPage />} />
                  <Route path="/replay" element={<ReplayPage />} />
                  <Route path="/replay/:name" element={<ReplayPage />} />
                  <Route path="/selftest" element={<Selftest />} />
                  <Route path="*" element={<Home />} />
                </Routes>
              </CardProvider>
            </CastProvider>
          </SignerProvider>
        </HashRouter>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
