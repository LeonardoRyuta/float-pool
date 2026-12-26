import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HashRouter, Route, Routes } from "react-router-dom";
import { createConfig, http, WagmiProvider } from "wagmi";
import { injected } from "wagmi/connectors";
import { TopBar } from "../components/TopBar";
import { ReplayPage } from "../features/replay";
import { AppPage } from "../pages/AppPage";
import { Home } from "../pages/Home";
import { LimitsPage } from "../pages/Limits";
import { Selftest } from "../pages/Selftest";
import { CardProvider } from "./card";
import { CastProvider } from "./cast";
import { captureMode, chain, RPC_URL } from "./env";
import { SignerProvider } from "./signer";

const wagmi = createConfig({ chains: [chain], connectors: [injected()], transports: { 97: http(RPC_URL), 31337: http(RPC_URL) } });
const queries = new QueryClient({ defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } } });

export function App() {
  if (captureMode()) document.documentElement.classList.add("capture");
  return (
    <WagmiProvider config={wagmi}>
      <QueryClientProvider client={queries}>
        <HashRouter>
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
